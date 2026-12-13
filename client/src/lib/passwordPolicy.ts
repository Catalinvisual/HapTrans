/**
 * Same rules as the server (server/src/auth/password-policy.ts). The client
 * shows them live; the server still decides, so a changed form can never store
 * a weak password.
 */
export const PASSWORD_MIN_LENGTH = 9;
export const PASSWORD_SYMBOL_HINT = '. , ? ! # $ % ^ & *';

export type PasswordProblemCode = 'min_length' | 'uppercase' | 'digit' | 'symbol';

export function passwordProblems(value: string): PasswordProblemCode[] {
  const password = String(value ?? '');
  const problems: PasswordProblemCode[] = [];
  if (password.length < PASSWORD_MIN_LENGTH) problems.push('min_length');
  if (!/[A-Z]/.test(password)) problems.push('uppercase');
  if (!/[0-9]/.test(password)) problems.push('digit');
  if (!/[.,?!#$%^&*]/.test(password)) problems.push('symbol');
  return problems;
}

export function isStrongPassword(value: string): boolean {
  return passwordProblems(value).length === 0;
}

const LOWERCASE = 'abcdefghijkmnpqrstuvwxyz';
const UPPERCASE = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
const DIGITS = '23456789';
const SYMBOLS = '.,?!#$%^&*';

function pick(source: string): string {
  return source.charAt(Math.floor(Math.random() * source.length));
}

/** A password that always satisfies the rules, for the admin reset dialog. */
export function generatePolicyPassword(length = 12): string {
  const size = Math.max(PASSWORD_MIN_LENGTH, length);
  const chars = [pick(UPPERCASE), pick(DIGITS), pick(SYMBOLS)];
  const pool = LOWERCASE + UPPERCASE + DIGITS + SYMBOLS;
  while (chars.length < size) chars.push(pick(pool));
  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
