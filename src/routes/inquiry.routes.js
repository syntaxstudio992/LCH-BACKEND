const express = require('express');
const inquiryController = require('../controllers/inquiry.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema } = require('../validators/common.validator');
const {
  listInquiriesSchema,
  createInternalInquirySchema,
  updateInquirySchema,
  addInquiryNoteSchema,
  convertInquirySchema,
} = require('../validators/crm.validator');

const router = express.Router();

router.use(authenticate);
router.get('/', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate(listInquiriesSchema), inquiryController.listInquiries);
router.get('/:id', authorize(ROLES.ADMIN, ROLES.DELIVERY_LEAD), validate({ params: idParamSchema }), inquiryController.getInquiry);
router.post('/', authorize(ROLES.ADMIN), validate(createInternalInquirySchema), inquiryController.createInternalInquiry);
router.patch('/:id', authorize(ROLES.ADMIN), validate(updateInquirySchema), inquiryController.updateInquiry);
router.post('/:id/notes', authorize(ROLES.ADMIN), validate(addInquiryNoteSchema), inquiryController.addInquiryNote);
router.post('/:id/convert', authorize(ROLES.ADMIN), validate(convertInquirySchema), inquiryController.convertInquiryToClient);
router.delete('/:id', authorize(ROLES.ADMIN), validate({ params: idParamSchema }), inquiryController.archiveInquiry);

module.exports = router;
