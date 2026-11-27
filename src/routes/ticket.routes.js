const express = require('express');
const ticketController = require('../controllers/ticket.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  createTicketSchema,
  updateTicketSchema,
  replyTicketSchema,
} = require('../validators/delivery.validator');

const router = express.Router();

router.use(authenticate);
router.get('/', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.CLIENT), validate({ query: paginationQuerySchema }), ticketController.listTickets);
router.get('/:id', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.CLIENT), validate({ params: idParamSchema }), ticketController.getTicket);
router.post('/', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.CLIENT), validate(createTicketSchema), ticketController.createTicket);
router.patch('/:id', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate(updateTicketSchema), ticketController.updateTicket);
router.post('/:id/replies', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD, ROLES.CLIENT), validate(replyTicketSchema), ticketController.replyToTicket);

module.exports = router;
