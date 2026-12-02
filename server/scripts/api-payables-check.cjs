/* End-to-end AP verification: create, duplicate protection, payment, aging, dashboard. */
const BASE = process.env.API_BASE || 'http://127.0.0.1:3001/api';
const EMAIL = process.env.API_EMAIL;
const PASSWORD = process.env.API_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error('Set API_EMAIL and API_PASSWORD (the TMS account to verify with). Nothing called.');
  process.exit(1);
}

const json = async (res) => { const text = await res.text(); try { return JSON.parse(text); } catch { return text; } };

async function call(path, token, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(init.headers || {}) },
  });
  return { status: res.status, body: await json(res) };
}

const iso = (offsetDays) => {
  const d = new Date();
  d.setDate(d.getDate() + offsetDays);
  return d.toISOString().slice(0, 10);
};

(async () => {
  const login = await call('/auth/login', null, { method: 'POST', body: JSON.stringify({ email: EMAIL, password: PASSWORD }) });
  const token = login.body?.access_token;
  if (!token) { console.log('login failed', login.status); return; }

  const number = 'QA-' + Date.now();
  const created = await call('/finance/payables', token, {
    method: 'POST',
    body: JSON.stringify({
      supplierName: 'QA verificare HapCargo',
      invoiceNumber: number,
      invoiceDate: iso(-40),
      dueDate: iso(-10),
      totalAmount: 1210,
      vatAmount: 210,
      notes: 'Test automat - se elimină după verificare',
    }),
  });
  console.log('create:', created.status, created.body?.id ? 'id ok' : JSON.stringify(created.body).slice(0, 300));
  if (created.status !== 201 && created.status !== 200) return;
  const id = created.body.id;

  const dup = await call('/finance/payables', token, {
    method: 'POST',
    body: JSON.stringify({ supplierName: 'qa verificare hapcargo', invoiceNumber: number, invoiceDate: iso(-40), totalAmount: 1210, vatAmount: 210 }),
  });
  console.log('duplicate rejected:', dup.status, dup.status === 409 ? 'OK' : JSON.stringify(dup.body).slice(0, 200));

  const badPay = await call(`/finance/payables/${id}/payments`, token, { method: 'POST', body: JSON.stringify({ amount: 5000 }) });
  console.log('overpayment rejected:', badPay.status, badPay.status === 400 ? 'OK' : JSON.stringify(badPay.body).slice(0, 200));

  const pay = await call(`/finance/payables/${id}/payments`, token, { method: 'POST', body: JSON.stringify({ amount: 500, method: 'bank' }) });
  console.log('payment:', pay.status, JSON.stringify(pay.body).slice(0, 200));

  const list = await call('/finance/payables', token);
  const mine = (list.body?.invoices || []).find(i => i.id === id);
  console.log('list:', list.status, mine ? {
    total: mine.totalAmount, paid: mine.paidAmount, outstanding: mine.outstanding,
    daysLate: mine.daysLate, bucket: mine.bucket, status: mine.status,
  } : 'NOT FOUND');
  console.log('summary:', JSON.stringify(list.body?.summary));

  const fin = await call('/analytics/financial?from=' + iso(-120) + '&to=' + iso(0), token);
  console.log('dashboard AP:', {
    ap: fin.body?.kpis?.accountsPayable,
    overduePayables: fin.body?.kpis?.overduePayables,
    supplierPayables: fin.body?.kpis?.supplierPayables,
    unavailable: fin.body?.unavailable?.map(u => u.key),
  });

  const filtered = await call('/finance/payables?supplier=qa%20verificare', token);
  console.log('supplier filter:', filtered.body?.invoices?.length, 'invoices');
  console.log('CLEANUP_ID', id);
})().catch(err => { console.error('ERROR', err.message); process.exit(1); });
