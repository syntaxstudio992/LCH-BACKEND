const path = require('path');
const multer = require('multer');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');

const ALLOWED_FILE_SIGNATURES = {
  'application/pdf': {
    ext: '.pdf',
    check: (buf) => buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-',
  },
  'image/png': {
    ext: '.png',
    check: (buf) =>
      buf.length >= 8 &&
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a,
  },
  'image/jpeg': {
    ext: '.jpg',
    check: (buf) => buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff,
  },
  'image/webp': {
    ext: '.webp',
    check: (buf) =>
      buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP',
  },
  'image/gif': {
    ext: '.gif',
    check: (buf) =>
      buf.length >= 6 &&
      (buf.subarray(0, 6).toString('ascii') === 'GIF87a' ||
        buf.subarray(0, 6).toString('ascii') === 'GIF89a'),
  },
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document': {
    ext: '.docx',
    check: (buf) =>
      buf.length >= 4 && buf[0] === 0x50 && buf[1] === 0x4b && buf[2] === 0x03 && buf[3] === 0x04,
  },
};

const IMAGE_MIME_TYPES = Object.freeze([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
]);

const DOCUMENT_MIME_TYPES = Object.freeze([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

function createUploadMiddleware(allowedMimeTypes = Object.keys(ALLOWED_FILE_SIGNATURES)) {
  return multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: env.MAX_FILE_SIZE_MB * 1024 * 1024,
      files: 1,
    },
    fileFilter: (_req, file, cb) => {
      if (!allowedMimeTypes.includes(file.mimetype)) {
        return cb(
          new ApiError(
            400,
            `Unsupported file type. Allowed: ${allowedMimeTypes.join(', ')}`,
            'UNSUPPORTED_FILE_TYPE'
          )
        );
      }
      return cb(null, true);
    },
  });
}

/**
 * Validates file buffer size, MIME allow-list, and magic-byte file signature.
 */
function validateUploadedFile(file, allowedMimeTypes = Object.keys(ALLOWED_FILE_SIGNATURES)) {
  if (!file || !file.buffer || file.buffer.length === 0) {
    throw new ApiError(400, 'File is required', 'FILE_MISSING');
  }

  const maxBytes = env.MAX_FILE_SIZE_MB * 1024 * 1024;
  if (file.buffer.length > maxBytes) {
    throw new ApiError(
      400,
      `File exceeds maximum allowed size of ${env.MAX_FILE_SIZE_MB} MB`,
      'FILE_TOO_LARGE'
    );
  }

  const spec = ALLOWED_FILE_SIGNATURES[file.mimetype];
  if (!spec || !allowedMimeTypes.includes(file.mimetype)) {
    throw new ApiError(400, 'Unsupported file format', 'UNSUPPORTED_FILE_TYPE');
  }

  if (!spec.check(file.buffer)) {
    throw new ApiError(
      400,
      'File content signature does not match declared MIME type',
      'INVALID_FILE_SIGNATURE'
    );
  }

  return {
    ext: spec.ext,
    originalName: path.basename(file.originalname || `upload${spec.ext}`).slice(0, 180),
    mimeType: file.mimetype,
    sizeBytes: file.size || file.buffer.length,
  };
}

module.exports = {
  IMAGE_MIME_TYPES,
  DOCUMENT_MIME_TYPES,
  createUploadMiddleware,
  validateUploadedFile,
};
