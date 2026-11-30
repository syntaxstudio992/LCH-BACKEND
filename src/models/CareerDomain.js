const mongoose = require('mongoose');

const PREDEFINED_CAREER_DOMAINS = Object.freeze([
  'Full Stack Developer',
  'Backend Developer',
  'Frontend Developer',
  'Freelancer',
  'Other',
]);

const careerDomainSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    openingCount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
      validate: {
        validator: Number.isInteger,
        message: 'Opening count must be a non-negative integer',
      },
    },
  },
  {
    timestamps: true,
    versionKey: false,
  }
);

careerDomainSchema.index({ name: 1 }, { unique: true, collation: { locale: 'en', strength: 2 } });

const CareerDomain = mongoose.model('CareerDomain', careerDomainSchema);

module.exports = CareerDomain;
module.exports.PREDEFINED_CAREER_DOMAINS = PREDEFINED_CAREER_DOMAINS;
