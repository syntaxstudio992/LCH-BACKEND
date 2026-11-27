const express = require('express');
const uploadController = require('../controllers/upload.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, IMAGE_MIME_TYPES } = require('../middlewares/upload.middleware');
const { paginationQuerySchema } = require('../validators/common.validator');

const router = express.Router();
const uploadImage = createUploadMiddleware(IMAGE_MIME_TYPES);

router.use(authenticate);

router.get('/auth', uploadLimiter, uploadController.getAuthParams);
router.get('/', validate({ query: paginationQuerySchema }), uploadController.listMediaAssets);
router.post('/image', uploadLimiter, uploadImage.single('image'), uploadController.uploadImageAsset);
router.get('/:fileId', uploadController.getMediaAsset);
router.delete('/:fileId', uploadController.deleteMediaAsset);

module.exports = router;
