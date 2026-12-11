// ---------------------------------------------------------------------------
// Quote versions: numbering, snapshot and printable offer.
//
// Pure functions only, so the snapshot schema and the PDF can be tested without
// a database. A version is frozen the moment it is created: the snapshot keeps
// the calculated prices, the pricing rules and their version, the VAT treatment
// and the internal cost basis that were true when the offer was issued. Later
// rule changes never rewrite it, and the document is rendered from the snapshot
// instead of recalculating anything.
//
// The commercial offer document is always issued in English, whatever language
// the customer or the dispatcher used in the interface. The snapshot still
// records the client language for the record.
// ---------------------------------------------------------------------------

export const QUOTE_LANGUAGES = ['ro', 'en', 'nl', 'de', 'fr', 'es', 'pl'] as const;
export type QuoteLanguage = (typeof QUOTE_LANGUAGES)[number];

/** Client language with an English fallback for anything unsupported. */
export function resolveQuoteLanguage(input?: string | null): QuoteLanguage {
  const base = String(input ?? '').trim().toLowerCase().split(/[-_]/)[0];
  return (QUOTE_LANGUAGES as readonly string[]).includes(base) ? (base as QuoteLanguage) : 'en';
}

/** `HC-Q-2026-0001`. The sequence is per calendar year. */
export function formatQuoteNumber(year: number, sequence: number): string {
  const y = Math.trunc(Number(year));
  const n = Math.max(0, Math.trunc(Number(sequence)));
  if (!Number.isFinite(y) || y < 2000) throw new Error('quote number year is invalid');
  return `HC-Q-${y}-${String(n).padStart(4, '0')}`;
}

export function quoteNumberYear(date: Date = new Date()): number {
  return date.getUTCFullYear();
}

/** Part of a file name: diacritics removed, unsafe characters as spaces. */
function fileNamePart(value: string | null | undefined, maxLength: number): string {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-zA-Z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLength)
    .trim();
}

/** Issue date of an offer as `YYYY-MM-DD`; anything unreadable is omitted. */
function issueDay(value?: string | Date | null): string {
  if (!value) return '';
  const text = typeof value === 'string' ? value : value.toISOString();
  const direct = /^(\d{4}-\d{2}-\d{2})/.exec(text);
  if (direct) return direct[1];
  const date = new Date(text);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString().slice(0, 10);
}

/**
 * Readable file name of a printable offer, used for the browser download and
 * for the HC-PDF shared folder:
 * `Oferta - HC-Q-2026-0001 - 2026-12-04 - Client SRL.pdf`.
 * The unique offer number keeps every file apart, the issue date and the
 * client name make it recognisable without opening it.
 */
export function quotePdfFileName(input: {
  quoteNumber: string;
  issuedAt?: string | Date | null;
  clientName?: string | null;
  /** Revision of the offer: only printed from v2 on, so revisions never collide. */
  version?: number | null;
}): string {
  const number = String(input?.quoteNumber ?? '').replace(/[^A-Za-z0-9-]/g, '').slice(0, 48);
  const revision = Math.trunc(Number(input?.version) || 0);
  const reference = revision > 1 ? `${number} v${revision}`.trim() : number;
  const parts = ['Oferta', reference, issueDay(input?.issuedAt), fileNamePart(input?.clientName, 60)];
  return `${parts.filter(Boolean).join(' - ')}.pdf`;
}

export interface SnapshotVat {
  net: number | null;
  vat: number | null;
  gross: number | null;
  vatRate: number | null;
  /** `standard` | `reverse_charge` | `unconfigured` */
  vatTreatment: string;
  /** Why this treatment applies (or why VAT could not be determined). */
  vatReason: string;
  vatCountry?: string | null;
  vatDate?: string | null;
}

export interface SnapshotLine {
  key: string;
  amount: number;
}

/** One end of the transport, as it was known when the offer was issued. */
export interface SnapshotStop {
  name: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  date: string | null;
  time: string | null;
}

