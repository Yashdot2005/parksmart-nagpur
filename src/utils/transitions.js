/**
 * Allowed state transitions. Mirrors the checks inside the admin RPCs in
 * supabase/functions.sql so the UI only offers valid actions.
 */
export const SUBMISSION_TRANSITIONS = Object.freeze({
  pending: ['under_review', 'needs_info', 'approved', 'rejected'],
  under_review: ['needs_info', 'approved', 'rejected'],
  needs_info: ['pending', 'approved', 'rejected'],
  approved: [],
  rejected: [],
});

export const COMPLAINT_TRANSITIONS = Object.freeze({
  open: ['in_review', 'resolved', 'dismissed'],
  in_review: ['resolved', 'dismissed'],
  resolved: [],
  dismissed: [],
});

export const CLAIM_TRANSITIONS = Object.freeze({
  pending: ['approved', 'rejected'],
  approved: ['revoked'],
  rejected: [],
  revoked: [],
});

function check(table, from, to) {
  return Boolean(table[from]) && table[from].includes(to);
}

export const canTransitionSubmission = (from, to) => check(SUBMISSION_TRANSITIONS, from, to);
export const canTransitionComplaint = (from, to) => check(COMPLAINT_TRANSITIONS, from, to);
export const canTransitionClaim = (from, to) => check(CLAIM_TRANSITIONS, from, to);

export const isSubmissionEditableByContributor = (status) => status === 'pending' || status === 'needs_info';
export const isSubmissionTerminal = (status) => status === 'approved' || status === 'rejected';
