/* End-to-end verification against the running local API. Read-only calls. */
const BASE = process.env.API_BASE || 'http://127.0.0.1:3001/api';
const EMAIL = process.env.API_EMAIL;
const PASSWORD = process.env.API_PASSWORD;
if (!EMAIL || !PASSWORD) {
  console.error('Set API_EMAIL and API_PASSWORD (the TMS account to verify with). Nothing called.');
  process.exit(1);
}

const range = { from: '2026-09-01', to: '2026-12-02' };
const qs = new URLSearchParams(range).toString();

async function call(path, token, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await res.text();
  let body;
  try { body = JSON.parse(text); } catch { body = text.slice(0, 300); }
  return { status: res.status, body };
}

(async () => {
  const login = await call('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  console.log('login:', login.status, login.status === 200 ? 'token ok' : JSON.stringify(login.body).slice(0, 300));
  const token = login.body?.access_token || login.body?.accessToken || login.body?.token;
  if (!token) return;

  const checks = [
    ['/analytics/financial?' + qs, b => ({
      revenue: b?.kpis?.revenue, totalCost: b?.kpis?.totalCost,
      grossContribution: b?.kpis?.grossContribution, operatingProfit: b?.kpis?.operatingProfit,
      ar: b?.kpis?.accountsReceivable, ap: b?.kpis?.accountsPayable,
      customers: b?.profitability?.customers?.length,
      countries: b?.profitability?.countries?.length,
      unavailable: b?.unavailable?.map(u => u.key),
      dsoSample: b?.profitability?.customers?.[0]?.dso,
      riskSample: b?.profitability?.customers?.[0]?.creditRisk,
    })],
    ['/finance/fleet-costs?' + qs, b => ({
      trucks: b?.trucks?.length,
      trailers: b?.trailers?.length,
      drivers: b?.drivers?.length,
      fleetCostPerKm: b?.fleet?.costPerKm,
      trailerCostPerKm: b?.trailers?.[0]?.costPerKm,
      trailerMissing: b?.trailers?.[0]?.missingFields,
      truckFixed: b?.trucks?.[0]?.fixed?.totalMonthly,
      truckVariable: b?.trucks?.[0]?.variable?.totalPerKm,
      truckOwnership: b?.trucks?.[0]?.fixed?.ownership,
    })],
    ['/finance/estimated-vs-actual?' + qs, b => ({ rows: b?.rows?.length, summary: b?.summary })],
    ['/finance/reconciliation?' + qs, b => ({ issues: b?.issues?.length, summary: b?.summary })],
    ['/finance/forecast?' + qs, b => ({ buckets: b?.buckets?.length, cumulative: b?.buckets?.map(x => x.cumulative) })],
    ['/finance/reports', b => ({ reports: b?.reports?.length })],
  ];

  for (const [path, pick] of checks) {
    const r = await call(path, token);
    if (r.status !== 200) {
      console.log(`\n${path}\n  STATUS ${r.status}: ${JSON.stringify(r.body).slice(0, 400)}`);
      continue;
    }
    console.log(`\n${path}\n  ${JSON.stringify(pick(r.body))}`);
  }
})().catch(err => { console.error('ERROR', err.message); process.exit(1); });
