const JobRequisition = require('../models/JobRequisition');
const Candidate = require('../models/Candidate');
const Application = require('../models/Application');
const Interview = require('../models/Interview');
const Client = require('../models/Client');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { sendSuccess } = require('../utils/apiResponse');
const { parsePagination, buildPaginationMeta } = require('../utils/pagination');
const { getNextCode } = require('../utils/codeGenerator');
const { ROLES } = require('../constants/roles');
const { assertClientAccess, shapeApplicationForUser } = require('../services/scope.service');
const { recordActivity, notifyUsers } = require('../services/audit.service');
const emailService = require('../services/email.service');
const { DOCUMENT_MIME_TYPES } = require('../middlewares/upload.middleware');
const imagekitService = require('../services/imagekit.service');
const { isFileReferencedElsewhere } = require('./upload.controller');

// --- Job Requisitions ---
const listJobs = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'targetCloseDate', 'status', 'code'],
    '-createdAt'
  );

  const filter = {};
  if (req.user.role === ROLES.CLIENT) {
    filter.clientId = req.user.clientId;
    filter.clientVisible = true;
  } else if (req.query.clientId) {
    filter.clientId = req.query.clientId;
  }
  if (req.query.status) filter.status = req.query.status;

  const [jobs, total] = await Promise.all([
    JobRequisition.find(filter)
      .populate('clientId', 'companyName code')
      .populate('recruiter', 'name email')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    JobRequisition.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { jobs },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const getJob = asyncHandler(async (req, res) => {
  const job = await JobRequisition.findById(req.params.id)
    .populate('clientId', 'companyName code')
    .populate('recruiter', 'name email')
    .lean();

  if (!job) {
    throw new ApiError(404, 'Job requisition not found', 'JOB_NOT_FOUND');
  }
  assertClientAccess(req.user, job.clientId?._id || job.clientId);
  if (req.user.role === ROLES.CLIENT && !job.clientVisible) {
    throw new ApiError(403, 'Job requisition is not shared with client', 'FORBIDDEN');
  }
  return sendSuccess(res, { data: { job } });
});

const createJob = asyncHandler(async (req, res) => {
  const clientExists = await Client.exists({ _id: req.body.clientId, isDeleted: false });
  if (!clientExists) {
    throw new ApiError(404, 'Client not found', 'CLIENT_NOT_FOUND');
  }

  const code = await getNextCode('job_requisition', 'LCH-JR');
  const job = await JobRequisition.create({
    ...req.body,
    code,
    recruiter: req.body.recruiter || req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'job.created',
    entityType: 'JobRequisition',
    entityId: job._id,
    ip: req.ip,
  });

  return sendSuccess(res, { statusCode: 201, message: 'Job requisition created', data: { job } });
});

const updateJob = asyncHandler(async (req, res) => {
  const job = await JobRequisition.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!job) {
    throw new ApiError(404, 'Job requisition not found', 'JOB_NOT_FOUND');
  }
  await recordActivity({
    actor: req.user._id,
    action: 'job.updated',
    entityType: 'JobRequisition',
    entityId: job._id,
    changes: req.body,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Job requisition updated', data: { job } });
});

// --- Candidates ---
const listCandidates = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'name', 'totalExperienceYears'],
    '-createdAt'
  );

  const filter = { isDeleted: false };
  if (req.query.search) {
    const escaped = String(req.query.search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(escaped, 'i');
    filter.$or = [{ name: regex }, { currentTitle: regex }, { skills: regex }];
  }

  const [candidates, total] = await Promise.all([
    Candidate.find(filter).sort(sort).skip(skip).limit(limit).lean(),
    Candidate.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { candidates },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const createCandidate = asyncHandler(async (req, res) => {
  const candidate = await Candidate.create({
    ...req.body,
    linkedinUrl: req.body.linkedinUrl || undefined,
    consent: {
      given: req.body.consent.given,
      at: req.body.consent.given ? req.body.consent.at || new Date() : null,
      method: req.body.consent.method || 'recruiter_recorded',
    },
    addedBy: req.user._id,
  });

  await recordActivity({
    actor: req.user._id,
    action: 'candidate.created',
    entityType: 'Candidate',
    entityId: candidate._id,
    ip: req.ip,
  });

  return sendSuccess(res, { statusCode: 201, message: 'Candidate added', data: { candidate } });
});

const updateCandidate = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOneAndUpdate(
    { _id: req.params.id, isDeleted: false },
    { $set: req.body },
    { new: true, runValidators: true }
  );
  if (!candidate) {
    throw new ApiError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
  }
  return sendSuccess(res, { message: 'Candidate updated', data: { candidate } });
});

const deleteCandidatePrivacy = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, isDeleted: false });
  if (!candidate) {
    throw new ApiError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
  }

  const previousResumeFileId = candidate.resumeFile?.fileId || null;

  candidate.name = `Deleted Candidate ${String(candidate._id).slice(-6)}`;
  candidate.email = undefined;
  candidate.phone = undefined;
  candidate.linkedinUrl = undefined;
  candidate.resumeFile = null;
  candidate.isDeleted = true;
  await candidate.save();

  if (previousResumeFileId && !(await isFileReferencedElsewhere(previousResumeFileId))) {
    await imagekitService.deleteFile(previousResumeFileId).catch(() => {});
  }

  await recordActivity({
    actor: req.user._id,
    action: 'candidate.anonymized_deleted',
    entityType: 'Candidate',
    entityId: candidate._id,
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Candidate personal data deleted/anonymized', data: null });
});

