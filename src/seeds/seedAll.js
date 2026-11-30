const bcrypt = require('bcryptjs');
const env = require('../config/env');
const { connectDB, disconnectDB } = require('../config/db');
const logger = require('../config/logger');
const User = require('../models/User');
const Service = require('../models/Service');
const SiteSetting = require('../models/SiteSetting');
const { ROLES } = require('../constants/roles');
const { LCH_DISCLAIMERS, DEFAULT_ECOMMERCE_EXCLUSIONS } = require('../constants/statuses');
const { BCRYPT_ROUNDS } = require('../services/auth.service');
const { ensureDefaultCareerDomains } = require('../controllers/career.controller');

const INITIAL_SERVICES = [
  {
    vertical: 'hr',
    name: 'HR & Recruitment Solutions',
    slug: 'hr-recruitment-solutions',
    shortDescription:
      'Talent sourcing, resume screening, interview coordination, staffing support, and recruitment pipeline reporting.',
    description:
      'Structured hiring assistance tailored to role, location, experience, and hiring volume. Every assignment begins with a clear job description, selection criteria, compensation range, and expected timeline.',
    deliverables: [
      'Job requirement & criteria alignment',
      'Candidate sourcing and resume shortlists',
      'Interview scheduling, reminders & feedback coordination',
      'Pipeline status and hiring activity summaries',
    ],
    defaultExclusions: [
      'Payroll, statutory compliance, or specialist HR advisory unless separately scoped with qualified resources',
    ],
    disclaimer: LCH_DISCLAIMERS.HR_COMPLIANCE,
    isActive: true,
    displayOrder: 1,
    icon: 'users',
  },
  {
    vertical: 'it',
    name: 'IT & Software Development',
    slug: 'it-software-development',
    shortDescription:
      'Business websites, e-commerce storefronts, requirement-led web applications, custom software coordination, and technical support.',
    description:
      'Technology services scoped with written requirements, milestones, acceptance criteria, and support terms. Delivered by qualified technical professionals or vetted specialist partners.',
    deliverables: [
      'Written technical specification & milestone plan',
      'Responsive website or web application implementation',
      'Quality checks against agreed acceptance criteria',
      'Handover documentation and agreed maintenance support',
    ],
    defaultExclusions: ['Third-party hosting, domain, and paid API licensing unless specified'],
    disclaimer: LCH_DISCLAIMERS.GENERAL_PRELAUNCH,
    isActive: true,
    displayOrder: 2,
    icon: 'code',
  },
  {
    vertical: 'digital_marketing',
    name: 'Digital Marketing & Creative',
    slug: 'digital-marketing-creative',
    shortDescription:
      'Social media management, content calendars, on-page SEO support, paid campaign coordination, and brand creative.',
    description:
      'Strategy-before-activity marketing support aligned to documented business goals, target audiences, and agreed reporting cadence.',
    deliverables: [
      'Audience & campaign goal definition',
      'Content calendars and creative coordination',
      'On-page SEO improvements and landing page updates',
      'Periodic campaign performance reporting',
    ],
    defaultExclusions: ['Direct ad spend and third-party platform charges'],
    disclaimer: LCH_DISCLAIMERS.MARKETING_NO_GUARANTEE,
    isActive: true,
    displayOrder: 3,
    icon: 'megaphone',
  },
  {
    vertical: 'ecommerce',
    name: 'E-commerce Solutions',
    slug: 'ecommerce-solutions',
    shortDescription:
      'Online store setup support, product catalogue management, marketplace operations, order coordination, and reporting.',
    description:
      'Operational and digital support for businesses selling products online, subject to platform rules and client authorisations.',
    deliverables: [
      'Store structure, categories, and configuration support',
      'Catalogue listing updates (titles, descriptions, attributes, images)',
      'Order status tracking and dispatch workflow coordination',
      'Agreed catalogue and order workflow summaries',
    ],
    defaultExclusions: [...DEFAULT_ECOMMERCE_EXCLUSIONS],
    disclaimer: LCH_DISCLAIMERS.GENERAL_PRELAUNCH,
    isActive: true,
    displayOrder: 4,
    icon: 'shopping-bag',
  },
];

async function ensureConfiguredAdmin() {
  const adminEmail = env.ADMIN_EMAIL.toLowerCase();
  const existingAdmin = await User.findOne({ email: adminEmail });
  if (!existingAdmin) {
    const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, BCRYPT_ROUNDS);
    await User.create({
      name: env.ADMIN_NAME,
      email: adminEmail,
      passwordHash,
      role: ROLES.ADMIN,
      accountType: 'staff',
      accountStatus: 'active',
      emailVerified: true,
      emailVerifiedAt: new Date(),
      isActive: true,
      isDeleted: false,
    });
    logger.info({ email: adminEmail }, 'Configured Super Admin account initialized');
  } else {
    // Backfill lifecycle fields on pre-existing admin documents created before schema expansion
    await User.updateOne(
      { _id: existingAdmin._id },
      {
        $set: {
          role: ROLES.ADMIN,
          accountType: existingAdmin.accountType || 'staff',
          accountStatus: existingAdmin.accountStatus || 'active',
          emailVerified: existingAdmin.emailVerified ?? true,
          isActive: existingAdmin.isActive ?? true,
          isDeleted: existingAdmin.isDeleted ?? false,
        },
      }
    );
  }
}

async function seedAll() {
  await connectDB();
  await ensureConfiguredAdmin();

  for (const svc of INITIAL_SERVICES) {
    await Service.findOneAndUpdate(
      { slug: svc.slug },
      { $setOnInsert: svc },
      { upsert: true, new: true }
    );
  }
  logger.info('Seeded 4 LCH service verticals');

  await SiteSetting.findByIdAndUpdate(
    'global',
    {
      $setOnInsert: {
        _id: 'global',
        disclaimers: {
          marketing: LCH_DISCLAIMERS.MARKETING_NO_GUARANTEE,
          hr: LCH_DISCLAIMERS.HR_COMPLIANCE,
          ecommerce: DEFAULT_ECOMMERCE_EXCLUSIONS.join('; '),
          general: LCH_DISCLAIMERS.GENERAL_PRELAUNCH,
        },
      },
    },
    { upsert: true }
  );
  logger.info('Seeded global pre-launch site settings');

  await ensureDefaultCareerDomains();
  logger.info('Seeded 5 predefined career domains');

  await disconnectDB();
}

if (require.main === module) {
  seedAll()
    .then(() => {
      process.exit(0);
    })
    .catch((err) => {
      logger.error({ err: err.message }, 'Seed failed');
      process.exit(1);
    });
}

module.exports = {
  ensureConfiguredAdmin,
  seedAll,
  INITIAL_SERVICES,
};
