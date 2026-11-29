import { ConflictError } from '../../lib/errors.js';

export const PAYMENT_STATES = ['created', 'pending', 'paid', 'failed', 'refunded'];

export const ALLOWED_TRANSITIONS = {
  created: ['pending', 'failed'],
  pending: ['paid', 'failed'],
  paid: ['refunded'],
  failed: [],
  refunded: [],
};

export function canTransition(fromState, toState) {
  const allowed = ALLOWED_TRANSITIONS[fromState];
  if (!allowed) return false;
  return allowed.includes(toState);
}

export function assertTransition(fromState, toState) {
  if (!canTransition(fromState, toState)) {
    throw new ConflictError(
      `Illegal payment state transition from '${fromState}' to '${toState}'`,
    );
  }
}
