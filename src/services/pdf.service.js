const PDFDocument = require('pdfkit');

function buildPdfBuffer(renderFn) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'A4' });
    const chunks = [];
    doc.on('data', (chunk) => chunks.push(chunk));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    renderFn(doc);
    doc.end();
  });
}

async function generateProposalPdf(proposal, client) {
  return buildPdfBuffer((doc) => {
    doc.fontSize(18).fillColor('#0F2744').text('LAKSHYA CORPORATE HUB (LCH)', { align: 'left' });
    doc.fontSize(10).fillColor('#4A5568').text('Your Business. Our Solutions.');
    doc.moveDown();

    doc.fontSize(14).fillColor('#0F2744').text(`Proposal: ${proposal.title}`);
    doc.fontSize(10).fillColor('#2D3748').text(`Code: ${proposal.code} | Version: ${proposal.version} | Status: ${proposal.status.toUpperCase()}`);
    if (client) {
      doc.text(`Client: ${client.companyName} (${client.code})`);
    }
    doc.moveDown();

    doc.fontSize(12).fillColor('#0F2744').text('Brief');
    doc.fontSize(10).fillColor('#2D3748').text(proposal.brief);
    doc.moveDown();

    doc.fontSize(12).fillColor('#0F2744').text('Scope');
    (proposal.scope || []).forEach((item, idx) => {
      doc.fontSize(10).fillColor('#2D3748').text(`${idx + 1}. ${item}`);
    });
    doc.moveDown();

    if (proposal.exclusions && proposal.exclusions.length) {
      doc.fontSize(12).fillColor('#0F2744').text('Exclusions');
      proposal.exclusions.forEach((item) => {
        doc.fontSize(10).fillColor('#2D3748').text(`- ${item}`);
      });
      doc.moveDown();
    }

    doc.fontSize(12).fillColor('#0F2744').text('Deliverables');
    (proposal.deliverables || []).forEach((d, idx) => {
      doc.fontSize(10).fillColor('#1A202C').text(`${idx + 1}. ${d.title}`);
      if (d.description) doc.fillColor('#4A5568').text(`   ${d.description}`);
      if (d.acceptanceCriteria) doc.fillColor('#4A5568').text(`   Acceptance: ${d.acceptanceCriteria}`);
    });
    doc.moveDown();

    doc.fontSize(12).fillColor('#0F2744').text('Commercials');
    const c = proposal.commercials || {};
    doc.fontSize(10).fillColor('#2D3748').text(
      `Model: ${c.model} | Amount: ${c.currency || 'INR'} ${c.amount} (+ ${c.taxPercent || 0}% tax)`
    );
    if (c.notes) doc.text(c.notes);
    doc.moveDown();

    if (proposal.disclaimers && proposal.disclaimers.length) {
      doc.fontSize(11).fillColor('#0F2744').text('Disclaimers');
      proposal.disclaimers.forEach((d) => {
        doc.fontSize(9).fillColor('#4A5568').text(`* ${d}`);
      });
    }
  });
}

async function generateInvoicePdf(invoice, client, project) {
  return buildPdfBuffer((doc) => {
    doc.fontSize(18).fillColor('#0F2744').text('LAKSHYA CORPORATE HUB (LCH)', { align: 'left' });
    doc.fontSize(10).fillColor('#4A5568').text('INVOICE');
    doc.moveDown();

    doc.fontSize(11).fillColor('#1A202C').text(`Invoice Number: ${invoice.number}`);
    doc.text(`Status: ${invoice.status.toUpperCase()}`);
    doc.text(`Issue Date: ${new Date(invoice.issueDate).toISOString().slice(0, 10)}`);
    doc.text(`Due Date: ${new Date(invoice.dueDate).toISOString().slice(0, 10)}`);
    if (client) doc.text(`Billed To: ${client.companyName} (${client.code})`);
    if (project) doc.text(`Project: ${project.title} (${project.code})`);
    doc.moveDown();

    doc.fontSize(12).fillColor('#0F2744').text('Line Items');
    (invoice.items || []).forEach((item, idx) => {
      doc
        .fontSize(10)
        .fillColor('#2D3748')
        .text(
          `${idx + 1}. ${item.description} — Qty: ${item.quantity} x ${invoice.currency} ${item.rate} = ${invoice.currency} ${item.amount}`
        );
    });
    doc.moveDown();

    doc.fontSize(10).fillColor('#1A202C').text(`Subtotal: ${invoice.currency} ${invoice.subtotal}`);
    doc.text(`Tax (${invoice.taxPercent}%): ${invoice.currency} ${invoice.taxAmount}`);
    doc.fontSize(12).fillColor('#0F2744').text(`Total: ${invoice.currency} ${invoice.total}`);
    if (invoice.notes) {
      doc.moveDown();
      doc.fontSize(9).fillColor('#4A5568').text(`Notes: ${invoice.notes}`);
    }
  });
}

module.exports = {
  generateProposalPdf,
  generateInvoicePdf,
};
