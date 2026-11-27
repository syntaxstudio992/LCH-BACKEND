const express = require('express');
const notificationController = require('../controllers/notification.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate } = require('../middlewares/auth.middleware');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');

const router = express.Router();

router.use(authenticate);
router.get('/', validate({ query: paginationQuerySchema }), notificationController.listNotifications);
router.patch('/:id/read', validate({ params: idParamSchema }), notificationController.markNotificationRead);
router.post('/read-all', notificationController.markAllNotificationsRead);

module.exports = router;
