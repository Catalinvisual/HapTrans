// ---------------------------------------------------------------------------
// Startup guard: a local or test process must never talk to a production
// database by accident. `.env` files routinely carry a production DATABASE_URL,
// and a developer running `node dist/main.js` for a local check would otherwise
// migrate that database.
//
// Rules:
//  - production (`NODE_ENV=production`) is unaffected;
//  - everywhere else the resolved database host must be loopback, unless the
//    operator explicitly opts in with ALLOW_REMOTE_DATABASE=true;
//  - known production hosts are always refused outside production.
// ---------------------------------------------------------------------------

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]', '0.0.0.0']);

const PRODUCTION_HOST_PATTERNS: RegExp[] = [
  /\.rlwy\.net$/i,
  /\.railway\.app$/i,
  /(^|\.)hapcargo\.(ro|com)$/i,
  /(^|\.)hapcargo\.eu$/i,
];

export class UnsafeDatabaseHostError extends Error {
  constructor(public readonly host: string) {
    super(
      `Refusing to start: database host "${host}" looks like production. ` +
      'Use an isolated local database (DB_HOST=127.0.0.1) or set ' +
      'ALLOW_REMOTE_DATABASE=true deliberately.',
    );
    this.name = 'UnsafeDatabaseHostError';
  }
}

export interface DatabaseTarget {
  host: string;
  source: 'DATABASE_URL' | 'DB_HOST' | 'none';
}

/** Host the process will actually connect to, without exposing credentials. */
export function resolveDatabaseTarget(env: NodeJS.ProcessEnv = process.env): DatabaseTarget {
  const url = String(env.DATABASE_URL || '').trim();
  if (url) {
    try {
      const parsed = new URL(url);
      return { host: (parsed.hostname || '').toLowerCase(), source: 'DATABASE_URL' };
    } catch {
      // An unparsable URL is still a configured remote target: treat it as such.
      return { host: url.replace(/.*@/, '').replace(/[:/].*$/, '').toLowerCase(), source: 'DATABASE_URL' };
    }
  }
  const host = String(env.DB_HOST || '').trim().toLowerCase();
  return host ? { host, source: 'DB_HOST' } : { host: '', source: 'none' };
}

export function isProductionHost(host: string): boolean {
  return PRODUCTION_HOST_PATTERNS.some((pattern) => pattern.test(host));
}

/**
 * Throws when a non-production process targets a database that is not local.
 * Returns the target that was accepted so startup can log it without secrets.
 */
export function assertSafeDatabaseTarget(env: NodeJS.ProcessEnv = process.env): DatabaseTarget {
  const target = resolveDatabaseTarget(env);
  const isProduction = String(env.NODE_ENV || '').toLowerCase() === 'production';
  if (isProduction || !target.host) return target;

  if (isProductionHost(target.host)) throw new UnsafeDatabaseHostError(target.host);

  const allowRemote = String(env.ALLOW_REMOTE_DATABASE || '').toLowerCase() === 'true';
  if (!allowRemote && !LOOPBACK_HOSTS.has(target.host)) {
    throw new UnsafeDatabaseHostError(target.host);
  }
  return target;
}
