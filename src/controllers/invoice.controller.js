const Invoice = require('../models/Invoice');
const Project = require('../models/Project');
const Client = require('../models/Client');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { assertClientAccess } = require('../services/scope.service');
const { recordActivity, notifyUsers } = require('../services/audit.service');
const { generateInvoicePdf } = require('../services/pdf.service');

const listInvoices = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'dueDate', 'status', 'number'],
    '-createdAt'
  );

  const filter = {};
  if (req.user.role === ROLES.CLIENT) {
    filter.clientId = req.user.clientId;
    filter.status = { $ne: 'draft' };
  } else if (req.query.clientId) {
    filter.clientId = req.query.clientId;
  }
  if (req.query.status) filter.status = req.query.status;

  const [invoices, total] = await Promise.all([
    Invoice.find(filter)
      .populate('clientId', 'companyName code')
      .populate('projectId', 'title code')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Invoice.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { invoices },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id)
    .populate('clientId', 'companyName code gstin')
    .populate('projectId', 'title code')
    .lean();

  if (!invoice) {
    throw new ApiError(404, 'Invoice not found', 'INVOICE_NOT_FOUND');
  }
  assertClientAccess(req.user, invoice.clientId?._id || invoice.clientId);
  if (req.user.role === ROLES.CLIENT && invoice.status === 'draft') {
    throw new ApiError(403, 'Draft invoices are not visible to clients', 'FORBIDDEN');
  }
  return sendSuccess(res, { data: { invoice } });
});

const createInvoice = asyncHandler(async (req, res) => {
  const project = await Project.findOne({ _id: req.body.projectId, isDeleted: false });
  if (!project) {
    throw new ApiError(404, 'Project not found', 'PROJECT_NOT_FOUND');
  }
  if (String(project.clientId) !== String(req.body.clientId)) {
    throw new ApiError(400, 'Project does not belong to specified client', 'CLIENT_PROJECT_MISMATCH');
  }

  // Server-side authoritative financial calculation
  const computedItems = req.body.items.map((item) => {
    const amount = Number((item.quantity * item.rate).toFixed(2));
    return {
      description: item.description,
      quantity: item.quantity,
      rate: item.rate,
      amount,
    };
  });
  const subtotal = Number(
    computedItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2)
  );
  const taxPercent = req.body.taxPercent ?? 18;
  const taxAmount = Number(((subtotal * taxPercent) / 100).toFixed(2));
  const total = Number((subtotal + taxAmount).toFixed(2));

  const number = await getNextCode('invoice', 'LCH-INV');
  const invoice = await Invoice.create({
    number,
    clientId: req.body.clientId,
    projectId: req.body.projectId,
    milestoneId: req.body.milestoneId || null,
    items: computedItems,
    subtotal,
    taxPercent,
    taxAmount,
    total,
    currency: req.body.currency,
    issueDate: req.body.issueDate || new Date(),
    dueDate: req.body.dueDate,
    notes: req.body.notes,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'invoice.created',
    entityType: 'Invoice',
    entityId: invoice._id,
    changes: { number: invoice.number, total: invoice.total },
    ip: req.ip,
  });

  return sendSuccess(res, { statusCode: 201, message: 'Invoice created', data: { invoice } });
});

const updateInvoice = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) {
    throw new ApiError(404, 'Invoice not found', 'INVOICE_NOT_FOUND');
  }
  if (['paid', 'cancelled'].includes(invoice.status)) {
    throw new ApiError(
      400,
      `Cannot edit an invoice that is already ${invoice.status}`,
      'INVOICE_LOCKED'
    );
  }

  if (req.body.items) {
    const computedItems = req.body.items.map((item) => ({
      description: item.description,
      quantity: item.quantity,
      rate: item.rate,
      amount: Number((item.quantity * item.rate).toFixed(2)),
    }));
    invoice.items = computedItems;
    invoice.subtotal = Number(
      computedItems.reduce((sum, item) => sum + item.amount, 0).toFixed(2)
    );
  }
  if (req.body.taxPercent !== undefined) {
    invoice.taxPercent = req.body.taxPercent;
  }
  invoice.taxAmount = Number(((invoice.subtotal * invoice.taxPercent) / 100).toFixed(2));
  invoice.total = Number((invoice.subtotal + invoice.taxAmount).toFixed(2));

  if (req.body.dueDate !== undefined) invoice.dueDate = req.body.dueDate;
  if (req.body.notes !== undefined) invoice.notes = req.body.notes;

  if (invoice.amountPaid >= invoice.total && invoice.total > 0) {
    invoice.status = 'paid';
    invoice.paidAt = invoice.paidAt || new Date();
  }

  await invoice.save();

  await recordActivity({
    actor: req.user._id,
    action: 'invoice.updated',
    entityType: 'Invoice',
    entityId: invoice._id,
    changes: { total: invoice.total },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Invoice updated', data: { invoice } });
});

