/* Read-only connectivity/state check. Never writes to the database. */
require('dotenv').config();
const { Client } = require('pg');

(async () => {
  const url = process.env.DATABASE_URL;
  if (!url) { console.error('DATABASE_URL missing'); process.exit(1); }
  const needsSsl = /rlwy\.net|railway|sslmode=require/.test(url);
  const client = new Client({ connectionString: url, ssl: needsSsl ? { rejectUnauthorized: false } : undefined });
  const t0 = Date.now();
  await client.connect();
  console.log('connected in', Date.now() - t0, 'ms');
  const info = await client.query('select current_database() as db, current_user as usr');
  console.log('database:', info.rows[0].db, '| user:', info.rows[0].usr);

  const tables = await client.query(
    `select table_name from information_schema.tables where table_schema='public' order by 1`,
  );
  console.log('tables:', tables.rows.length);
  console.log(tables.rows.map(r => r.table_name).join(', '));

  for (const t of ['users', 'clients', 'trucks', 'trailers', 'drivers', 'orders', 'trips', 'invoices', 'expenses', 'payments', 'payrolls', 'maintenance']) {
    try {
      const c = await client.query(`select count(*)::int as n from "${t}"`);
      console.log(`${t}: ${c.rows[0].n}`);
    } catch (e) {
      console.log(`${t}: n/a`);
    }
  }

  const cols = await client.query(
    `select column_name from information_schema.columns
     where table_schema='public' and table_name='trucks'
       and column_name in ('purchasePrice','leasingMonthly','tireCostPerKm','adBlueConsumptionL100')`,
  );
  console.log('truck cost columns present:', cols.rows.map(r => r.column_name).join(',') || 'none');

  const tripCols = await client.query(
    `select column_name from information_schema.columns
     where table_schema='public' and table_name='trips' and column_name in ('companyId','actualDeparture','distance')`,
  );
  console.log('trip columns present:', tripCols.rows.map(r => r.column_name).join(',') || 'none');

  await client.end();
})().catch(err => {
  console.error('ERROR:', err.message);
  process.exit(1);
});
