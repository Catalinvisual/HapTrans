/* Read-only schema inspection. Never writes. */
require('dotenv').config();
const { Client } = require('pg');

const targets = {
  trips: ['id', 'distance', 'actualDeparture', 'actualArrival', 'plannedDeparture', 'truckId', 'driverId', 'trailerId', 'companyId', 'createdAt', 'created_at', 'status'],
  trip_costs: ['id', 'tripId', 'amount', 'category', 'type', 'description', 'createdAt'],
  invoices: ['id', 'invoiceNumber', 'clientId', 'total', 'subtotal', 'vat', 'paidAmount', 'status', 'dueDate', 'issueDate', 'currency', 'tripId', 'orderId'],
  payments: ['id', 'invoiceId', 'amount', 'date', 'method', 'reference'],
  clients: ['id', 'name', 'paymentTermsDays', 'creditLimit', 'currency', 'discount'],
  orders: ['id', 'orderNumber', 'clientId', 'tripId', 'price', 'status', 'origin_country', 'destination_country', 'createdAt'],
  cargo_items: ['id', 'orderId', 'weight', 'pallets', 'volume', 'ldm', 'quantity', 'packageType'],
  expenses: ['id', 'amount', 'category', 'date', 'truckId', 'tripId', 'orderId', 'supplierId', 'description', 'createdAt'],
  settlements: ['id', 'driverId', 'net_pay', 'status', 'period_start', 'period_end'],
  payrolls: ['id', 'driverId', 'gross', 'net', 'month', 'year'],
};

(async () => {
  const url = process.env.DATABASE_URL;
  const client = new Client({
    connectionString: url,
    ssl: /rlwy\.net|railway/.test(url) ? { rejectUnauthorized: false } : undefined,
  });
  await client.connect();

  for (const [table, wanted] of Object.entries(targets)) {
    const res = await client.query(
      `select column_name, data_type from information_schema.columns
       where table_schema='public' and table_name=$1 order by ordinal_position`,
      [table],
    );
    if (!res.rows.length) { console.log(`\n${table}: MISSING`); continue; }
    const names = res.rows.map(r => r.column_name);
    console.log(`\n${table} (${names.length} cols): ${names.join(', ')}`);
    const absent = wanted.filter(w => !names.includes(w));
    if (absent.length) console.log(`  !! absent: ${absent.join(', ')}`);
  }

  console.log('\n--- data facts (read-only) ---');
  const q = async (label, sql) => {
    try { const r = await client.query(sql); console.log(label, JSON.stringify(r.rows)); }
    catch (e) { console.log(label, 'ERR', e.message); }
  };
  await q('trips with distance:', `select count(*)::int total, count(distance)::int with_distance from trips`);
  await q('trips sample:', `select id, "tripNumber", distance, "truckId", "driverId" from trips limit 3`);
  await q('trip_costs:', `select count(*)::int n, coalesce(sum(amount),0)::float sum from trip_costs`);
  await q('invoices due:', `select count(*)::int n, count("dueDate")::int with_due, coalesce(sum(total),0)::float total, coalesce(sum("paidAmount"),0)::float paid from invoices`);
  await q('cargo_items dims:', `select count(*)::int n, count(weight)::int w, count(pallets)::int p, count(volume)::int v from cargo_items`);
  await q('orders linked:', `select count(*)::int n, count("tripId")::int on_trip, coalesce(sum(price),0)::float revenue from orders`);

  await client.end();
})().catch(err => { console.error('ERROR:', err.message); process.exit(1); });
