/**
 * Routes whose rows take part in co-editing. The names here are the ones the
 * TMS uses in the UI (`Order`, `Truck`, ...), so a form, the presence claims and
 * the version check all talk about the same record.
 */
const ROUTE_TYPES: Array<[RegExp, string]> = [
  [/^\/api\/trips\/stops\//, 'TripStop'],
  [/^\/api\/trips\/tasks\//, 'TripTask'],
  [/^\/api\/trips\//, 'Trip'],
  [/^\/api\/orders\//, 'Order'],
  [/^\/api\/trucks\//, 'Truck'],
  [/^\/api\/trailers\//, 'Trailer'],
  [/^\/api\/drivers\//, 'Driver'],
  [/^\/api\/clients\//, 'Client'],
  [/^\/api\/invoices\//, 'Invoice'],
  [/^\/api\/expenses\//, 'Expense'],
  [/^\/api\/maintenance\//, 'Maintenance'],
  [/^\/api\/users\//, 'User'],
  [/^\/api\/leads\//, 'Lead'],
  [/^\/api\/quotes\//, 'Quote'],
  [/^\/api\/payrolls\//, 'Payroll'],
  [/^\/api\/settlements\//, 'Settlement'],
  [/^\/api\/agenda\/events\//, 'AgendaEvent'],
  [/^\/api\/documents\//, 'Document'],
  [/^\/api\/payments\//, 'Payment'],
];

/** Planning plans carry their own version already; the portal is not the TMS. */
const IGNORED_PREFIXES = ['/api/planning/', '/api/portal/', '/api/collab/'];

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export interface RecordTarget {
  entityType: string;
  entityId: string;
}

/**
 * Maps a request path to the record it changes. Returns null for lists,
 * imports, reports and everything else that has no single row behind it.
 */
export function resolveRecordTarget(rawPath: string): RecordTarget | null {
  const path = String(rawPath || '').split('?')[0];
  if (!path) return null;
  if (IGNORED_PREFIXES.some((prefix) => path.startsWith(prefix))) return null;
  const match = ROUTE_TYPES.find(([pattern]) => pattern.test(path));
  if (!match) return null;
  const id = path.match(UUID)?.[0];
  if (!id) return null;
  return { entityType: match[1], entityId: id.toLowerCase() };
}
