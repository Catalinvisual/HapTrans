/* Removes the QA offer version and restores the quote status it changed. */
require('dotenv').config();
const { Client } = require('pg');

const QID = process.argv[2];

(async () => {
  if (!QID) throw new Error('quote id required');
  const url = process.env.DATABASE_URL;
  const client = new Client({ connectionString: url, ssl: /rlwy\.net|railway/.test(url) ? { rejectUnauthorized: false } : undefined });
  await client.connect();

  const quote = await client.query(`SELECT id, status FROM quote_requests WHERE id = $1`, [QID]);
  const replies = await client.query(`SELECT COUNT(*)::int AS n FROM quote_replies WHERE quote_request_id = $1`, [QID]);
  const versions = await client.query(`SELECT COUNT(*)::int AS n FROM quote_versions WHERE "quoteRequestId" = $1`, [QID]);
  console.log('before:', quote.rows[0], 'replies:', replies.rows[0].n, 'versions:', versions.rows[0].n);

  const del = await client.query(`DELETE FROM quote_versions WHERE "quoteRequestId" = $1 AND version = 1`, [QID]);
  const restored = replies.rows[0].n > 0 ? 'quoted' : 'new';
  await client.query(`UPDATE quote_requests SET status = $2 WHERE id = $1`, [QID, restored]);

  const after = await client.query(
    `SELECT q.status, (SELECT COUNT(*)::int FROM quote_versions v WHERE v."quoteRequestId" = q.id) AS versions
     FROM quote_requests q WHERE q.id = $1`,
    [QID],
  );
  console.log(`deleted versions=${del.rowCount}, restored status=${restored}`, after.rows[0]);
  await client.end();
})().catch((e) => { console.error(e.message); process.exit(1); });
