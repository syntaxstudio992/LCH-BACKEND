const express = require('express');
const recruitmentController = require('../controllers/recruitment.controller');
const validate = require('../middlewares/validate.middleware');
const { authenticate, authorize } = require('../middlewares/auth.middleware');
const { uploadLimiter } = require('../middlewares/rateLimiter.middleware');
const { createUploadMiddleware, DOCUMENT_MIME_TYPES } = require('../middlewares/upload.middleware');
const { ROLES } = require('../constants/roles');
const { idParamSchema, paginationQuerySchema } = require('../validators/common.validator');
const {
  createJobSchema,
  updateJobSchema,
  listJobsSchema,
  createCandidateSchema,
  updateCandidateSchema,
  createApplicationSchema,
  updateApplicationStageSchema,
  applicationClientFeedbackSchema,
  createInterviewSchema,
  updateInterviewSchema,
} = require('../validators/recruitment.validator');

const router = express.Router();
const uploadResume = createUploadMiddleware(DOCUMENT_MIME_TYPES);

router.use(authenticate);

// Jobs
router.get('/jobs', authorize(ROLES.ADMIN, ROLES.RECRUITER, ROLES.CLIENT), validate(listJobsSchema), recruitmentController.listJobs);
router.get('/jobs/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER, ROLES.CLIENT), validate({ params: idParamSchema }), recruitmentController.getJob);
router.get('/jobs/:id/report', authorize(ROLES.ADMIN, ROLES.RECRUITER, ROLES.CLIENT), validate({ params: idParamSchema }), recruitmentController.getJobPipelineReport);
router.post('/jobs', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(createJobSchema), recruitmentController.createJob);
router.patch('/jobs/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(updateJobSchema), recruitmentController.updateJob);

// Candidates
router.get('/candidates', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate({ query: paginationQuerySchema }), recruitmentController.listCandidates);
router.get('/candidates/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate({ params: idParamSchema }), recruitmentController.getCandidate);
router.post('/candidates', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(createCandidateSchema), recruitmentController.createCandidate);
router.patch('/candidates/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(updateCandidateSchema), recruitmentController.updateCandidate);
router.delete('/candidates/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate({ params: idParamSchema }), recruitmentController.deleteCandidatePrivacy);
router.post(
  '/candidates/:id/resume',
  authorize(ROLES.ADMIN, ROLES.RECRUITER),
  uploadLimiter,
  validate({ params: idParamSchema }),
  uploadResume.single('resume'),
  recruitmentController.uploadCandidateResume
);
router.get(
  '/candidates/:id/resume',
  authorize(ROLES.ADMIN, ROLES.RECRUITER, ROLES.CLIENT),
  validate({ params: idParamSchema }),
  recruitmentController.downloadCandidateResume
);

// Applications
router.get('/applications', authorize(ROLES.ADMIN, ROLES.RECRUITER, ROLES.CLIENT), validate({ query: paginationQuerySchema }), recruitmentController.listApplications);
router.get('/applications/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER, ROLES.CLIENT), validate({ params: idParamSchema }), recruitmentController.getApplication);
router.post('/applications', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(createApplicationSchema), recruitmentController.createApplication);
router.patch('/applications/:id/stage', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(updateApplicationStageSchema), recruitmentController.updateApplicationStage);
router.post('/applications/:id/client-feedback', authorize(ROLES.CLIENT), validate(applicationClientFeedbackSchema), recruitmentController.submitApplicationClientFeedback);

// Interviews
router.get('/interviews', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate({ query: paginationQuerySchema }), recruitmentController.listInterviews);
router.get('/interviews/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate({ params: idParamSchema }), recruitmentController.getInterview);
router.post('/interviews', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(createInterviewSchema), recruitmentController.createInterview);
router.patch('/interviews/:id', authorize(ROLES.ADMIN, ROLES.RECRUITER), validate(updateInterviewSchema), recruitmentController.updateInterview);

module.exports = router;
