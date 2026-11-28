const Service = require('../models/Service');
const Inquiry = require('../models/Inquiry');
const SiteSetting = require('../models/SiteSetting');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { getNextCode } = require('../utils/codeGenerator');
const { LCH_DISCLAIMERS, SEGMENTS } = require('../constants/statuses');
const { notifyAdmins, recordActivity } = require('../services/audit.service');
const { publicDataCache } = require('../utils/cache');
const env = require('../config/env');

async function getOrCreateSettings() {
  let settings = await SiteSetting.findById('global');
  if (!settings) {
    settings = await SiteSetting.create({
      _id: 'global',
      disclaimers: {
        marketing: LCH_DISCLAIMERS.MARKETING_NO_GUARANTEE,
        hr: LCH_DISCLAIMERS.HR_COMPLIANCE,
        general: LCH_DISCLAIMERS.GENERAL_PRELAUNCH,
      },
    });
  }
  return settings;
}

async function getCachedSettingsLean() {
  const cached = publicDataCache.get('settings_lean');
  if (cached) return cached;
  const settings = await getOrCreateSettings();
  const lean = typeof settings.toObject === 'function' ? settings.toObject() : settings;
  publicDataCache.set('settings_lean', lean);
  return lean;
}

function setPublicCacheHeaders(res) {
  if (env.NODE_ENV !== 'test') {
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
  }
}

function filterPublishedWebsiteContent(websiteContent) {
  const wc = websiteContent || {};
  return {
    hero: wc.hero || {},
    about: wc.about || {},
    socialLinks: wc.socialLinks || {},
    faqs: (wc.faqs || [])
      .filter((f) => f.isPublished !== false)
      .sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0)),
    testimonials: (wc.testimonials || []).filter((t) => t.isPublished === true),
    portfolio: (wc.portfolio || []).filter((p) => p.isPublished === true),
  };
}

const getOverview = asyncHandler(async (_req, res) => {
  const cached = publicDataCache.get('public_overview');
  if (cached) {
    setPublicCacheHeaders(res);
    return sendSuccess(res, { data: cached });
  }

  const [settings, activeServices] = await Promise.all([
    getCachedSettingsLean(),
    Service.find({ isActive: true }).sort({ vertical: 1, displayOrder: 1 }).lean(),
  ]);

  const data = {
    company: {
      name: settings.companyName,
      tagline: settings.tagline,
      operatingRegion: settings.operatingRegion,
      profileStatus: settings.profileStatus,
      founderName: settings.founderName,
      partnerStatusNote: settings.partnerStatusNote,
      contact: settings.publicContact,
    },
    process: [
      {
        step: '01',
        title: 'Understand',
        summary: 'Discuss business goals, needs, constraints and expected outcomes.',
      },
      {
        step: '02',
        title: 'Plan',
        summary: 'Confirm scope, deliverables, timelines, resources and commercials.',
      },
      {
        step: '03',
        title: 'Execute',
        summary: 'Assign verified people and work to the approved plan.',
      },
      {
        step: '04',
        title: 'Review',
        summary: 'Share progress, collect feedback and complete agreed handover.',
      },
    ],
    segments: SEGMENTS.filter((s) => s !== 'other'),
    activeServices,
    disclaimers: settings.disclaimers,
    seo: settings.seo,
    websiteContent: filterPublishedWebsiteContent(settings.websiteContent),
  };

  publicDataCache.set('public_overview', data);
  setPublicCacheHeaders(res);
  return sendSuccess(res, { data });
});

const getPublicContent = asyncHandler(async (_req, res) => {
  const settings = await getCachedSettingsLean();
  setPublicCacheHeaders(res);
  return sendSuccess(res, {
    data: {
      websiteContent: filterPublishedWebsiteContent(settings.websiteContent),
    },
  });
});

