const express = require('express');
const proposalController = require('../controllers/proposal.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { ROLES, INTERNAL_ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  createProposalSchema,
  updateProposalSchema,
  respondProposalSchema,
} = require('../validators/crm.validator');

const router = express.Router();

router.use(authenticate);
router.get('/', authorize(...INTERNAL_ROLES, ROLES.CLIENT), validate({ query: paginationQuerySchema }), proposalController.listProposals);
router.get('/:id', authorize(...INTERNAL_ROLES, ROLES.CLIENT), validate({ params: idParamSchema }), proposalController.getProposal);
router.get('/:id/pdf', authorize(...INTERNAL_ROLES, ROLES.CLIENT), validate({ params: idParamSchema }), proposalController.downloadProposalPdf);
router.post('/', authorize(...INTERNAL_ROLES), validate(createProposalSchema), proposalController.createProposal);
router.patch('/:id', authorize(...INTERNAL_ROLES), validate(updateProposalSchema), proposalController.updateProposal);
router.post('/:id/revise', authorize(...INTERNAL_ROLES), validate(updateProposalSchema), proposalController.reviseProposal);
router.post('/:id/send', authorize(...INTERNAL_ROLES), validate({ params: idParamSchema }), proposalController.sendProposal);
router.post('/:id/respond', authorize(ROLES.CLIENT), validate(respondProposalSchema), proposalController.respondToProposal);

module.exports = router;
