/**
 * Password rules for every account that signs in to the TMS.
 *
 * One policy, used by account creation, profile edits, self-service change and
 * administrator resets, so no path can store a password the others refuse.
 */
export const PASSWORD_MIN_LENGTH = 9;
/** The characters the TMS accepts as "special". */
export const PASSWORD_SYMBOLS = '.,?!#$%^&*';
/** A password is valid for 90 days from the last change. */
export const PASSWORD_TTL_DAYS = 90;
/** The renewal popup starts asking 7 days before the deadline. */
export const PASSWORD_WARNING_DAYS = 7;

/**
 * Admin: the recovery account, so it must never lock the office out.
 * Driver: the mobile app has no renewal screen, so a driver password does not
 * expire. Both keep the rules on length and characters.
 */
export const PASSWORD_EXPIRY_EXEMPT_ROLES = ['admin', 'driver'];
/** Only the administrator password is exempt from the character rules. */
export const PASSWORD_POLICY_EXEMPT_ROLES = ['admin'];

export type PasswordProblemCode = 'min_length' | 'uppercase' | 'digit' | 'symbol';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Rules a password still breaks. Empty means it is accepted. */
export function passwordProblems(password: string): PasswordProblemCode[] {
  const value = String(password ?? '');
  const problems: PasswordProblemCode[] = [];
  if (value.length < PASSWORD_MIN_LENGTH) problems.push('min_length');
  if (!/[A-Z]/.test(value)) problems.push('uppercase');
  if (!/[0-9]/.test(value)) problems.push('digit');
  if (!/[.,?!#$%^&*]/.test(value)) problems.push('symbol');
  return problems;
}

export function passwordPolicyApplies(role: string | null | undefined): boolean {
  return !PASSWORD_POLICY_EXEMPT_ROLES.includes(String(role || ''));
}

export interface PasswordState {
  /** Last day the current password works; null when it does not expire. */
  expiresAt: string | null;
  daysLeft: number | null;
  expired: boolean;
  /** An administrator set a temporary password: change it at the first sign-in. */
  mustChange: boolean;
  exempt: boolean;
}

/**
 * Expiry of the password on an account.
 *
 * A row without `passwordChangedAt` is not expired: it starts counting from
 * now, so shipping this rule never locks out the whole office at once.
 */
export function passwordState(user: any, now: Date = new Date()): PasswordState {
  const role = String(user?.role || '');
  const mustChange = Boolean(user?.mustChangePassword);
  if (PASSWORD_EXPIRY_EXEMPT_ROLES.includes(role)) {
    return { expiresAt: null, daysLeft: null, expired: false, mustChange: false, exempt: true };
  }
  const changedAt = user?.passwordChangedAt ? new Date(user.passwordChangedAt) : null;
  if (!changedAt || Number.isNaN(changedAt.getTime())) {
    return { expiresAt: null, daysLeft: null, expired: false, mustChange, exempt: false };
  }
  const expires = new Date(changedAt.getTime() + PASSWORD_TTL_DAYS * DAY_MS);
  const daysLeft = Math.ceil((expires.getTime() - now.getTime()) / DAY_MS);
  return {
    expiresAt: expires.toISOString(),
    daysLeft,
    expired: daysLeft <= 0,
    mustChange,
    exempt: false,
  };
}

/** True when the renewal popup should open for this account. */
export function needsRenewalPrompt(state: PasswordState): boolean {
  if (state.exempt) return false;
  if (state.mustChange) return true;
  return state.daysLeft !== null && state.daysLeft <= PASSWORD_WARNING_DAYS;
}

const LOWERCASE = 'abcdefghijkmnpqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '.,?!#$%^&*';

function pick(source: string): string {
  return source.charAt(Math.floor(Math.random() * source.length));
}

/**
 * A password that always satisfies the policy. An administrator reads it out or
 * copies it, so characters that are easy to confuse are left out.
 */
export function generatePolicyPassword(length = 12): string {
  const size = Math.max(PASSWORD_MIN_LENGTH, length);
  const required = [pick(UPPERCASE), pick(DIGITS), pick(SYMBOLS)];
  const pool = LOWERCASE + UPPERCASE + DIGITS + SYMBOLS;
  while (required.length < size) required.push(pick(pool));
  for (let i = required.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [required[i], required[j]] = [required[j], required[i]];
  }
  return required.join('');
}