const listActiveServices = asyncHandler(async (req, res) => {
  const verticalKey = req.query.vertical ? String(req.query.vertical) : 'all';
  const cacheKey = `active_services:${verticalKey}`;
  const cached = publicDataCache.get(cacheKey);
  if (cached) {
    setPublicCacheHeaders(res);
    return sendSuccess(res, { data: { services: cached } });
  }

  const filter = { isActive: true };
  if (req.query.vertical) {
    filter.vertical = String(req.query.vertical);
  }
  const services = await Service.find(filter).sort({ displayOrder: 1, name: 1 }).lean();
  publicDataCache.set(cacheKey, services);
  setPublicCacheHeaders(res);
  return sendSuccess(res, { data: { services } });
});

const getActiveServiceBySlug = asyncHandler(async (req, res) => {
  const slug = String(req.params.slug).toLowerCase();
  const cacheKey = `active_service:${slug}`;
  const cached = publicDataCache.get(cacheKey);
  if (cached) {
    setPublicCacheHeaders(res);
    return sendSuccess(res, { data: { service: cached } });
  }

  const service = await Service.findOne({ slug, isActive: true }).lean();
  if (!service) {
    throw new ApiError(404, 'Service not found or currently inactive', 'SERVICE_NOT_FOUND');
  }
  publicDataCache.set(cacheKey, service);
  setPublicCacheHeaders(res);
  return sendSuccess(res, { data: { service } });
});

const submitPublicInquiry = asyncHandler(async (req, res) => {
  const uniqueRefs = [...new Set(req.body.services)];
  const objectIdRegex = /^[0-9a-fA-F]{24}$/;
  const resolvedServicesMap = new Map();

  const idRefs = uniqueRefs.filter((ref) => objectIdRegex.test(ref));
  const textRefs = uniqueRefs.filter((ref) => !objectIdRegex.test(ref)).map((r) => r.toLowerCase());

  if (idRefs.length > 0) {
    const byId = await Service.find({ _id: { $in: idRefs }, isActive: true }).select('_id name');
    if (byId.length !== idRefs.length) {
      throw new ApiError(
        400,
        'One or more selected services are unavailable or inactive',
        'INACTIVE_SERVICE_SELECTED'
      );
    }
    for (const svc of byId) {
      resolvedServicesMap.set(String(svc._id), svc);
    }
  }

  if (textRefs.length > 0) {
    const bySlugOrVertical = await Service.find({
      isActive: true,
      $or: [{ slug: { $in: textRefs } }, { vertical: { $in: textRefs } }],
    }).select('_id name slug vertical');

    for (const ref of textRefs) {
      const match = bySlugOrVertical.find((s) => s.slug === ref || s.vertical === ref);
      if (!match) {
        throw new ApiError(
          400,
          'One or more selected services are unavailable or inactive',
          'INACTIVE_SERVICE_SELECTED'
        );
      }
      resolvedServicesMap.set(String(match._id), match);
    }
  }

  const activeServices = [...resolvedServicesMap.values()];
  const uniqueServiceIds = activeServices.map((s) => s._id);

  if (uniqueServiceIds.length === 0) {
    throw new ApiError(
      400,
      'One or more selected services are unavailable or inactive',
      'INACTIVE_SERVICE_SELECTED'
    );
  }

  const code = await getNextCode('inquiry', 'LCH-L');
  const inquiry = await Inquiry.create({
    code,
    name: req.body.name,
    email: req.body.email,
    phone: req.body.phone,
    companyName: req.body.companyName,
    segment: req.body.segment,
    services: uniqueServiceIds,
    message: req.body.message,
    budgetRange: req.body.budgetRange,
    expectedTimeline: req.body.expectedTimeline,
    location: req.body.location,
    source: req.body.source,
    consent: req.body.consent,
    submittedBy: req.user?._id || null,
    clientId: req.user?.clientId || null,
    ip: req.ip,
    userAgent: req.get('user-agent') || '',
  });

  await Promise.all([
    recordActivity({
      action: 'inquiry.submitted_public',
      entityType: 'Inquiry',
      entityId: inquiry._id,
      ip: req.ip,
    }),
    notifyAdmins({
      type: 'new_inquiry',
      title: `New Inquiry ${inquiry.code}`,
      message: `${inquiry.name} (${inquiry.companyName || 'Individual'}) submitted an inquiry for ${activeServices.map((s) => s.name).join(', ')}.`,
      link: `/admin/leads/${inquiry._id}`,
      sendEmail: true,
    }),
  ]);

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Your requirement has been received. Our team will review and reach out shortly.',
    data: {
      inquiry: {
        id: inquiry._id,
        code: inquiry.code,
        status: inquiry.status,
      },
    },
  });
});