export interface QuoteVersionSnapshotInput {
  quote: any;
  version: number;
  quoteNumber: string;
  language?: string | null;
  currency?: string | null;
  issuedAt?: string | Date;
  validUntil?: string | null;
  validityDays?: number | null;
  paymentTermsDays?: number | null;
  services?: SnapshotLine[] | null;
  /** Additive document facts; old callers simply omit them. */
  clientAddress?: string | null;
  clientVatNumber?: string | null;
  loadingTime?: string | null;
  unloadingTime?: string | null;
  transportMode?: string | null;
  loadingMeters?: number | null;
  pickup?: Partial<SnapshotStop> | null;
  delivery?: Partial<SnapshotStop> | null;
  author?: { id?: string | null; name?: string | null } | null;
  /** Pricing rules actually used, with their version. */
  pricing?: {
    rulesVersion?: string | null;
    rulesSource?: string | null;
    settings?: Record<string, any> | null;
    breakdown?: Array<{ key: string; amount: number }> | null;
    recommendedPrice?: number | null;
    /** Explicit manual adjustment of a server-calculated price, journaled. */
    adjustment?: ManualAdjustment | null;
  } | null;
  price: SnapshotVat;
  /** Internal cost basis at issue time. Never returned by a public endpoint. */
  cost?: Record<string, any> | null;
  terms?: string | null;
  createdBy?: { id?: string | null; name?: string | null } | null;
}

export interface ManualAdjustment {
  /** Price produced by the server calculation. */
  baseValue: number;
  /** Price actually offered after the dispatcher's explicit change. */
  newValue: number;
  reason: string;
  user: string | null;
  at: string;
}

export interface QuoteVersionSnapshot {
  schemaVersion: 1;
  quoteNumber: string;
  version: number;
  language: QuoteLanguage;
  currency: string;
  issuedAt: string;
  /** Local issue time (HH:mm) recorded with the offer. */
  issuedTime?: string | null;
  author?: { id: string | null; name: string | null } | null;
  client: {
    companyName: string | null;
    contactPerson: string | null;
    email: string | null;
    phone: string | null;
    address?: string | null;
    vatNumber?: string | null;
  };
  route: {
    from: string | null;
    to: string | null;
    loadingDate: string | null;
    unloadingDate: string | null;
    distanceKm: number | null;
    transportMode?: string | null;
    loadingMeters?: number | null;
    pickup?: SnapshotStop | null;
    delivery?: SnapshotStop | null;
  };
  cargo: {
    type: string | null;
    weightKg: number | null;
    pallets: number | null;
    volumeM3: number | null;
    services: string[];
  };
  services: SnapshotLine[];
  price: SnapshotVat;
  terms: {
    validUntil: string | null;
    validityDays: number | null;
    paymentTermsDays: number | null;
    note: string | null;
  };
  pricing: {
    rulesVersion: string | null;
    rulesSource: string | null;
    settings: Record<string, any> | null;
    breakdown: Array<{ key: string; amount: number }> | null;
    recommendedPrice: number | null;
    /** Null unless the dispatcher changed a calculated price on purpose. */
    adjustment: ManualAdjustment | null;
  };
  /** Internal only: cost basis at issue time (fleet cost, completeness…). */
  internal: {
    cost: Record<string, any> | null;
    createdBy: string | null;
  };
}

/** Company identity printed on the document, read from Settings. */
export interface QuoteDocumentCompany {
  name?: string | null;
  address?: string | null;
  postalCode?: string | null;
  city?: string | null;
  country?: string | null;
  phone?: string | null;
  email?: string | null;
  website?: string | null;
  vatNumber?: string | null;
  regNo?: string | null;
  bank?: string | null;
  iban?: string | null;
  logoUrl?: string | null;
}

export interface QuoteDocumentOptions {
  company?: QuoteDocumentCompany | null;
}

const numberOrNull = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
};

const dateOnly = (value: unknown): string | null => {
  if (!value) return null;
  const text = String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : text;
};

const timeOnly = (value: unknown): string | null => {
  if (!value) return null;
  const text = String(value).trim();
  const match = text.match(/^(\d{1,2}):(\d{2})/);
  return match ? `${match[1].padStart(2, '0')}:${match[2]}` : null;
};

