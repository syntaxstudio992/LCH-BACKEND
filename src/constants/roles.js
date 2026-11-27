const ROLES = Object.freeze({
  ADMIN: 'admin',
  DELIVERY_LEAD: 'delivery_lead',
  RECRUITER: 'recruiter',
  SPECIALIST: 'specialist',
  CLIENT: 'client',
  USER: 'user',
});

const ALL_ROLES = Object.freeze(Object.values(ROLES));

const INTERNAL_ROLES = Object.freeze([
  ROLES.ADMIN,
  ROLES.DELIVERY_LEAD,
  ROLES.RECRUITER,
]);

const STAFF_ROLES = Object.freeze([
  ROLES.ADMIN,
  ROLES.DELIVERY_LEAD,
  ROLES.RECRUITER,
  ROLES.SPECIALIST,
]);

const ACCOUNT_STATUSES = Object.freeze([
  'active',
  'inactive',
  'suspended',
  'pending_verification',
]);

module.exports = {
  ROLES,
  ALL_ROLES,
  INTERNAL_ROLES,
  STAFF_ROLES,
  ACCOUNT_STATUSES,
};