const uploadCandidateResume = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, isDeleted: false });
  if (!candidate) {
    throw new ApiError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
  }
  if (!candidate.consent?.given) {
    throw new ApiError(
      400,
      'Candidate consent must be recorded before storing resume documents',
      'CONSENT_REQUIRED'
    );
  }

  await imagekitService.replaceFile({
    file: req.file,
    folderKey: 'resumes',
    allowedMimeTypes: DOCUMENT_MIME_TYPES,
    isPrivateFile: true,
    tags: ['candidate-resume', String(candidate._id)],
    previousFileId: candidate.resumeFile?.fileId || null,
    isPreviousReferencedFn: isFileReferencedElsewhere,
    persistFn: async (uploaded) => {
      candidate.resumeFile = uploaded;
      await candidate.save();
    },
  });

  await recordActivity({
    actor: req.user._id,
    action: 'candidate.resume_uploaded',
    entityType: 'Candidate',
    entityId: candidate._id,
    changes: { fileId: candidate.resumeFile?.fileId },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Resume uploaded securely to ImageKit', data: { candidate } });
});

const downloadCandidateResume = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, isDeleted: false }).lean();
  if (!candidate || !candidate.resumeFile?.filePath) {
    throw new ApiError(404, 'Resume not found', 'RESUME_NOT_FOUND');
  }

  // If client role, verify this candidate is shared with one of their requisitions
  if (req.user.role === ROLES.CLIENT) {
    const sharedApp = await Application.findOne({
      candidateId: candidate._id,
      sharedWithClient: true,
    }).populate('requisitionId', 'clientId');
    if (!sharedApp || !sharedApp.requisitionId) {
      throw new ApiError(403, 'Access denied to candidate resume', 'FORBIDDEN');
    }
    assertClientAccess(req.user, sharedApp.requisitionId.clientId);
  }

  const expiresInSeconds = 300;
  const downloadUrl = imagekitService.getSignedFileUrl(candidate.resumeFile.filePath, expiresInSeconds);

  if (req.query.redirect === 'true') {
    return res.redirect(302, downloadUrl);
  }

  return sendSuccess(res, {
    message: 'Signed resume download URL generated',
    data: {
      downloadUrl,
      expiresInSeconds,
      resume: {
        originalName: candidate.resumeFile.originalName,
        mimeType: candidate.resumeFile.mimeType,
        sizeBytes: candidate.resumeFile.sizeBytes,
        fileId: candidate.resumeFile.fileId,
        filePath: candidate.resumeFile.filePath,
      },
    },
  });
});

