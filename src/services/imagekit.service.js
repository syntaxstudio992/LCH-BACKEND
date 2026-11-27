const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { toFile } = require('@imagekit/nodejs');
const { imagekitClient, publicKey, urlEndpoint } = require('../config/imagekit');
const logger = require('../config/logger');
const ApiError = require('../utils/ApiError');
const { validateUploadedFile } = require('../middlewares/upload.middleware');

const ALLOWED_FOLDERS = Object.freeze({
  general: '/lch/general',
  avatars: '/lch/avatars',
  clients: '/lch/clients',
  specialists: '/lch/specialists',
  services: '/lch/services',
  website: '/lch/website',
  hero: '/lch/website/hero',
  about: '/lch/website/about',
  portfolio: '/lch/website/portfolio',
  testimonials: '/lch/website/testimonials',
  projects: '/lch/projects',
  creatives: '/lch/projects/creatives',
  resumes: '/lch/resumes',
});

function resolveFolder(folderKey = 'general') {
  const normalized = String(folderKey).trim().toLowerCase();
  if (!ALLOWED_FOLDERS[normalized]) {
    throw new ApiError(
      400,
      `Invalid upload folder. Allowed: ${Object.keys(ALLOWED_FOLDERS).join(', ')}`,
      'INVALID_UPLOAD_FOLDER'
    );
  }
  return ALLOWED_FOLDERS[normalized];
}

function buildUniqueFileName(originalName = 'upload', ext = '') {
  const base = path
    .basename(String(originalName), path.extname(String(originalName)))
    .replace(/[^a-zA-Z0-9_-]/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'file';

  return `${base}-${uuidv4().slice(0, 12)}${ext}`;
}

/**
 * Validates file buffer and uploads it to ImageKit under an allow-listed folder.
 */
async function uploadFile({
  file,
  folderKey = 'general',
  allowedMimeTypes,
  isPrivateFile = false,
  tags = [],
}) {
  const validated = validateUploadedFile(file, allowedMimeTypes);
  const folder = resolveFolder(folderKey);
  const uniqueFileName = buildUniqueFileName(validated.originalName, validated.ext);

  try {
    const uploadable = await toFile(file.buffer, uniqueFileName, {
      type: validated.mimeType,
    });

    const response = await imagekitClient.files.upload({
      file: uploadable,
      fileName: uniqueFileName,
      folder,
      useUniqueFileName: false,
      isPrivateFile,
      tags: Array.isArray(tags) && tags.length > 0 ? tags : undefined,
    });

    return {
      url: response.url,
      fileId: response.fileId,
      fileName: response.name || uniqueFileName,
      filePath: response.filePath || `${folder}/${uniqueFileName}`,
      originalName: validated.originalName,
      mimeType: validated.mimeType,
      sizeBytes: validated.sizeBytes,
      isPrivateFile: Boolean(response.isPrivateFile ?? isPrivateFile),
    };
  } catch (err) {
    logger.error(
      { err: err.message, status: err.status, folder },
      'ImageKit upload failed'
    );
    throw new ApiError(
      502,
      'Cloud media upload failed. Please try again later.',
      'IMAGEKIT_UPLOAD_FAILED'
    );
  }
}

/**
 * Deletes a file from ImageKit by its fileId. Treats missing remote files as already removed.
 */
async function deleteFile(fileId) {
  if (!fileId) return false;
  try {
    await imagekitClient.files.delete(String(fileId));
    return true;
  } catch (err) {
    if (err && (err.status === 404 || err.name === 'NotFoundError')) {
      return false;
    }
    logger.error({ err: err.message, fileId }, 'ImageKit delete failed');
    throw new ApiError(
      502,
      'Failed to delete file from cloud media storage',
      'IMAGEKIT_DELETE_FAILED'
    );
  }
}

/**
 * Replaces an existing ImageKit asset safely:
 * 1. Uploads new file to ImageKit
 * 2. Persists metadata via persistFn(uploadedMeta)
 * 3. If DB persistence fails, deletes the newly uploaded ImageKit file and rethrows
 * 4. Once DB update succeeds, deletes previousFileId if no longer referenced
 */
async function replaceFile({
  file,
  folderKey,
  allowedMimeTypes,
  isPrivateFile = false,
  tags = [],
  previousFileId = null,
  isPreviousReferencedFn = null,
  persistFn,
}) {
  const uploaded = await uploadFile({
    file,
    folderKey,
    allowedMimeTypes,
    isPrivateFile,
    tags,
  });

  try {
    const result = await persistFn(uploaded);

    if (previousFileId && previousFileId !== uploaded.fileId) {
      let stillReferenced = false;
      if (typeof isPreviousReferencedFn === 'function') {
        stillReferenced = await isPreviousReferencedFn(previousFileId);
      }
      if (!stillReferenced) {
        await deleteFile(previousFileId).catch((cleanupErr) => {
          logger.warn(
            { err: cleanupErr.message, previousFileId },
            'Failed to clean up superseded ImageKit file'
          );
        });
      }
    }

    return { uploaded, result };
  } catch (dbErr) {
    await deleteFile(uploaded.fileId).catch((rollbackErr) => {
      logger.warn(
        { err: rollbackErr.message, fileId: uploaded.fileId },
        'Failed to roll back ImageKit file after DB error'
      );
    });
    throw dbErr;
  }
}

async function getFileDetails(fileId) {
  if (!fileId) {
    throw new ApiError(400, 'fileId is required', 'FILE_ID_REQUIRED');
  }
  try {
    const file = await imagekitClient.files.get(String(fileId));
    return {
      fileId: file.fileId,
      name: file.name,
      filePath: file.filePath,
      url: file.url,
      fileType: file.fileType,
      size: file.size,
      isPrivateFile: Boolean(file.isPrivateFile),
      createdAt: file.createdAt,
    };
  } catch (err) {
    if (err && (err.status === 404 || err.name === 'NotFoundError')) {
      throw new ApiError(404, 'File not found in cloud storage', 'FILE_NOT_FOUND');
    }
    logger.error({ err: err.message, fileId }, 'ImageKit getFileDetails failed');
    throw new ApiError(502, 'Failed to retrieve file metadata', 'IMAGEKIT_FETCH_FAILED');
  }
}

function getSignedFileUrl(filePath, expiresInSeconds = 300) {
  if (!filePath) {
    throw new ApiError(400, 'filePath is required for signed URL generation', 'FILE_PATH_REQUIRED');
  }
  return imagekitClient.helper.buildSrc({
    urlEndpoint,
    src: filePath.startsWith('/') ? filePath : `/${filePath}`,
    signed: true,
    expiresIn: expiresInSeconds,
  });
}

function getUploadAuthParameters() {
  const params = imagekitClient.helper.getAuthenticationParameters();
  return {
    ...params,
    publicKey,
    urlEndpoint,
  };
}

module.exports = {
  ALLOWED_FOLDERS,
  resolveFolder,
  uploadFile,
  deleteFile,
  replaceFile,
  getFileDetails,
  getSignedFileUrl,
  getUploadAuthParameters,
};
