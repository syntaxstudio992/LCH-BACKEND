const express = require('express');
const { getDBHealth } = require('../config/db');
const publicRoutes = require('./public.routes');
const authRoutes = require('./auth.routes');
const serviceRoutes = require('./service.routes');
const inquiryRoutes = require('./inquiry.routes');
const clientRoutes = require('./client.routes');
const proposalRoutes = require('./proposal.routes');
const projectRoutes = require('./project.routes');
const taskRoutes = require('./task.routes');
const ticketRoutes = require('./ticket.routes');
const specialistRoutes = require('./specialist.routes');
const recruitmentRoutes = require('./recruitment.routes');
const invoiceRoutes = require('./invoice.routes');
const reportRoutes = require('./report.routes');
const notificationRoutes = require('./notification.routes');
const adminRoutes = require('./admin.routes');
const userRoutes = require('./user.routes');
const uploadRoutes = require('./upload.routes');
const careerRoutes = require('./career.routes');

const router = express.Router();

router.get('/health', (_req, res) => {
  const db = getDBHealth();
  res.status(db.ready ? 200 : 503).json({
    success: db.ready,
    data: {
      service: 'lch-backend',
      status: db.ready ? 'healthy' : 'degraded',
      database: db.status,
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    },
  });
});

router.use('/public', publicRoutes);
router.use('/auth', authRoutes);
router.use('/services', serviceRoutes);
router.use('/inquiries', inquiryRoutes);
router.use('/clients', clientRoutes);
router.use('/proposals', proposalRoutes);
router.use('/projects', projectRoutes);
router.use('/tasks', taskRoutes);
router.use('/tickets', ticketRoutes);
router.use('/specialists', specialistRoutes);
router.use('/recruitment', recruitmentRoutes);
router.use('/invoices', invoiceRoutes);
router.use('/reports', reportRoutes);
router.use('/notifications', notificationRoutes);
router.use('/admin', adminRoutes);
router.use('/users', userRoutes);
router.use('/uploads', uploadRoutes);
router.use('/career', careerRoutes);

module.exports = router;
