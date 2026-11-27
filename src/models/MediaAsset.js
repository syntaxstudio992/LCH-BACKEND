const mongoose = require('mongoose');

const mediaAssetSchema = new mongoose.Schema(
  {
    url: { type: String, required: true },
    fileId: { type: String, required: true, unique: true },
    fileName: { type: String, required: true },
    filePath: { type: String, required: true },
    originalName: { type: String, default: null },
    folder: { type: String, required: true },
    category: { type: String, default: 'general', trim: true, maxlength: 80 },
    mimeType: { type: String, required: true },
    sizeBytes: { type: Number, required: true },
    isPrivateFile: { type: Boolean, default: false },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
  },
  { timestamps: true }
);

mediaAssetSchema.index({ uploadedBy: 1, createdAt: -1 });
mediaAssetSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model('MediaAsset', mediaAssetSchema);
