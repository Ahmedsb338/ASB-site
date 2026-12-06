import {
  escalationSubmissionError,
  isJustificationDecision,
  JUSTIFICATION_KIND_KEY,
  JUSTIFICATION_STATUS_KEY,
  reviewSubmissionError,
} from '../src/utils/justificationReview';
import { ar } from '../src/localization/ar';
import { en } from '../src/localization/en';

describe('justification review rules', () => {
  it('accepts only approved/rejected decisions', () => {
    expect(isJustificationDecision('approved')).toBe(true);
    expect(isJustificationDecision('rejected')).toBe(true);
    expect(isJustificationDecision('escalated')).toBe(false);
    expect(reviewSubmissionError('escalated' as never, 'x')).toBe('decision');
  });

  it('requires a nonempty rejection comment but not an approval comment', () => {
    expect(reviewSubmissionError('rejected', '')).toBe('comment');
    expect(reviewSubmissionError('rejected', '   ')).toBe('comment');
    expect(reviewSubmissionError('rejected', 'Repeated lateness')).toBeNull();
    expect(reviewSubmissionError('approved', '')).toBeNull();
  });

  it('requires a nonempty escalation explanation', () => {
    expect(escalationSubmissionError('')).toBe('explanation');
    expect(escalationSubmissionError('  \n ')).toBe('explanation');
    expect(escalationSubmissionError('Needs Area Manager review')).toBeNull();
  });

  it('maps every status and kind to a localized label in both languages', () => {
    for (const [status, key] of Object.entries(JUSTIFICATION_STATUS_KEY)) {
      expect(typeof (en as Record<string, string>)[key]).toBe('string');
      expect(typeof (ar as Record<string, string>)[key]).toBe('string');
      expect(status).toBeTruthy();
    }
    for (const [kind, key] of Object.entries(JUSTIFICATION_KIND_KEY)) {
      expect(typeof (en as Record<string, string>)[key]).toBe('string');
      expect(typeof (ar as Record<string, string>)[key]).toBe('string');
      expect(kind).toBeTruthy();
    }
  });

  it('provides localized review, rejection and escalation labels', () => {
    for (const key of ['justTitle', 'justApprove', 'justReject', 'justEscalate', 'justRejectComment', 'justEscalationExplanation', 'justCommentRequired', 'justExplanationRequired', 'navJustifications'] as const) {
      expect(typeof (en as Record<string, string>)[key]).toBe('string');
      expect(typeof (ar as Record<string, string>)[key]).toBe('string');
      expect((en as Record<string, string>)[key]).not.toBe((ar as Record<string, string>)[key]);
    }
  });
});
