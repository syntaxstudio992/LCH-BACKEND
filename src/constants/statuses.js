const VERTICALS = Object.freeze(['hr', 'it', 'digital_marketing', 'ecommerce']);

const SEGMENTS = Object.freeze([
  'healthcare',
  'education',
  'manufacturing',
  'startup_sme',
  'local_business',
  'enterprise',
  'other',
]);

const BUDGET_RANGES = Object.freeze(['lt_50k', '50k_2l', '2l_10l', 'gt_10l', 'undecided']);

const INQUIRY_SOURCES = Object.freeze(['website', 'referral', 'social', 'direct', 'other']);

const INQUIRY_STATUSES = Object.freeze([
  'new',
  'contacted',
  'discovery',
  'proposal_sent',
  'won',
  'lost',
  'on_hold',
]);

const PROPOSAL_STATUSES = Object.freeze([
  'draft',
  'sent',
  'approved',
  'rejected',
  'revision_requested',
]);

const COMMERCIAL_MODELS = Object.freeze(['fixed', 'retainer', 'per_hire', 'hourly']);

const PROJECT_STATUSES = Object.freeze([
  'planning',
  'in_progress',
  'in_review',
  'completed',
  'closed',
  'on_hold',
  'cancelled',
]);

const PROJECT_HEALTH = Object.freeze(['on_track', 'at_risk', 'delayed']);

const MILESTONE_STATUSES = Object.freeze([
  'pending',
  'in_progress',
  'submitted',
  'approved',
  'changes_requested',
]);

const TASK_TYPES = Object.freeze([
  'development',
  'design',
  'content',
  'seo',
  'ads',
  'catalogue',
  'order_ops',
  'recruitment',
  'other',
]);

const TASK_STATUSES = Object.freeze(['todo', 'in_progress', 'review', 'done', 'blocked']);

const PRIORITIES = Object.freeze(['low', 'medium', 'high']);

const TICKET_PRIORITIES = Object.freeze(['low', 'medium', 'high', 'urgent']);

const TICKET_STATUSES = Object.freeze([
  'open',
  'in_progress',
  'waiting_client',
  'resolved',
  'closed',
]);

const EMPLOYMENT_TYPES = Object.freeze(['permanent', 'contract', 'volume']);

const JOB_STATUSES = Object.freeze(['draft', 'open', 'on_hold', 'filled', 'closed']);

const APPLICATION_STAGES = Object.freeze([
  'sourced',
  'screened',
  'shortlisted',
  'interview',
  'offered',
  'hired',
  'rejected',
  'withdrawn',
]);

const INTERVIEW_MODES = Object.freeze(['in_person', 'phone', 'video']);

const INTERVIEW_STATUSES = Object.freeze([
  'scheduled',
  'completed',
  'rescheduled',
  'cancelled',
  'no_show',
]);

const INTERVIEW_RECOMMENDATIONS = Object.freeze(['proceed', 'hold', 'reject']);

const SPECIALIST_TYPES = Object.freeze(['partner', 'salaried', 'freelancer', 'agency']);

const EVALUATION_METHODS = Object.freeze(['portfolio', 'trial', 'practical']);

const EVALUATION_RESULTS = Object.freeze(['pass', 'fail', 'pending']);

const VERIFICATION_STATUSES = Object.freeze([
  'unverified',
  'in_evaluation',
  'verified',
  'suspended',
]);

const AVAILABILITY_STATUSES = Object.freeze(['available', 'partially', 'unavailable']);

const INVOICE_STATUSES = Object.freeze([
  'draft',
  'sent',
  'partially_paid',
  'paid',
  'overdue',
  'cancelled',
]);

const LCH_DISCLAIMERS = Object.freeze({
  MARKETING_NO_GUARANTEE:
    'Digital marketing and advertising results are not guaranteed; performance depends on the offer, market, budget, audience, and execution. Advertising budgets and platform charges are separate unless specified.',
  HR_COMPLIANCE:
    'Payroll, statutory compliance, or specialist HR advisory work is undertaken only with appropriately qualified resources and a clearly agreed written scope.',
  GENERAL_PRELAUNCH:
    'Service scope, timelines, commercials, and deliverables are defined separately for each client engagement. Specialist work is assigned only after capability and availability are verified.',
});

const DEFAULT_ECOMMERCE_EXCLUSIONS = Object.freeze([
  'Marketplace/platform subscription fees and transaction charges',
  'Physical logistics, warehousing, shipping, and inventory management',
  'Returns handling and payment-gateway settlement arrangements (unless explicitly included in a written agreement)',
]);

module.exports = {
  VERTICALS,
  SEGMENTS,
  BUDGET_RANGES,
  INQUIRY_SOURCES,
  INQUIRY_STATUSES,
  PROPOSAL_STATUSES,
  COMMERCIAL_MODELS,
  PROJECT_STATUSES,
  PROJECT_HEALTH,
  MILESTONE_STATUSES,
  TASK_TYPES,
  TASK_STATUSES,
  PRIORITIES,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  EMPLOYMENT_TYPES,
  JOB_STATUSES,
  APPLICATION_STAGES,
  INTERVIEW_MODES,
  INTERVIEW_STATUSES,
  INTERVIEW_RECOMMENDATIONS,
  SPECIALIST_TYPES,
  EVALUATION_METHODS,
  EVALUATION_RESULTS,
  VERIFICATION_STATUSES,
  AVAILABILITY_STATUSES,
  INVOICE_STATUSES,
  LCH_DISCLAIMERS,
  DEFAULT_ECOMMERCE_EXCLUSIONS,
};
