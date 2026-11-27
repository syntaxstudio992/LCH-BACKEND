const mongoose = require('mongoose');
const { VERTICALS } = require('../constants/statuses');
const fileAssetSchema = require('./common/fileAsset.schema');

const serviceSchema = new mongoose.Schema(
  {
    vertical: { type: String, enum: VERTICALS, required: true },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    shortDescription: { type: String, required: true, trim: true, maxlength: 300 },
    description: { type: String, trim: true, maxlength: 3000 },
    deliverables: { type: [String], default: [] },
    defaultExclusions: { type: [String], default: [] },
    disclaimer: { type: String, trim: true, maxlength: 1000 },
    isActive: { type: Boolean, default: false },
    displayOrder: { type: Number, default: 0 },
    icon: { type: String, trim: true, maxlength: 80 },
    image: { type: fileAssetSchema, default: null },
  },
  { timestamps: true }
);

serviceSchema.index({ isActive: 1, displayOrder: 1 });
serviceSchema.index({ vertical: 1, isActive: 1 });

module.exports = mongoose.model('Service', serviceSchema);
