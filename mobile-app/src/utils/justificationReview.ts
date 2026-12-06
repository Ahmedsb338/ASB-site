export type JustificationStatus = 'pending' | 'escalated' | 'approved' | 'rejected';
export type JustificationKind = 'late_arrival' | 'early_departure' | 'missed_check_in' | 'missed_check_out';
export type JustificationDecision = 'approved' | 'rejected';

/** Status labels already exist on the Attendance screen; keep both views aligned. */
export const JUSTIFICATION_STATUS_KEY: Record<JustificationStatus, 'attJustPending' | 'attJustEscalated' | 'attJustApproved' | 'attJustRejected'> = {
  pending: 'attJustPending',
  escalated: 'attJustEscalated',
  approved: 'attJustApproved',
  rejected: 'attJustRejected',
};

export const JUSTIFICATION_KIND_KEY: Record<JustificationKind, 'attJustLate' | 'attJustEarly' | 'attJustMissedIn' | 'attJustMissedOut'> = {
  late_arrival: 'attJustLate',
  early_departure: 'attJustEarly',
  missed_check_in: 'attJustMissedIn',
  missed_check_out: 'attJustMissedOut',
};

export function isJustificationDecision(value: string): value is JustificationDecision {
  return value === 'approved' || value === 'rejected';
}

/** Rejection requires a nonempty comment; approval may omit it. */
export function reviewSubmissionError(decision: JustificationDecision, comment: string): 'decision' | 'comment' | null {
  if (!isJustificationDecision(decision)) return 'decision';
  if (decision === 'rejected' && comment.trim().length === 0) return 'comment';
  return null;
}

/** Escalation requires a nonempty explanation. */
export function escalationSubmissionError(explanation: string): 'explanation' | null {
  return explanation.trim().length === 0 ? 'explanation' : null;
}
