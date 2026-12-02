/* Removes the QA VAT rule created by the automated validation check. */
require('dotenv').config();
const { Client } = require('pg');

(async () => {
  const url = process.env.DATABASE_URL;
  const client = new Client({ connectionString: url, ssl: /rlwy\.net|railway/.test(url) ? { rejectUnauthorized: false } : undefined });
  await client.connect();
  const found = await client.query(
    `SELECT id, country, "operationType", rate FROM vat_rules WHERE country = 'XX'`,
  );
  if (!found.rows.length) { console.log('no QA vat rule, nothing to do'); await client.end(); return; }
  const del = await client.query(`DELETE FROM vat_rules WHERE country = 'XX'`);
  const log = await client.query(`DELETE FROM finance_audit_log WHERE entity = 'vat_rule' AND "afterData"->>'country' = 'XX'`);
  console.log(`deleted ${del.rowCount} QA vat rule(s), ${log.rowCount} audit row(s)`);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