const getSitemapXml = asyncHandler(async (_req, res) => {
  const [settings, activeServices] = await Promise.all([
    getOrCreateSettings(),
    Service.find({ isActive: true }).select('slug updatedAt').lean(),
  ]);

  const baseUrl = (settings.seo?.canonicalBaseUrl || env.APP_URL).replace(/\/+$/, '');
  const staticRoutes = ['', '/about', '/services', '/industries', '/how-we-work', '/contact'];

  const urls = staticRoutes.map((route) => ({
    loc: `${baseUrl}${route || '/'}`,
    lastmod: new Date().toISOString().slice(0, 10),
  }));

  for (const service of activeServices) {
    urls.push({
      loc: `${baseUrl}/services/${encodeURIComponent(service.slug)}`,
      lastmod: new Date(service.updatedAt || Date.now()).toISOString().slice(0, 10),
    });
  }

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map(
      (u) =>
        `  <url><loc>${u.loc}</loc><lastmod>${u.lastmod}</lastmod></url>`
    ),
    '</urlset>',
  ].join('\n');

  res.setHeader('Content-Type', 'application/xml; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.status(200).send(xml);
});

const getRobotsTxt = asyncHandler(async (_req, res) => {
  const settings = await getOrCreateSettings();
  const baseUrl = (settings.seo?.canonicalBaseUrl || env.APP_URL).replace(/\/+$/, '');
  const body = [
    'User-agent: *',
    'Allow: /',
    'Disallow: /admin/',
    'Disallow: /portal/',
    'Disallow: /api/',
    `Sitemap: ${baseUrl}/api/v1/public/sitemap.xml`,
  ].join('\n');

  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  return res.status(200).send(body);
});

const getIndustries = asyncHandler(async (_req, res) => {
  return sendSuccess(res, {
    data: {
      marketFocus: {
        primary: ['Noida', 'Greater Noida', 'Greater Noida West'],
        expansionNote:
          'Initial market focus in Noida and Greater Noida, with capability to evaluate assignments in other locations based on project requirements.',
      },
      industries: [
        {
          key: 'healthcare',
          name: 'Hospitals & Healthcare',
          supportFocus:
            'Recruitment coordination, website support, and digital communication requirements.',
        },
        {
          key: 'education',
          name: 'Education',
          supportFocus:
            'Hiring support, institutional websites, admissions communication, and online visibility.',
        },
        {
          key: 'manufacturing',
          name: 'Manufacturing & Industrial',
          supportFocus:
            'Talent sourcing, business websites, product catalogues, and digital presence.',
        },
        {
          key: 'startup_sme',
          name: 'Startups & SMEs',
          supportFocus:
            'Flexible support for early-stage teams, websites, marketing, and online operations.',
        },
        {
          key: 'local_business',
          name: 'Local Businesses',
          supportFocus:
            'Online presence, creative support, recruitment, and e-commerce assistance.',
        },
        {
          key: 'enterprise',
          name: 'Growing Enterprises',
          supportFocus:
            'Defined project support and coordination across multiple business functions.',
        },
      ],
    },
  });
});

module.exports = {
  getOrCreateSettings,
  getOverview,
  getPublicContent,
  getIndustries,
  listActiveServices,
  getActiveServiceBySlug,
  submitPublicInquiry,
  getSitemapXml,
  getRobotsTxt,
};
