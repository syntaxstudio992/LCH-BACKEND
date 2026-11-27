const express = require('express');
const reportController = require('../controllers/report.controller');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { INTERNAL_ROLES } = require('../constants/roles');

const router = express.Router();

router.get('/my-summary', authenticate, reportController.getMyDashboardSummary);

router.use(authenticate, authorize(...INTERNAL_ROLES));
router.get('/summary', reportController.getDashboardSummary);
router.get('/inquiries.csv', reportController.exportLeadsCsv);

module.exports = router;
