/* Removes the QA rates (VAT ZZ, FX EUR/ZZZ, toll ZZ) created by validation. */
require('dotenv').config();
const { Client } = require('pg');

(async () => {
  const url = process.env.DATABASE_URL;
  const client = new Client({ connectionString: url, ssl: /rlwy\.net|railway/.test(url) ? { rejectUnauthorized: false } : undefined });
  await client.connect();

  const basis = await client.query(
    `SELECT DISTINCT "chargingBasis" FROM country_road_charging_rules ORDER BY 1`,
  );
  console.log('charging bases:', basis.rows.map(r => r.chargingBasis).join(', '));

  const vat = await client.query(`DELETE FROM vat_rules WHERE country = 'ZZ'`);
  const fx = await client.query(`DELETE FROM fx_rates WHERE base = 'EUR' AND quote = 'ZZZ'`);
  const toll = await client.query(`DELETE FROM country_road_charging_rules WHERE "countryCode" = 'ZZ'`);
  const audit = await client.query(
    `DELETE FROM finance_audit_log WHERE "afterData"->>'source' = 'QA test'
        OR "afterData"->>'systemName' = 'QA test'`,
  );
  console.log(`deleted vat=${vat.rowCount} fx=${fx.rowCount} toll=${toll.rowCount} audit=${audit.rowCount}`);

  const left = await client.query(
    `SELECT (SELECT COUNT(*) FROM vat_rules WHERE country = 'ZZ') AS vat,
            (SELECT COUNT(*) FROM fx_rates WHERE quote = 'ZZZ') AS fx,
            (SELECT COUNT(*) FROM country_road_charging_rules WHERE "countryCode" = 'ZZ') AS toll`,
  );
  console.log('remaining QA rows:', left.rows[0]);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
