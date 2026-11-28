const express = require('express');
const publicController = require('../controllers/public.controller');
const validate = require('../middlewares/validate.middleware');
const { optionalAuthenticate } = require('../middlewares/auth.middleware');
const { inquiryLimiter } = require('../middlewares/rateLimiter.middleware');
const { publicInquirySchema } = require('../validators/public.validator');

const router = express.Router();

function prefillAuthenticatedInquiryUser(req, _res, next) {
  if (req.user && req.body && typeof req.body === 'object') {
    const isBlank = (v) => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');
    if (isBlank(req.body.name) && isBlank(req.body.fullName) && req.user.name) {
      req.body.name = req.user.name;
    }
    if (isBlank(req.body.email) && req.user.email) {
      req.body.email = req.user.email;
    }
    if (isBlank(req.body.phone)) {
      req.body.phone = req.user.phone || 'Not provided';
    }
    if (isBlank(req.body.companyName) && req.user.companyName) {
      req.body.companyName = req.user.companyName;
    }
    if (req.body.consent === undefined) {
      req.body.consent = true;
    }
  }
  next();
}

router.get('/overview', publicController.getOverview);
router.get('/content', publicController.getPublicContent);
router.get('/industries', publicController.getIndustries);
router.get('/services', publicController.listActiveServices);
router.get('/services/:slug', publicController.getActiveServiceBySlug);
router.post(
  '/inquiries',
  inquiryLimiter,
  optionalAuthenticate,
  prefillAuthenticatedInquiryUser,
  validate(publicInquirySchema),
  publicController.submitPublicInquiry
);
router.get('/sitemap.xml', publicController.getSitemapXml);
router.get('/robots.txt', publicController.getRobotsTxt);

module.exports = router;