// --- Applications ---
const listApplications = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['createdAt', 'updatedAt', 'stage', 'matchScore'],
    '-createdAt'
  );

  const filter = {};
  if (req.query.requisitionId) filter.requisitionId = req.query.requisitionId;
  if (req.query.stage) filter.stage = req.query.stage;

  if (req.user.role === ROLES.CLIENT) {
    const clientJobs = await JobRequisition.find({
      clientId: req.user.clientId,
      clientVisible: true,
    }).select('_id');
    const allowedJobIds = clientJobs.map((j) => String(j._id));
    if (filter.requisitionId && !allowedJobIds.includes(String(filter.requisitionId))) {
      throw new ApiError(403, 'Access denied to this requisition pipeline', 'FORBIDDEN');
    }
    if (!filter.requisitionId) {
      filter.requisitionId = { $in: allowedJobIds };
    }
    filter.sharedWithClient = true;
  }

  const [docs, total] = await Promise.all([
    Application.find(filter)
      .populate('requisitionId', 'code title clientId')
      .populate('candidateId', 'name email phone currentTitle totalExperienceYears skills linkedinUrl')
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Application.countDocuments(filter),
  ]);

  const applications = docs.map((d) => shapeApplicationForUser(d, req.user));

  return sendSuccess(res, {
    data: { applications },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const createApplication = asyncHandler(async (req, res) => {
  const [job, candidate] = await Promise.all([
    JobRequisition.findById(req.body.requisitionId),
    Candidate.findOne({ _id: req.body.candidateId, isDeleted: false }),
  ]);
  if (!job) throw new ApiError(404, 'Job requisition not found', 'JOB_NOT_FOUND');
  if (!candidate) throw new ApiError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');

  const appDoc = await Application.create({
    requisitionId: job._id,
    candidateId: candidate._id,
    screeningNotes: req.body.screeningNotes,
    matchScore: req.body.matchScore ?? null,
    stageHistory: [{ stage: 'sourced', by: req.user._id, at: new Date(), note: 'Added to pipeline' }],
  });

  await recordActivity({
    actor: req.user._id,
    action: 'application.created',
    entityType: 'Application',
    entityId: appDoc._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Candidate added to requisition pipeline',
    data: { application: appDoc },
  });
});

const updateApplicationStage = asyncHandler(async (req, res) => {
  const appDoc = await Application.findById(req.params.id);
  if (!appDoc) {
    throw new ApiError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
  }

  const previousStage = appDoc.stage;
  if (req.body.stage && req.body.stage !== appDoc.stage) {
    appDoc.stage = req.body.stage;
    appDoc.stageHistory.push({
      stage: req.body.stage,
      by: req.user._id,
      at: new Date(),
      note: req.body.note || '',
    });
  }

  if (req.body.screeningNotes !== undefined) appDoc.screeningNotes = req.body.screeningNotes;
  if (req.body.matchScore !== undefined) appDoc.matchScore = req.body.matchScore;
  if (req.body.sharedWithClient !== undefined) appDoc.sharedWithClient = req.body.sharedWithClient;
  if (req.body.rejectionReason !== undefined) appDoc.rejectionReason = req.body.rejectionReason;
  if (req.body.offer !== undefined) appDoc.offer = req.body.offer;

  await appDoc.save();

  if (
    req.body.stage &&
    req.body.stage !== previousStage &&
    ['shortlisted', 'interview', 'offered', 'hired'].includes(appDoc.stage)
  ) {
    const populatedApp = await Application.findById(appDoc._id)
      .populate('candidateId', 'name email')
      .populate('requisitionId', 'title code clientId')
      .lean();

    const candidate = populatedApp?.candidateId;
    const job = populatedApp?.requisitionId;

    if (appDoc.sharedWithClient && job?.clientId) {
      const clientUsers = await User.find({
        clientId: job.clientId,
        role: ROLES.CLIENT,
        isActive: true,
        isDeleted: { $ne: true },
      }).distinct('_id');
      await notifyUsers({
        userIds: clientUsers,
        type: 'recruitment_stage_update',
        title: `Candidate Update (${appDoc.stage}): ${job.title}`,
        message: `${candidate?.name || 'Candidate'} moved to "${appDoc.stage}" for ${job.title} (${job.code}).`,
        link: `/portal/recruitment/applications/${appDoc._id}`,
        sendEmail: true,
      });
    }

    if (candidate?.email && ['offered', 'hired'].includes(appDoc.stage)) {
      await emailService.sendNotificationEmail({
        to: candidate.email,
        name: candidate.name,
        subject: `Application Update (${appDoc.stage}): ${job?.title || 'LCH Recruitment'}`,
        heading: 'Application Status Update',
        message: `Your application for ${job?.title || 'the open role'} has progressed to the "${appDoc.stage}" stage.`,
        details: [
          { label: 'Role', value: job?.title || 'Role' },
          { label: 'Current Stage', value: appDoc.stage },
        ],
      });
    }
  }

  await recordActivity({
    actor: req.user._id,
    action: 'application.stage_updated',
    entityType: 'Application',
    entityId: appDoc._id,
    changes: { stage: appDoc.stage, sharedWithClient: appDoc.sharedWithClient },
    ip: req.ip,
  });

  return sendSuccess(res, { message: 'Application updated', data: { application: appDoc } });
});

const submitApplicationClientFeedback = asyncHandler(async (req, res) => {
  const appDoc = await Application.findById(req.params.id).populate('requisitionId', 'clientId');
  if (!appDoc || !appDoc.requisitionId) {
    throw new ApiError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
  }
  assertClientAccess(req.user, appDoc.requisitionId.clientId);
  if (!appDoc.sharedWithClient) {
    throw new ApiError(403, 'This candidate profile has not been shared with you', 'FORBIDDEN');
  }

  appDoc.clientFeedback = req.body.clientFeedback;
  await appDoc.save();

  return sendSuccess(res, {
    message: 'Feedback recorded',
    data: { application: shapeApplicationForUser(appDoc, req.user) },
  });
});

// --- Interviews ---
const listInterviews = asyncHandler(async (req, res) => {
  const { page, limit, skip, sort } = parsePagination(
    req.query,
    ['scheduledAt', 'createdAt', 'status'],
    'scheduledAt'
  );

  const filter = {};
  if (req.query.applicationId) filter.applicationId = req.query.applicationId;
  if (req.query.status) filter.status = req.query.status;

  const [interviews, total] = await Promise.all([
    Interview.find(filter)
      .populate({
        path: 'applicationId',
        populate: [
          { path: 'candidateId', select: 'name email phone' },
          { path: 'requisitionId', select: 'code title clientId' },
        ],
      })
      .sort(sort)
      .skip(skip)
      .limit(limit)
      .lean(),
    Interview.countDocuments(filter),
  ]);

  return sendSuccess(res, {
    data: { interviews },
    meta: buildPaginationMeta({ total, page, limit }),
  });
});

const createInterview = asyncHandler(async (req, res) => {
  const appDoc = await Application.findById(req.body.applicationId);
  if (!appDoc) {
    throw new ApiError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
  }

  const interview = await Interview.create({
    ...req.body,
    meetingLink: req.body.meetingLink || undefined,
    scheduledBy: req.user._id,
  });

  if (appDoc.stage === 'sourced' || appDoc.stage === 'screened' || appDoc.stage === 'shortlisted') {
    appDoc.stage = 'interview';
    appDoc.stageHistory.push({
      stage: 'interview',
      by: req.user._id,
      at: new Date(),
      note: `Interview round ${interview.round} scheduled`,
    });
    await appDoc.save();
  }

  const populatedDetails = await Application.findById(appDoc._id)
    .populate('candidateId', 'name email')
    .populate('requisitionId', 'title code recruiter')
    .lean();

  const candidate = populatedDetails?.candidateId;
  const job = populatedDetails?.requisitionId;
  const scheduledTime = new Date(interview.scheduledAt).toUTCString();
  const details = [
    { label: 'Position', value: job?.title || 'Role' },
    { label: 'Round', value: String(interview.round) },
    { label: 'Date & Time', value: scheduledTime },
    { label: 'Mode', value: interview.mode || 'video' },
    ...(interview.meetingLink ? [{ label: 'Meeting Link', value: interview.meetingLink }] : []),
    ...(interview.location ? [{ label: 'Location', value: interview.location }] : []),
  ];

  if (candidate?.email) {
    await emailService.sendNotificationEmail({
      to: candidate.email,
      name: candidate.name,
      subject: `Interview Scheduled: ${job?.title || 'LCH Recruitment'}`,
      heading: 'Interview Invitation',
      message: `Your round ${interview.round} interview for ${job?.title || 'the position'} has been scheduled.`,
      details,
      idempotencyKey: `interview-scheduled-cand-${interview._id}`,
    });
  }

  if (Array.isArray(interview.interviewers)) {
    await Promise.allSettled(
      interview.interviewers
        .filter((i) => i?.email)
        .map((interviewer) =>
          emailService.sendNotificationEmail({
            to: interviewer.email,
            name: interviewer.name || 'Interviewer',
            subject: `Interviewer Assignment: ${candidate?.name || 'Candidate'} (${job?.title || 'Role'})`,
            heading: 'Interview Panel Notification',
            message: `You have been scheduled to interview ${candidate?.name || 'a candidate'} for ${job?.title || 'the open role'}.`,
            details,
            idempotencyKey: `interview-scheduled-panel-${interview._id}-${interviewer.email}`,
          })
        )
    );
  }

  await recordActivity({
    actor: req.user._id,
    action: 'interview.scheduled',
    entityType: 'Interview',
    entityId: interview._id,
    ip: req.ip,
  });

  return sendSuccess(res, {
    statusCode: 201,
    message: 'Interview scheduled',
    data: { interview },
  });
});

const updateInterview = asyncHandler(async (req, res) => {
  const existing = await Interview.findById(req.params.id).lean();
  if (!existing) {
    throw new ApiError(404, 'Interview not found', 'INTERVIEW_NOT_FOUND');
  }

  const interview = await Interview.findByIdAndUpdate(
    req.params.id,
    { $set: req.body },
    { new: true, runValidators: true }
  );

  const scheduleOrStatusChanged =
    (req.body.scheduledAt &&
      new Date(req.body.scheduledAt).getTime() !== new Date(existing.scheduledAt).getTime()) ||
    (req.body.status && ['rescheduled', 'cancelled'].includes(req.body.status)) ||
    (req.body.mode && req.body.mode !== existing.mode) ||
    (req.body.location && req.body.location !== existing.location) ||
    (req.body.meetingLink && req.body.meetingLink !== existing.meetingLink);

  if (scheduleOrStatusChanged) {
    const populatedDetails = await Application.findById(interview.applicationId)
      .populate('candidateId', 'name email')
      .populate('requisitionId', 'title code')
      .lean();
    const candidate = populatedDetails?.candidateId;
    const job = populatedDetails?.requisitionId;
    const details = [
      { label: 'Position', value: job?.title || 'Role' },
      { label: 'Status', value: interview.status },
      { label: 'Date & Time', value: new Date(interview.scheduledAt).toUTCString() },
      { label: 'Mode', value: interview.mode || 'video' },
      ...(interview.meetingLink ? [{ label: 'Meeting Link', value: interview.meetingLink }] : []),
    ];

    if (candidate?.email) {
      await emailService.sendNotificationEmail({
        to: candidate.email,
        name: candidate.name,
        subject: `Interview Updated (${interview.status}): ${job?.title || 'LCH Recruitment'}`,
        heading: 'Interview Schedule Update',
        message: `Your round ${interview.round} interview for ${job?.title || 'the position'} has been updated.`,
        details,
      });
    }
  }

  await recordActivity({
    actor: req.user._id,
    action: 'interview.updated',
    entityType: 'Interview',
    entityId: interview._id,
    changes: req.body,
    ip: req.ip,
  });
  return sendSuccess(res, { message: 'Interview updated', data: { interview } });
});

const getCandidate = asyncHandler(async (req, res) => {
  const candidate = await Candidate.findOne({ _id: req.params.id, isDeleted: false }).lean();
  if (!candidate) {
    throw new ApiError(404, 'Candidate not found', 'CANDIDATE_NOT_FOUND');
  }
  return sendSuccess(res, { data: { candidate } });
});

const getApplication = asyncHandler(async (req, res) => {
  const appDoc = await Application.findById(req.params.id)
    .populate('requisitionId', 'code title clientId clientVisible')
    .populate('candidateId', 'name email phone currentTitle totalExperienceYears skills linkedinUrl');

  if (!appDoc || !appDoc.requisitionId) {
    throw new ApiError(404, 'Application not found', 'APPLICATION_NOT_FOUND');
  }
  if (req.user.role === ROLES.CLIENT) {
    assertClientAccess(req.user, appDoc.requisitionId.clientId);
    if (!appDoc.sharedWithClient || !appDoc.requisitionId.clientVisible) {
      throw new ApiError(403, 'Application not shared with client', 'FORBIDDEN');
    }
  }
  return sendSuccess(res, { data: { application: shapeApplicationForUser(appDoc, req.user) } });
});

const getInterview = asyncHandler(async (req, res) => {
  const interview = await Interview.findById(req.params.id)
    .populate({
      path: 'applicationId',
      populate: [
        { path: 'candidateId', select: 'name email phone' },
        { path: 'requisitionId', select: 'code title clientId' },
      ],
    })
    .lean();

  if (!interview) {
    throw new ApiError(404, 'Interview not found', 'INTERVIEW_NOT_FOUND');
  }
  return sendSuccess(res, { data: { interview } });
});

const getJobPipelineReport = asyncHandler(async (req, res) => {
  const job = await JobRequisition.findById(req.params.id).lean();
  if (!job) {
    throw new ApiError(404, 'Job requisition not found', 'JOB_NOT_FOUND');
  }
  if (req.user.role === ROLES.CLIENT) {
    assertClientAccess(req.user, job.clientId);
    if (!job.clientVisible) {
      throw new ApiError(403, 'Job requisition is not visible to client', 'FORBIDDEN');
    }
  }

  const matchFilter = { requisitionId: job._id };
  if (req.user.role === ROLES.CLIENT) {
    matchFilter.sharedWithClient = true;
  }

  const [stageBreakdown, applicationIds] = await Promise.all([
    Application.aggregate([
      { $match: matchFilter },
      { $group: { _id: '$stage', count: { $sum: 1 } } },
    ]),
    Application.find(matchFilter).distinct('_id'),
  ]);

  const totalApplications = applicationIds.length;
  const scheduledInterviews =
    totalApplications > 0
      ? await Interview.countDocuments({
          applicationId: { $in: applicationIds },
          status: 'scheduled',
        })
      : 0;

  return sendSuccess(res, {
    data: {
      requisition: {
        id: job._id,
        code: job.code,
        title: job.title,
        status: job.status,
        openings: job.openings,
        targetCloseDate: job.targetCloseDate,
      },
      totalApplications,
      scheduledInterviews,
      stageBreakdown,
    },
  });
});

module.exports = {
  listJobs,
  getJob,
  createJob,
  updateJob,
  getJobPipelineReport,
  listCandidates,
  getCandidate,
  createCandidate,
  updateCandidate,
  deleteCandidatePrivacy,
  uploadCandidateResume,
  downloadCandidateResume,
  listApplications,
  getApplication,
  createApplication,
  updateApplicationStage,
  submitApplicationClientFeedback,
  listInterviews,
  getInterview,
  createInterview,
  updateInterview,
};
