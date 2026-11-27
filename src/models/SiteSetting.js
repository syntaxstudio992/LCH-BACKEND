const mongoose = require('mongoose');
const fileAssetSchema = require('./common/fileAsset.schema');

const faqSchema = new mongoose.Schema(
  {
    question: { type: String, required: true, trim: true, maxlength: 300 },
    answer: { type: String, required: true, trim: true, maxlength: 2000 },
    category: { type: String, trim: true, maxlength: 80, default: 'general' },
    displayOrder: { type: Number, default: 0 },
    isPublished: { type: Boolean, default: true },
  },
  { _id: true }
);

const testimonialSchema = new mongoose.Schema(
  {
    authorName: { type: String, required: true, trim: true, maxlength: 120 },
    roleOrCompany: { type: String, trim: true, maxlength: 180 },
    quote: { type: String, required: true, trim: true, maxlength: 1200 },
    rating: { type: Number, min: 1, max: 5, default: 5 },
    avatar: { type: fileAssetSchema, default: null },
    isPublished: { type: Boolean, default: false },
  },
  { _id: true }
);

const portfolioItemSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 180 },
    vertical: { type: String, trim: true, maxlength: 60 },
    clientSegment: { type: String, trim: true, maxlength: 100 },
    summary: { type: String, required: true, trim: true, maxlength: 2000 },
    outcomes: { type: [String], default: [] },
    thumbnail: { type: fileAssetSchema, default: null },
    gallery: { type: [fileAssetSchema], default: [] },
    isPublished: { type: Boolean, default: false },
  },
  { _id: true }
);

const siteSettingSchema = new mongoose.Schema(
  {
    _id: { type: String, default: 'global' },
    companyName: { type: String, default: 'Lakshya Corporate Hub (LCH)' },
    tagline: { type: String, default: 'Your Business. Our Solutions.' },
    operatingRegion: {
      type: String,
      default: 'Greater Noida / Noida, Uttar Pradesh',
    },
    profileStatus: {
      type: String,
      default: 'Pre-launch / Inquiry-led onboarding',
    },
    founderName: { type: String, default: 'Lakshya Sharma' },
    partnerStatusNote: {
      type: String,
      default: 'Equal-partner model; technology partner details to be finalised before launch.',
    },
    publicContact: {
      email: { type: String, default: null },
      phone: { type: String, default: null },
      officeAddress: { type: String, default: null },
      inquiryOnlyMode: { type: Boolean, default: true },
    },
    disclaimers: {
      marketing: { type: String, default: '' },
      hr: { type: String, default: '' },
      ecommerce: { type: String, default: '' },
      general: { type: String, default: '' },
    },
    seo: {
      siteTitle: {
        type: String,
        default: 'Lakshya Corporate Hub (LCH) | HR, IT, Digital Marketing & E-commerce Solutions',
      },
      metaDescription: {
        type: String,
        default:
          'Lakshya Corporate Hub supports organisations in Noida and Greater Noida with HR & Recruitment, IT & Software Development, Digital Marketing, and E-commerce Solutions.',
      },
      canonicalBaseUrl: { type: String, default: '' },
    },
    websiteContent: {
      hero: {
        headline: { type: String, default: 'One hub. Multiple business solutions.' },
        subheadline: {
          type: String,
          default:
            'A multi-service corporate-solutions partner bringing HR & Recruitment, IT & Software Development, Digital Marketing, and E-commerce support together.',
        },
        ctaText: { type: String, default: 'Start a conversation' },
        ctaLink: { type: String, default: '/contact' },
        announcementBanner: { type: String, default: '' },
        bannerImage: { type: fileAssetSchema, default: null },
      },
      about: {
        image: { type: fileAssetSchema, default: null },
        purpose: {
          type: String,
          default:
            'Help businesses build capable teams, improve digital systems and strengthen their presence in the market.',
        },
        approach: {
          type: String,
          default:
            'Understand the requirement, define the scope, assign the right skills and deliver against agreed timelines.',
        },
        vision: {
          type: String,
          default:
            'To grow into a trusted corporate-solutions company that helps organisations work smarter, build stronger teams and adapt to a digital-first business environment.',
        },
        mission: {
          type: String,
          default:
            'To understand each client’s needs and deliver practical HR, technology and digital services through skilled people, transparent communication and accountable execution.',
        },
        objectives: {
          type: [String],
          default: [
            'Build long-term relationships through clear commitments and reliable service delivery.',
            'Connect clients with suitable talent and specialist execution resources.',
            'Offer technology and digital solutions aligned with business goals and budgets.',
            'Develop repeatable processes for quality, communication and timely delivery.',
            'Grow responsibly, adding services and team capacity as client demand develops.',
          ],
        },
      },
      socialLinks: {
        linkedin: { type: String, default: '' },
        instagram: { type: String, default: '' },
        facebook: { type: String, default: '' },
        x: { type: String, default: '' },
        youtube: { type: String, default: '' },
      },
      faqs: { type: [faqSchema], default: [] },
      testimonials: { type: [testimonialSchema], default: [] },
      portfolio: { type: [portfolioItemSchema], default: [] },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('SiteSetting', siteSettingSchema);
