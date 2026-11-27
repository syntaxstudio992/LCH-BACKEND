const mongoose = require('mongoose');

const fileAssetSchema = new mongoose.Schema(
  {
    url: { type: String, default: null },
    fileId: { type: String, default: null },
    fileName: { type: String, default: null },
    filePath: { type: String, default: null },
    originalName: { type: String, default: null },
    mimeType: { type: String, default: null },
    sizeBytes: { type: Number, default: null },
    isPrivateFile: { type: Boolean, default: false },
  },
  { _id: false }
);

module.exports = fileAssetSchema;
