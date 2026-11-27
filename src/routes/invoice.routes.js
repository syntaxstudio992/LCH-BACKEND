const express = require('express');
const invoiceController = require('../controllers/invoice.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  createInvoiceSchema,
  updateInvoiceSchema,
  recordInvoicePaymentSchema,
  updateInvoiceStatusSchema,
} = require('../validators/delivery.validator');

const router = express.Router();

router.use(authenticate);
router.get('/summary', authorize(ROLES.ADMIN), invoiceController.getInvoiceSummary);
router.get('/', authorize(ROLES.ADMIN, ROLES.CLIENT), validate({ query: paginationQuerySchema }), invoiceController.listInvoices);
router.get('/:id', authorize(ROLES.ADMIN, ROLES.CLIENT), validate({ params: idParamSchema }), invoiceController.getInvoice);
router.get('/:id/pdf', authorize(ROLES.ADMIN, ROLES.CLIENT), validate({ params: idParamSchema }), invoiceController.downloadInvoicePdf);
router.post('/', authorize(ROLES.ADMIN), validate(createInvoiceSchema), invoiceController.createInvoice);
router.patch('/:id', authorize(ROLES.ADMIN), validate(updateInvoiceSchema), invoiceController.updateInvoice);
router.post('/:id/payments', authorize(ROLES.ADMIN), validate(recordInvoicePaymentSchema), invoiceController.recordInvoicePayment);
router.patch('/:id/status', authorize(ROLES.ADMIN), validate(updateInvoiceStatusSchema), invoiceController.updateInvoiceStatus);

module.exports = router;
