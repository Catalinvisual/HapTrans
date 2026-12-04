import { assertSafeDatabaseTarget, isProductionHost, resolveDatabaseTarget, UnsafeDatabaseHostError } from './startup-guard';

describe('startup guard', () => {
  it('accepts a loopback test database', () => {
    const target = assertSafeDatabaseTarget({ DB_HOST: '127.0.0.1', DB_PORT: '55432', NODE_ENV: 'development' });
    expect(target).toEqual({ host: '127.0.0.1', source: 'DB_HOST' });
  });

  it('reads the host from DATABASE_URL, which wins over DB_HOST', () => {
    expect(resolveDatabaseTarget({ DATABASE_URL: 'postgresql://u:p@db.example.test:5432/app', DB_HOST: '127.0.0.1' }))
      .toEqual({ host: 'db.example.test', source: 'DATABASE_URL' });
  });

  it('refuses the Railway production URL in a non-production run', () => {
    const env = { DATABASE_URL: 'postgresql://postgres:secret@ballast.proxy.rlwy.net:21180/railway', NODE_ENV: 'test' };
    expect(() => assertSafeDatabaseTarget(env)).toThrow(UnsafeDatabaseHostError);
  });

  it('refuses the production host even when DB_HOST points at loopback but the URL is production', () => {
    const env = {
      DATABASE_URL: 'postgresql://u:p@haptrans-production.up.railway.app:5432/railway',
      DB_HOST: '127.0.0.1',
      NODE_ENV: 'development',
    };
    expect(() => assertSafeDatabaseTarget(env)).toThrow(/looks like production/);
  });

  it('refuses any remote host without an explicit opt-in', () => {
    const env = { DB_HOST: '10.0.0.5', NODE_ENV: 'test' };
    expect(() => assertSafeDatabaseTarget(env)).toThrow(UnsafeDatabaseHostError);
    expect(assertSafeDatabaseTarget({ ...env, ALLOW_REMOTE_DATABASE: 'true' })).toEqual({ host: '10.0.0.5', source: 'DB_HOST' });
  });

  it('leaves a production process alone and recognises HapCargo hosts', () => {
    expect(assertSafeDatabaseTarget({ DATABASE_URL: 'postgresql://u:p@db.hapcargo.ro:5432/app', NODE_ENV: 'production' }))
      .toEqual({ host: 'db.hapcargo.ro', source: 'DATABASE_URL' });
    expect(isProductionHost('ballast.proxy.rlwy.net')).toBe(true);
    expect(isProductionHost('localhost')).toBe(false);
  });

  it('does not invent a host when nothing is configured', () => {
    expect(assertSafeDatabaseTarget({ NODE_ENV: 'test' })).toEqual({ host: '', source: 'none' });
  });
});
