const { ROLES } = require('../constants/roles');
const ApiError = require('../utils/ApiError');

/**
 * Verifies IDOR/BOLA ownership for client-scoped resources.
 */
function assertClientAccess(user, resourceClientId) {
  if (user.role === ROLES.CLIENT) {
    if (!user.clientId || String(user.clientId) !== String(resourceClientId)) {
      throw new ApiError(403, 'Access denied to another organisation resource', 'FORBIDDEN');
    }
  }
}

/**
 * Verifies project access for client and specialist roles.
 */
function assertProjectAccess(user, project) {
  if (user.role === ROLES.CLIENT) {
    assertClientAccess(user, project.clientId?._id || project.clientId);
    return;
  }
  if (user.role === ROLES.SPECIALIST) {
    const isAssigned = (project.team || []).some(
      (member) => String(member.userId?._id || member.userId) === String(user._id)
    );
    if (!isAssigned) {
      throw new ApiError(403, 'You are not assigned to this project', 'FORBIDDEN');
    }
  }
}

/**
 * Shapes a Project document based on caller role so internal updates are hidden from clients.
 */
function shapeProjectForUser(projectDoc, user) {
  const obj = typeof projectDoc.toObject === 'function' ? projectDoc.toObject() : { ...projectDoc };
  if (user.role === ROLES.CLIENT) {
    obj.updates = (obj.updates || []).filter((u) => u.visibleToClient === true);
  }
  return obj;
}

/**
 * Shapes a Ticket document so internal staff replies are hidden from clients.
 */
function shapeTicketForUser(ticketDoc, user) {
  const obj = typeof ticketDoc.toObject === 'function' ? ticketDoc.toObject() : { ...ticketDoc };
  if (user.role === ROLES.CLIENT) {
    obj.replies = (obj.replies || []).filter((r) => !r.internal);
  }
  return obj;
}

/**
 * Shapes a recruitment Application document so internal screening notes are hidden from clients.
 */
function shapeApplicationForUser(appDoc, user) {
  const obj = typeof appDoc.toObject === 'function' ? appDoc.toObject() : { ...appDoc };
  if (user.role === ROLES.CLIENT) {
    delete obj.screeningNotes;
    delete obj.matchScore;
    delete obj.stageHistory;
  }
  return obj;
}

module.exports = {
  assertClientAccess,
  assertProjectAccess,
  shapeProjectForUser,
  shapeTicketForUser,
  shapeApplicationForUser,
};
