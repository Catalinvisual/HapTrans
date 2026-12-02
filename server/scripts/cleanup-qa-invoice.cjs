/* Removes one QA supplier invoice created by the automated check (by id). */
require('dotenv').config();
const { Client } = require('pg');

(async () => {
  const id = process.argv[2];
  if (!id) { console.error('usage: node cleanup-qa-invoice.cjs <invoiceId>'); process.exit(1); }
  const url = process.env.DATABASE_URL;
  const client = new Client({ connectionString: url, ssl: /rlwy\.net|railway/.test(url) ? { rejectUnauthorized: false } : undefined });
  await client.connect();
  const found = await client.query(
    `SELECT id, "supplierName", "invoiceNumber" FROM supplier_invoices WHERE id = $1`,
    [id],
  );
  if (!found.rows.length) { console.log('not found, nothing to do'); await client.end(); return; }
  const row = found.rows[0];
  if (!/^QA verificare/i.test(row.supplierName) && !/^QA-/i.test(row.invoiceNumber)) {
    console.error('refusing to delete: not a QA record');
    await client.end();
    process.exit(2);
  }
  await client.query('BEGIN');
  const p = await client.query(`DELETE FROM supplier_invoice_payments WHERE "invoiceId" = $1`, [id]);
  const i = await client.query(`DELETE FROM supplier_invoices WHERE id = $1`, [id]);
  await client.query('COMMIT');
  console.log('deleted payments:', p.rowCount, 'invoices:', i.rowCount);
  await client.end();
})().catch(err => { console.error('ERROR', err.message); process.exit(1); });