const recordInvoicePayment = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) {
    throw new ApiError(404, 'Invoice not found', 'INVOICE_NOT_FOUND');
  }
  if (invoice.status === 'cancelled') {
    throw new ApiError(400, 'Cannot record payment on a cancelled invoice', 'INVOICE_CANCELLED');
  }
  if (invoice.status === 'paid') {
    throw new ApiError(400, 'Invoice is already fully paid', 'INVOICE_ALREADY_PAID');
  }

  const remaining = Number((invoice.total - (invoice.amountPaid || 0)).toFixed(2));
  if (req.body.amount > remaining) {
    throw new ApiError(
      400,
      `Payment amount (${req.body.amount}) exceeds remaining balance (${remaining})`,
      'PAYMENT_EXCEEDS_BALANCE'
    );
  }

  invoice.paymentHistory.push({
    amount: req.body.amount,
    method: req.body.method,
    reference: req.body.reference,
    recordedBy: req.user._id,
    recordedAt: new Date(),
  });
  invoice.amountPaid = Number(((invoice.amountPaid || 0) + req.body.amount).toFixed(2));
  invoice.paymentRef = req.body.reference;

  if (invoice.amountPaid >= invoice.total) {
    invoice.status = 'paid';
    invoice.paidAt = new Date();
  } else {
    invoice.status = 'partially_paid';
  }

  await invoice.save();

  await recordActivity({
    actor: req.user._id,
    action: 'invoice.payment_recorded',
    entityType: 'Invoice',
    entityId: invoice._id,
    changes: {
      amount: req.body.amount,
      amountPaid: invoice.amountPaid,
      status: invoice.status,
      reference: req.body.reference,
    },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Payment recorded', data: { invoice } });
});

const getInvoiceSummary = asyncHandler(async (_req, res) => {
  const [byStatus, totals] = await Promise.all([
    Invoice.aggregate([
      {
        $group: {
          _id: '$status',
          count: { $sum: 1 },
          totalAmount: { $sum: '$total' },
          paidAmount: {
            $sum: {
              $cond: [{ $eq: ['$status', 'paid'] }, '$total', '$amountPaid'],
            },
          },
        },
      },
    ]),
    Invoice.aggregate([
      { $match: { status: { $ne: 'cancelled' } } },
      {
        $group: {
          _id: null,
          totalBilled: { $sum: '$total' },
          totalCollected: {
            $sum: {
              $cond: [{ $eq: ['$status', 'paid'] }, '$total', '$amountPaid'],
            },
          },
          overdueAmount: {
            $sum: {
              $cond: [
                { $eq: ['$status', 'overdue'] },
                { $max: [{ $subtract: ['$total', '$amountPaid'] }, 0] },
                0,
              ],
            },
          },
        },
      },
    ]),
  ]);

  const agg = totals[0] || { totalBilled: 0, totalCollected: 0, overdueAmount: 0 };
  const pendingAmount = Number(Math.max(0, agg.totalBilled - agg.totalCollected).toFixed(2));

  return sendSuccess(res, {
    data: {
      totalBilled: agg.totalBilled,
      totalCollected: agg.totalCollected,
      pendingAmount,
      overdueAmount: agg.overdueAmount,
      byStatus,
    },
  });
});

const updateInvoiceStatus = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id);
  if (!invoice) {
    throw new ApiError(404, 'Invoice not found', 'INVOICE_NOT_FOUND');
  }

  invoice.status = req.body.status;
  if (req.body.status === 'paid') {
    invoice.paidAt = new Date();
    invoice.amountPaid = invoice.total;
    if (req.body.paymentRef) invoice.paymentRef = req.body.paymentRef;
  }
  await invoice.save();

  if (req.body.status === 'sent') {
    const clientUsers = await User.find({
      clientId: invoice.clientId,
      isActive: true,
      isDeleted: { $ne: true },
    }).distinct('_id');
    if (clientUsers.length > 0) {
      notifyUsers({
        userIds: clientUsers,
        type: 'invoice_sent',
        title: `New Invoice ${invoice.number}`,
        message: `Invoice ${invoice.number} for ${invoice.currency} ${invoice.total} has been issued and is now available in your portal.`,
        link: `/invoices/${invoice._id}`,
        sendEmail: true,
      });
    }
  }

  await recordActivity({
    actor: req.user._id,
    action: 'invoice.status_updated',
    entityType: 'Invoice',
    entityId: invoice._id,
    changes: { status: invoice.status },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Invoice updated', data: { invoice } });
});

const downloadInvoicePdf = asyncHandler(async (req, res) => {
  const invoice = await Invoice.findById(req.params.id).lean();
  if (!invoice) {
    throw new ApiError(404, 'Invoice not found', 'INVOICE_NOT_FOUND');
  }
  assertClientAccess(req.user, invoice.clientId);
  if (req.user.role === ROLES.CLIENT && invoice.status === 'draft') {
    throw new ApiError(403, 'Draft invoices are not accessible', 'FORBIDDEN');
  }

  const [client, project] = await Promise.all([
    Client.findById(invoice.clientId).select('companyName code').lean(),
    Project.findById(invoice.projectId).select('title code').lean(),
  ]);

  const pdfBuffer = await generateInvoicePdf(invoice, client, project);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${invoice.number}.pdf"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  return res.status(200).send(pdfBuffer);
});

module.exports = {
  listInvoices,
  getInvoice,
  getInvoiceSummary,
  createInvoice,
  updateInvoice,
  recordInvoicePayment,
  updateInvoiceStatus,
  downloadInvoicePdf,
};