const localTime = (date: Date): string =>
  `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;

const serviceKeys = (quote: any): string[] => {
  const keys: string[] = [];
  if (quote?.adrSurcharge) keys.push('adr');
  if (quote?.frigoSurcharge) keys.push('frigo');
  if (quote?.urgentSurcharge || quote?.isUrgent) keys.push('urgent');
  if (quote?.tailLiftSurcharge) keys.push('tail_lift');
  if (quote?.nightSurcharge) keys.push('night');
  if (quote?.weekendSurcharge) keys.push('weekend');
  if (quote?.holidaySurcharge) keys.push('holiday');
  return keys;
};

const stopFrom = (input: Partial<SnapshotStop> | null | undefined, location: unknown): SnapshotStop | null => {
  const name = input?.name ?? (location ? String(location) : null);
  if (!name && !input?.address && !input?.city) return null;
  return {
    name: name ? String(name) : null,
    address: input?.address ? String(input.address) : null,
    city: input?.city ? String(input.city) : null,
    country: input?.country ? String(input.country).toUpperCase() : null,
    date: dateOnly(input?.date),
    time: timeOnly(input?.time),
  };
};

/**
 * Builds the immutable snapshot of one offer version. Numbers stay numbers:
 * nothing is stored as a pre-formatted price string.
 */
export function buildQuoteSnapshot(input: QuoteVersionSnapshotInput): QuoteVersionSnapshot {
  const quote = input.quote || {};
  const issuedAt = input.issuedAt ? new Date(input.issuedAt) : new Date();
  return {
    schemaVersion: 1,
    quoteNumber: input.quoteNumber,
    version: input.version,
    language: resolveQuoteLanguage(input.language),
    currency: String(input.currency || 'EUR').toUpperCase(),
    issuedAt: issuedAt.toISOString(),
    issuedTime: localTime(issuedAt),
    author: input.author
      ? { id: input.author.id ? String(input.author.id) : null, name: input.author.name ? String(input.author.name) : null }
      : input.createdBy
        ? { id: input.createdBy.id ? String(input.createdBy.id) : null, name: input.createdBy.name ? String(input.createdBy.name) : null }
        : null,
    client: {
      companyName: quote.companyName ?? null,
      contactPerson: quote.contactPerson ?? null,
      email: quote.email ?? null,
      phone: quote.phone ?? null,
      address: input.clientAddress ? String(input.clientAddress) : null,
      vatNumber: input.clientVatNumber ? String(input.clientVatNumber) : null,
    },
    route: {
      from: quote.loadingLocation ?? null,
      to: quote.unloadingLocation ?? null,
      loadingDate: dateOnly(quote.loadingDate),
      unloadingDate: dateOnly(quote.unloadingDate),
      distanceKm: numberOrNull(quote.distanceKm),
      transportMode: input.transportMode ? String(input.transportMode) : (quote.truckType ?? null),
      loadingMeters: numberOrNull(input.loadingMeters),
      pickup: stopFrom(
        { ...(input.pickup || {}), date: input.pickup?.date ?? quote.loadingDate, time: input.pickup?.time ?? input.loadingTime ?? quote.loadingTime },
        quote.loadingLocation,
      ),
      delivery: stopFrom(
        { ...(input.delivery || {}), date: input.delivery?.date ?? quote.unloadingDate, time: input.delivery?.time ?? input.unloadingTime ?? quote.unloadingTime },
        quote.unloadingLocation,
      ),
    },
    cargo: {
      type: quote.cargoType ?? null,
      weightKg: numberOrNull(quote.cargoWeightKg),
      pallets: numberOrNull(quote.numberOfPallets),
      volumeM3: numberOrNull(quote.cargoVolumeM3),
      services: serviceKeys(quote),
    },
    services: (input.services || []).map((line) => ({
      key: String(line.key),
      amount: numberOrNull(line.amount) ?? 0,
    })),
    price: {
      net: numberOrNull(input.price?.net),
      vat: numberOrNull(input.price?.vat),
      gross: numberOrNull(input.price?.gross),
      vatRate: numberOrNull(input.price?.vatRate),
      vatTreatment: input.price?.vatTreatment || 'unconfigured',
      vatReason: input.price?.vatReason || 'vat_not_determined',
      vatCountry: input.price?.vatCountry ? String(input.price.vatCountry).toUpperCase() : null,
      vatDate: input.price?.vatDate ? dateOnly(input.price.vatDate) : null,
    },
    terms: {
      validUntil: dateOnly(input.validUntil),
      validityDays: numberOrNull(input.validityDays),
      paymentTermsDays: numberOrNull(input.paymentTermsDays),
      note: input.terms ?? null,
    },
    pricing: {
      rulesVersion: input.pricing?.rulesVersion ?? null,
      rulesSource: input.pricing?.rulesSource ?? null,
      settings: input.pricing?.settings ?? null,
      breakdown: input.pricing?.breakdown ?? null,
      recommendedPrice: numberOrNull(input.pricing?.recommendedPrice),
      adjustment: input.pricing?.adjustment
        ? {
          baseValue: numberOrNull(input.pricing.adjustment.baseValue) ?? 0,
          newValue: numberOrNull(input.pricing.adjustment.newValue) ?? 0,
          reason: String(input.pricing.adjustment.reason || ''),
          user: input.pricing.adjustment.user ?? input.createdBy?.name ?? null,
          at: String(input.pricing.adjustment.at || issuedAt.toISOString()),
        }
        : null,
    },
    internal: {
      cost: input.cost ?? null,
      createdBy: input.createdBy?.name ?? null,
    },
  };
}

// ------------------------------------------------------------------ document
//
// The offer document is issued in English only. Labels are not language-aware
// on purpose: one document shape means one set of terms, one HTML review and
// one PDF layout.
const DOC = {
  title: 'TRANSPORT QUOTATION',
  companyFallback: 'HapCargo',
  customer: 'Customer details',
  transport: 'Transport details',
  pickup: 'Pickup',
  delivery: 'Delivery',
  cargo: 'Cargo and transport information',
  price: 'Price breakdown',
  terms: 'Terms and conditions',
  description: 'Description',
  amount: 'Amount',
  net: 'Net amount',
  vat: 'VAT',
  total: 'Total amount',
  totalBeforeVat: 'Total (VAT excluded)',
  issued: 'Issued',
  issuedTime: 'Issue time',
  preparedBy: 'Prepared by',
  offer: 'Offer number',
  validUntil: 'Valid until',
  validity: 'Offer validity',
  paymentTerms: 'Payment terms',
  transportConditions: 'Transport conditions',
  acceptance: 'Acceptance',
  notes: 'Notes',
  days: 'days',
  thankYou: 'Thank you for your trust.',
  company: 'Company',
  contact: 'Contact',
  address: 'Address',
  vatNumber: 'VAT number',
  regNo: 'Registration number',
  distance: 'Distance',
  mode: 'Transport type',
  weight: 'Weight',
  pallets: 'Pallets',
  volume: 'Volume',
  loadingMeters: 'Loading meters',
  cargoType: 'Cargo type',
  additionalServices: 'Additional services',
  reverseChargeNote:
    'VAT is not charged by the carrier. The customer accounts for VAT under the reverse charge mechanism ' +
    '(Article 196 of Directive 2006/112/EC).',
  vatUndeterminedNote:
    'The applicable VAT could not be determined from the information available when this offer was issued. ' +
    'VAT will be confirmed before invoicing; it is not included in the amount above.',
  standard: "This offer is subject to HapCargo's general terms and conditions of carriage.",
  acceptanceNote: (reference: string) =>
    `To accept this offer, reply to this e-mail or contact us quoting ${reference}. ` +
    'An order is only binding once it has been confirmed in writing by HapCargo.',
};

const SERVICE_LABELS_EN: Record<string, string> = {
  transport: 'Transport',
  weight_surcharge: 'Weight surcharge',
  fuel_surcharge: 'Fuel surcharge',
  handling: 'Handling',
  adr: 'ADR surcharge',
  frigo: 'Refrigeration surcharge',
  urgent: 'Urgent surcharge',
  tail_lift: 'Tail lift',
  night: 'Night surcharge',
  weekend: 'Weekend surcharge',
  holiday: 'Holiday surcharge',
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

// Only ASCII falls out of the embedded font subset with a text mapping, so
// placeholders and separators stay ASCII: a copied price still reads "N/A".
const money = (value: number | null, currency: string): string =>
  value === null || value === undefined ? 'N/A' : `${Number(value).toFixed(2)} ${currency}`;

const present = (value: unknown): boolean => value !== null && value !== undefined && String(value).trim() !== '';

const formatDate = (value: string | null | undefined): string => {
  if (!value) return '';
  const text = String(value).slice(0, 10);
  const match = text.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : text;
};

const addressLine = (parts: Array<string | null | undefined>): string =>
  parts.filter((part) => present(part)).join(', ');

const stopsLine = (stop: SnapshotStop | null | undefined): string =>
  addressLine([
    stop?.address,
    addressLine([stop?.city, stop?.country]),
  ]);

/** One `Label: value` row, or nothing when the value was not recorded. */
const detailRow = (label: string, value: string | number | null | undefined, suffix = ''): string => {
  if (!present(value)) return '';
  return `<tr><th>${escapeHtml(label)}</th><td>${escapeHtml(value)}${suffix}</td></tr>`;
};

  const moneyValue = (value: number | null, currency: string): string =>
  value === null || value === undefined ? 'N/A' : `${Number(value).toFixed(2)} ${escapeHtml(currency)}`;

/**
 * Printable offer rendered only from a stored snapshot: it never recalculates a
 * price and never reads a rule table. Company identity comes from Settings.
 */
export function quoteSnapshotHtml(snapshot: QuoteVersionSnapshot, options: QuoteDocumentOptions = {}): string {
  const s = snapshot;
  const company = options.company || {};
  const currency = s.currency;
  const companyName = present(company.name) ? String(company.name) : DOC.companyFallback;

  const storedLines = s.services || [];
  const storedSum = Math.round(storedLines.reduce((sum, line) => sum + Number(line.amount || 0), 0) * 100) / 100;
  const net = s.price?.net === null || s.price?.net === undefined ? null : Math.round(Number(s.price.net) * 100) / 100;
  // A customer document must never show lines that contradict its total. An
  // older snapshot whose lines do not reconcile is printed as one all-in line
  // instead of exposing the internal margin. The snapshot itself is untouched.
  const printable = net === null || storedSum === net
    ? storedLines
    : [{ key: 'transport', amount: net }];
  const serviceLabel = (key: string) => SERVICE_LABELS_EN[key] || key;
  const priceRows = printable
    .map((line) => `<tr><td class="desc">${escapeHtml(serviceLabel(line.key))}</td><td class="right">${moneyValue(line.amount, currency)}</td></tr>`)
    .join('');

  const vatTreatment = String(s.price?.vatTreatment || 'unconfigured');
  const vatRate = s.price?.vatRate;
  const vatValue = s.price?.vat;
  const gross = s.price?.gross;
  let vatLabel: string;
  let vatExplanation = '';
  if (vatTreatment === 'unconfigured') {
    vatLabel = `${DOC.vat} - to be determined`;
    vatExplanation = DOC.vatUndeterminedNote;
  } else if (vatTreatment === 'reverse_charge') {
    vatLabel = `${DOC.vat} - reverse charge${vatRate === null || vatRate === undefined ? '' : ` (${vatRate}%)`}`;
    vatExplanation = DOC.reverseChargeNote;
  } else {
    vatLabel = `${DOC.vat}${vatRate === null || vatRate === undefined ? '' : ` (${vatRate}%)`}`;
  }
  const totalLabel = vatTreatment === 'unconfigured' ? DOC.totalBeforeVat : DOC.total;
  const totalValue = vatTreatment === 'unconfigured' ? net : gross;

  const logo = String(company.logoUrl || '').trim();
  const logoBlock = logo
    ? `<img class="logo" src="${escapeHtml(logo)}" alt="${escapeHtml(companyName)}">`
    : `<div class="logo-fallback"><span>${escapeHtml(companyName)}</span></div>`;

  const companyContact = [
    present(company.address) ? escapeHtml(company.address) : '',
    addressLine([company.postalCode, company.city]).trim() ? escapeHtml(addressLine([company.postalCode, company.city])) : '',
    present(company.country) ? escapeHtml(company.country) : '',
    present(company.phone) ? `Tel. ${escapeHtml(company.phone)}` : '',
    present(company.email) ? escapeHtml(company.email) : '',
    present(company.website) ? escapeHtml(company.website) : '',
  ].filter(Boolean).map((line) => `<div>${line}</div>`).join('');

  const author = s.author?.name || s.internal?.createdBy || null;
  // The offer number is printed once, as the badge next to the title. The
  // revision is not printed: the customer quotes one number.
  const metaRows = [
    [DOC.issued, formatDate(s.issuedAt)],
    [DOC.issuedTime, s.issuedTime || String(s.issuedAt || '').slice(11, 16)],
    [DOC.preparedBy, author],
  ]
    .filter(([, value]) => present(value))
    .map(([label, value]) => `<div class="meta-row"><span>${escapeHtml(label)}</span><b>${escapeHtml(value)}</b></div>`)
    .join('');

  const pickup = s.route?.pickup || null;
  const delivery = s.route?.delivery || null;
  const stopBlock = (title: string, stop: SnapshotStop | null) => {
    // The address gets a fixed height so the two dates sit on the same line,
    // even when one address wraps and the other does not.
    const place = [
      stop?.name ? `<div class="stop-name">${escapeHtml(stop.name)}</div>` : '',
      stopsLine(stop) ? `<div>${escapeHtml(stopsLine(stop))}</div>` : '',
    ].filter(Boolean).join('') || '<div class="muted">-</div>';
    const date = stop?.date
      ? `<div class="muted stop-date">${formatDate(stop.date)}${stop.time ? ` · ${escapeHtml(stop.time)}` : ''}</div>`
      : '';
    return `<td class="stop"><h4>${escapeHtml(title)}</h4><div class="stop-body">${place}</div>${date}</td>`;
  };

  const cargoRows = [
    detailRow(DOC.cargoType, s.cargo?.type ?? null),
    detailRow(DOC.weight, present(s.cargo?.weightKg) ? Number(s.cargo?.weightKg) : null, ' kg'),
    detailRow(DOC.pallets, present(s.cargo?.pallets) ? Number(s.cargo?.pallets) : null),
    detailRow(DOC.volume, present(s.cargo?.volumeM3) ? Number(s.cargo?.volumeM3) : null, ' m³'),
    detailRow(DOC.loadingMeters, present(s.route?.loadingMeters) ? Number(s.route?.loadingMeters) : null, ' lm'),
    detailRow(DOC.distance, present(s.route?.distanceKm) ? Number(s.route?.distanceKm) : null, ' km'),
    detailRow(DOC.mode, s.route?.transportMode ?? null),
    detailRow(DOC.additionalServices, (s.cargo?.services || []).map((key) => SERVICE_LABELS_EN[key] || key).join(', ') || null),
  ].join('');

  const termsItems = [
    present(s.terms?.validUntil)
      ? `<li><b>${DOC.validity}:</b> ${escapeHtml(formatDate(s.terms?.validUntil))}</li>`
      : present(s.terms?.validityDays)
        ? `<li><b>${DOC.validity}:</b> ${escapeHtml(s.terms?.validityDays)} ${DOC.days}</li>`
        : '',
    present(s.terms?.paymentTermsDays)
      ? `<li><b>${DOC.paymentTerms}:</b> ${escapeHtml(s.terms?.paymentTermsDays)} ${DOC.days}</li>`
      : '',
    `<li><b>${DOC.transportConditions}:</b> ${escapeHtml(DOC.standard)}</li>`,
    `<li><b>${DOC.acceptance}:</b> ${escapeHtml(DOC.acceptanceNote('the offer number above'))}</li>`,
    present(s.terms?.note) ? `<li><b>${DOC.notes}:</b> ${escapeHtml(s.terms?.note)}</li>` : '',
  ].filter(Boolean).join('');

  const customerRows = [
    detailRow(DOC.contact, s.client?.contactPerson ?? null),
    detailRow('Email', s.client?.email ?? null),
    detailRow('Phone', s.client?.phone ?? null),
    detailRow(DOC.address, s.client?.address ?? null),
    detailRow(DOC.vatNumber, s.client?.vatNumber ?? null),
  ].join('');

  const footerContact = [
    companyName,
    addressLine([company.address, company.postalCode, company.city, company.country]),
    present(company.phone) ? `Tel. ${company.phone}` : '',
    present(company.email) ? String(company.email) : '',
    present(company.website) ? String(company.website) : '',
    present(company.vatNumber) ? `VAT ${company.vatNumber}` : '',
  ].filter((line) => present(line)).map((line) => escapeHtml(line)).join(' · ');

  return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>${escapeHtml(DOC.title)} ${escapeHtml(s.quoteNumber)}</title>
<style>
  @page { size: A4 landscape; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; background: #ffffff; }
  body {
    font-family: Arial, Helvetica, "DejaVu Sans", sans-serif;
    color: #172033; font-size: 9.5pt; line-height: 1.4;
    -webkit-print-color-adjust: exact; print-color-adjust: exact;
  }
  /* The offer is composed to fit one A4 page: a single scale keeps the header,
     the price table and the terms together with no page break to manage. */
  body { zoom: 1; }
  /* Landscape sheet: route and cargo on the left, price and terms on the right. */
  .doc-columns { display: flex; gap: 8mm; align-items: flex-start; min-height: 95mm; }
  .doc-col-main { flex: 1 1 56%; min-width: 0; }
  .doc-col-side { flex: 0 0 41%; min-width: 0; }
  table.page { width: 100%; border-collapse: collapse; }
  table.page > thead { display: table-header-group; }
  table.page > tfoot { display: table-footer-group; }
  table.page > tbody > tr > td { vertical-align: top; padding: 0 14mm; }
  .brandbar { height: 3mm; background: linear-gradient(90deg, #ff5a00 0%, #ff7a1a 42%, #172033 100%); }
  .doc-header { padding: 6mm 14mm 4mm; border-bottom: 1px solid #eaecf0; }
  .header-grid { display: flex; gap: 10mm; align-items: flex-start; }
  .header-grid .col-left { width: 34mm; flex: 0 0 34mm; }
  .header-grid .col-mid { flex: 1 1 auto; font-size: 8.5pt; color: #475467; }
  .header-grid .col-right { width: 58mm; flex: 0 0 58mm; font-size: 8.5pt; }
  .logo { max-width: 34mm; max-height: 22mm; object-fit: contain; display: block; }
  .logo-fallback {
    width: 34mm; height: 18mm; border-radius: 3mm; background: #172033; color: #fff;
    display: flex; align-items: center; justify-content: center; font-weight: 800; letter-spacing: .04em; font-size: 9pt;
  }
  .company-name { font-weight: 700; color: #172033; font-size: 9.5pt; margin-bottom: 1mm; }
  .meta-row { display: flex; justify-content: space-between; gap: 2mm; padding: .5mm 0; }
  .meta-row span { color: #667085; white-space: nowrap; }
  .meta-row b { font-weight: 600; text-align: right; white-space: nowrap; }
  .doc-title-row { display: flex; align-items: flex-end; justify-content: space-between; gap: 4mm; margin: 4mm 0 1mm; }
  .doc-title { margin: 0; font-size: 21pt; font-weight: 800; letter-spacing: -.01em; color: #172033; }
  .doc-badge {
    border-radius: 2mm; background: #fff4ed; border: 1px solid #ffd9c2; color: #c2410c;
    padding: 1mm 2.4mm; font-size: 8.5pt; font-weight: 700; white-space: nowrap;
  }
  .doc-subtitle { color: #667085; font-size: 8.5pt; margin-bottom: 3.5mm; }
  h3 {
    font-size: 8.5pt; text-transform: uppercase; letter-spacing: .12em; color: #ff5a00;
    margin: 3.5mm 0 1.2mm; padding-bottom: .8mm; border-bottom: 1px solid #eaecf0;
  }
  h4 { font-size: 8.5pt; text-transform: uppercase; letter-spacing: .08em; color: #475467; margin: 0 0 1.5mm; }
  .card { border: 1px solid #eaecf0; border-radius: 2mm; padding: 2mm 3mm; background: #fbfcfd; }
  .two-col { display: flex; gap: 4mm; }
  .two-col > * { flex: 1 1 0; min-width: 0; }
  .kv { width: 100%; border-collapse: collapse; }
  .kv th { text-align: left; font-weight: 500; color: #667085; padding: .55mm 0; width: 27%; vertical-align: top; }
  .kv td { padding: .55mm 0; vertical-align: top; }
  .client-name { font-weight: 700; font-size: 11pt; margin-bottom: 1.5mm; }
  .stop { width: 50%; vertical-align: top; padding: 0 3mm 0 0 !important; }
  .stop-body { min-height: 12mm; }
  .stop-name { font-weight: 700; }
  .stop-date { padding-top: 1mm; }
  .muted { color: #667085; }
  table.items { width: 100%; border-collapse: collapse; margin-top: 2mm; }
  table.items thead th {
    background: linear-gradient(90deg, #172033 0%, #24324d 100%); color: #fff; font-size: 8.5pt;
    text-transform: uppercase; letter-spacing: .06em; text-align: left; padding: 2.2mm 3mm;
  }
  table.items thead th:first-child { border-top-left-radius: 2mm; border-bottom-left-radius: 2mm; }
  table.items thead th:last-child { border-top-right-radius: 2mm; border-bottom-right-radius: 2mm; }
  table.items tbody td { padding: 1.4mm 3mm; border-bottom: 1px solid #eaecf0; }
  table.items tbody tr:nth-child(even) td { background: #f8fafc; }
  .right { text-align: right; white-space: nowrap; }
  table.totals { width: 100%; border-collapse: collapse; margin-top: 3mm; }
  table.totals td { padding: 1.4mm 0; white-space: nowrap; }
  table.totals tr:first-child td { border-top: 1px solid #eaecf0; padding-top: 2.5mm; }
  table.totals td.label { padding-right: 4mm; }
  table.totals td.label { color: #475467; }
  table.totals tr.grand td { background: #172033; color: #ffffff; font-size: 12pt; font-weight: 800; padding: 2mm 3mm; }
  table.totals tr.grand td.label { color: #ffd0b0; }
  table.totals tr.grand td:first-child { border-top-left-radius: 2mm; border-bottom-left-radius: 2mm; }
  table.totals tr.grand td:last-child { border-top-right-radius: 2mm; border-bottom-right-radius: 2mm; }
  .vat-note { font-size: 8pt; color: #667085; margin-top: 1.5mm; }
  ul.terms { margin: 2mm 0 0; padding-left: 5mm; }
  ul.terms li { margin-bottom: 1.6mm; padding-left: 1.5mm; }
  ul.terms li b { color: #344054; }
  .doc-footer { padding: 3mm 14mm 6mm; border-top: 2px solid #ff5a00; margin-top: 4mm; font-size: 7.5pt; color: #667085; }
  .doc-footer .thanks { font-weight: 700; color: #172033; font-size: 9pt; margin-bottom: 1mm; }
  tr, td, th { page-break-inside: avoid; }
  .section { page-break-inside: avoid; }
</style></head><body>
<div class="brandbar"></div>
<table class="page">
  <thead><tr><td>
    <div class="doc-header">
      <div class="header-grid">
        <div class="col-left">${logoBlock}</div>
        <div class="col-mid">
          <div class="company-name">${escapeHtml(companyName)}</div>
          ${companyContact}
        </div>
        <div class="col-right">${metaRows}</div>
      </div>
    </div>
  </td></tr></thead>
  <tfoot><tr><td>
    <div class="doc-footer">
      <div class="thanks">${DOC.thankYou}</div>
      <div>${footerContact}</div>
    </div>
  </td></tr></tfoot>
  <tbody><tr><td>
    <div class="doc-title-row">
      <div class="doc-title">${DOC.title}</div>
      <div class="doc-badge">${escapeHtml(s.quoteNumber)}</div>
    </div>
    ${s.terms?.validUntil ? `<div class="doc-subtitle">${DOC.validUntil} ${escapeHtml(formatDate(s.terms.validUntil))}</div>` : ''}

    <div class="doc-columns">
      <div class="doc-col-main">
        <div class="section">
          <h3>${DOC.customer}</h3>
          <div class="card">
            <div class="client-name">${escapeHtml(s.client?.companyName || 'N/A')}</div>
            ${customerRows ? `<table class="kv"><tbody>${customerRows}</tbody></table>` : ''}
          </div>
        </div>

        <div class="section">
          <h3>${DOC.transport}</h3>
          <div class="card">
            <table style="width:100%;border-collapse:collapse"><tr>
              ${stopBlock(DOC.pickup, pickup)}
              ${stopBlock(DOC.delivery, delivery)}
            </tr></table>
          </div>
        </div>

        ${cargoRows ? `<div class="section">
          <h3>${DOC.cargo}</h3>
          <div class="card"><table class="kv"><tbody>${cargoRows}</tbody></table></div>
        </div>` : ''}
      </div>

      <div class="doc-col-side">
        <div class="section">
          <h3>${DOC.price}</h3>
          <table class="items">
            <thead><tr><th>${DOC.description}</th><th class="right">${DOC.amount}</th></tr></thead>
            <tbody>${priceRows}</tbody>
          </table>
          <table class="totals">
            <tr><td class="label">${DOC.net}</td><td class="right">${moneyValue(net, currency)}</td></tr>
            ${vatTreatment === 'unconfigured' ? '' : `<tr><td class="label">${escapeHtml(vatLabel)}</td><td class="right">${moneyValue(vatValue, currency)}</td></tr>`}
            <tr class="grand"><td>${DOC.total === totalLabel ? DOC.total : totalLabel}</td><td class="right">${moneyValue(totalValue, currency)}</td></tr>
          </table>
          ${vatExplanation ? `<div class="vat-note">${escapeHtml(vatExplanation)}</div>` : ''}
        </div>

        <div class="section">
          <h3>${DOC.terms}</h3>
          <ul class="terms">${termsItems}</ul>
        </div>
      </div>
    </div>
  </td></tr></tbody>
</table>
</body></html>`;
}
