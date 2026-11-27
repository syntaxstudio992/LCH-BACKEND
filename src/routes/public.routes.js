const express = require('express');
const publicController = require('../controllers/public.controller');
const validate = require('../middlewares/validate.middleware');
const { optionalAuthenticate } = require('../middlewares/auth.middleware');
const { inquiryLimiter } = require('../middlewares/rateLimiter.middleware');
const { publicInquirySchema } = require('../validators/public.validator');

const router = express.Router();

router.get('/overview', publicController.getOverview);
router.get('/content', publicController.getPublicContent);
router.get('/industries', publicController.getIndustries);
router.get('/services', publicController.listActiveServices);
router.get('/services/:slug', publicController.getActiveServiceBySlug);
router.post(
  '/inquiries',
  inquiryLimiter,
  optionalAuthenticate,
  validate(publicInquirySchema),
  publicController.submitPublicInquiry
);
router.get('/sitemap.xml', publicController.getSitemapXml);
router.get('/robots.txt', publicController.getRobotsTxt);

module.exports = router;
