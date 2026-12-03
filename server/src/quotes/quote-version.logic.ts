// ---------------------------------------------------------------------------
// Quote versions: numbering, snapshot and printable offer.
//
// Pure functions only, so the snapshot schema and the PDF can be tested without
// a database. A version is frozen the moment it is created: the snapshot keeps
// the calculated prices, the pricing rules and their version, the VAT treatment
// and the internal cost basis that were true when the offer was issued. Later
// rule changes never rewrite it, and the document is rendered from the snapshot
// instead of recalculating anything.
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
  client: {
    companyName: string | null;
    contactPerson: string | null;
    email: string | null;
    phone: string | null;
  };
  route: {
    from: string | null;
    to: string | null;
    loadingDate: string | null;
    unloadingDate: string | null;
    distanceKm: number | null;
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
    client: {
      companyName: quote.companyName ?? null,
      contactPerson: quote.contactPerson ?? null,
      email: quote.email ?? null,
      phone: quote.phone ?? null,
    },
    route: {
      from: quote.loadingLocation ?? null,
      to: quote.unloadingLocation ?? null,
      loadingDate: dateOnly(quote.loadingDate),
      unloadingDate: dateOnly(quote.unloadingDate),
      distanceKm: numberOrNull(quote.distanceKm),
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
type DocumentLabels = {
  title: string;
  offer: string;
  version: string;
  issued: string;
  validUntil: string;
  client: string;
  route: string;
  loading: string;
  unloading: string;
  cargo: string;
  distance: string;
  services: string;
  description: string;
  amount: string;
  net: string;
  vat: string;
  gross: string;
  vatNotDetermined: string;
  reverseCharge: string;
  paymentTerms: string;
  days: string;
  terms: string;
  total: string;
};

const LABELS: Record<QuoteLanguage, DocumentLabels> = {
  ro: { title: 'Ofertă de transport', offer: 'Ofertă', version: 'Versiune', issued: 'Emisă', validUntil: 'Valabilă până', client: 'Client', route: 'Traseu', loading: 'Încărcare', unloading: 'Descărcare', cargo: 'Marfă', distance: 'Distanță', services: 'Servicii', description: 'Descriere', amount: 'Sumă', net: 'Net', vat: 'TVA', gross: 'Total', vatNotDetermined: 'TVA de stabilit', reverseCharge: 'TVA taxare inversă', paymentTerms: 'Termen de plată', days: 'zile', terms: 'Condiții', total: 'Total de plată' },
  en: { title: 'Transport offer', offer: 'Offer', version: 'Version', issued: 'Issued', validUntil: 'Valid until', client: 'Client', route: 'Route', loading: 'Loading', unloading: 'Unloading', cargo: 'Cargo', distance: 'Distance', services: 'Services', description: 'Description', amount: 'Amount', net: 'Net', vat: 'VAT', gross: 'Total', vatNotDetermined: 'VAT to be determined', reverseCharge: 'VAT reverse charge', paymentTerms: 'Payment terms', days: 'days', terms: 'Terms', total: 'Total due' },
  nl: { title: 'Transportofferte', offer: 'Offerte', version: 'Versie', issued: 'Uitgegeven', validUntil: 'Geldig tot', client: 'Klant', route: 'Route', loading: 'Laden', unloading: 'Lossen', cargo: 'Lading', distance: 'Afstand', services: 'Diensten', description: 'Omschrijving', amount: 'Bedrag', net: 'Netto', vat: 'BTW', gross: 'Totaal', vatNotDetermined: 'BTW nog te bepalen', reverseCharge: 'BTW verlegd', paymentTerms: 'Betalingstermijn', days: 'dagen', terms: 'Voorwaarden', total: 'Te betalen' },
  de: { title: 'Transportangebot', offer: 'Angebot', version: 'Version', issued: 'Ausgestellt', validUntil: 'Gültig bis', client: 'Kunde', route: 'Route', loading: 'Beladung', unloading: 'Entladung', cargo: 'Ladung', distance: 'Entfernung', services: 'Leistungen', description: 'Beschreibung', amount: 'Betrag', net: 'Netto', vat: 'MwSt.', gross: 'Gesamt', vatNotDetermined: 'MwSt. noch festzulegen', reverseCharge: 'MwSt. Reverse-Charge', paymentTerms: 'Zahlungsziel', days: 'Tage', terms: 'Bedingungen', total: 'Zu zahlen' },
  fr: { title: 'Offre de transport', offer: 'Offre', version: 'Version', issued: 'Émise', validUntil: 'Valable jusqu’au', client: 'Client', route: 'Trajet', loading: 'Chargement', unloading: 'Déchargement', cargo: 'Marchandise', distance: 'Distance', services: 'Services', description: 'Description', amount: 'Montant', net: 'Net', vat: 'TVA', gross: 'Total', vatNotDetermined: 'TVA à déterminer', reverseCharge: 'TVA autoliquidée', paymentTerms: 'Délai de paiement', days: 'jours', terms: 'Conditions', total: 'Total à payer' },
  es: { title: 'Oferta de transporte', offer: 'Oferta', version: 'Versión', issued: 'Emitida', validUntil: 'Válida hasta', client: 'Cliente', route: 'Ruta', loading: 'Carga', unloading: 'Descarga', cargo: 'Mercancía', distance: 'Distancia', services: 'Servicios', description: 'Descripción', amount: 'Importe', net: 'Neto', vat: 'IVA', gross: 'Total', vatNotDetermined: 'IVA por determinar', reverseCharge: 'IVA inversión del sujeto pasivo', paymentTerms: 'Plazo de pago', days: 'días', terms: 'Condiciones', total: 'Total a pagar' },
  pl: { title: 'Oferta transportowa', offer: 'Oferta', version: 'Wersja', issued: 'Wydano', validUntil: 'Ważna do', client: 'Klient', route: 'Trasa', loading: 'Załadunek', unloading: 'Rozładunek', cargo: 'Ładunek', distance: 'Odległość', services: 'Usługi', description: 'Opis', amount: 'Kwota', net: 'Netto', vat: 'VAT', gross: 'Razem', vatNotDetermined: 'VAT do ustalenia', reverseCharge: 'VAT odwrotne obciążenie', paymentTerms: 'Termin płatności', days: 'dni', terms: 'Warunki', total: 'Do zapłaty' },
};

const SERVICE_LABELS: Record<string, Record<QuoteLanguage, string>> = {
  transport: { ro: 'Transport', en: 'Transport', nl: 'Transport', de: 'Transport', fr: 'Transport', es: 'Transporte', pl: 'Transport' },
  weight_surcharge: { ro: 'Supliment greutate', en: 'Weight surcharge', nl: 'Gewichtstoeslag', de: 'Gewichtszuschlag', fr: 'Supplément poids', es: 'Recargo por peso', pl: 'Dopłata za wagę' },
  fuel_surcharge: { ro: 'Supliment combustibil', en: 'Fuel surcharge', nl: 'Brandstoftoeslag', de: 'Kraftstoffzuschlag', fr: 'Supplément carburant', es: 'Suplemento de combustible', pl: 'Dopłata paliwowa' },
  handling: { ro: 'Manipulare', en: 'Handling', nl: 'Afhandeling', de: 'Abwicklung', fr: 'Manutention', es: 'Manipulación', pl: 'Obsługa' },
  adr: { ro: 'Supliment ADR', en: 'ADR surcharge', nl: 'ADR-toeslag', de: 'ADR-Zuschlag', fr: 'Supplément ADR', es: 'Recargo ADR', pl: 'Dopłata ADR' },
  frigo: { ro: 'Supliment frigorific', en: 'Refrigeration surcharge', nl: 'Koeltoeslag', de: 'Kühlzuschlag', fr: 'Supplément frigorifique', es: 'Recargo frigorífico', pl: 'Dopłata chłodnicza' },
  urgent: { ro: 'Supliment urgent', en: 'Urgent surcharge', nl: 'Spoedtoeslag', de: 'Express-Zuschlag', fr: 'Supplément urgent', es: 'Recargo urgente', pl: 'Dopłata pilne' },
  tail_lift: { ro: 'Platformă hidraulică', en: 'Tail lift', nl: 'Laadklep', de: 'Ladebordwand', fr: 'Hayon', es: 'Trampilla', pl: 'Winda załadowcza' },
  night: { ro: 'Supliment noapte', en: 'Night surcharge', nl: 'Nachttoeslag', de: 'Nachtzuschlag', fr: 'Supplément de nuit', es: 'Recargo nocturno', pl: 'Dopłata nocna' },
  weekend: { ro: 'Supliment weekend', en: 'Weekend surcharge', nl: 'Weekendtoeslag', de: 'Wochenendzuschlag', fr: 'Supplément week-end', es: 'Recargo de fin de semana', pl: 'Dopłata weekendowa' },
  holiday: { ro: 'Supliment sărbători', en: 'Holiday surcharge', nl: 'Feestdagtoeslag', de: 'Feiertagszuschlag', fr: 'Supplément jours fériés', es: 'Recargo en festivos', pl: 'Dopłata świąteczna' },
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const money = (value: number | null, currency: string): string =>
  value === null || value === undefined ? '—' : `${Number(value).toFixed(2)} ${currency}`;

/**
 * Printable offer rendered only from a stored snapshot: it never recalculates a
 * price and never reads a rule table.
 */
export function quoteSnapshotHtml(snapshot: QuoteVersionSnapshot): string {
  const language = resolveQuoteLanguage(snapshot?.language);
  const L = LABELS[language];
  const s = snapshot;
  const title = `${L.title} ${s.quoteNumber} · v${s.version}`;
  const serviceLabel = (key: string) => SERVICE_LABELS[key]?.[language] || key;
  // A customer document must never show lines that contradict its total. New
  // snapshots are additive by construction; an older snapshot whose stored
  // lines do not reconcile is printed as one all-in line instead of exposing
  // the internal margin. The snapshot itself is not touched.
  const storedLines = s.services || [];
  const storedSum = Math.round(storedLines.reduce((sum, line) => sum + Number(line.amount || 0), 0) * 100) / 100;
  const net = s.price?.net === null || s.price?.net === undefined ? null : Math.round(Number(s.price.net) * 100) / 100;
  const printable = net === null || storedSum === net
    ? storedLines
    : [{ key: 'transport', amount: net }];
  const rows = printable
    .map((line) => `<tr><td>${escapeHtml(serviceLabel(line.key))}</td><td class="right">${escapeHtml(money(line.amount, s.currency))}</td></tr>`)
    .join('');
  const vatLabel = s.price.vatTreatment === 'unconfigured'
    ? L.vatNotDetermined
    : s.price.vatTreatment === 'reverse_charge'
      ? L.reverseCharge
      : `${L.vat}${s.price.vatRate === null ? '' : ` (${s.price.vatRate}%)`}`;
  return `<!doctype html><html lang="${language}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title><style>
    body{font-family:Arial,Helvetica,sans-serif;color:#14213d;padding:32px;font-size:12px}
    .brand{color:#ff5a00;font-size:22px;font-weight:800;letter-spacing:1px}
    h1{font-size:17px;margin:18px 0 2px} h2{font-size:12px;margin:16px 0 6px;text-transform:uppercase;letter-spacing:.06em;color:#5b647a}
    .muted{color:#5b647a} .box{border:1px solid #e6e9f0;border-radius:8px;padding:12px;margin-top:12px}
    table{width:100%;border-collapse:collapse;margin-top:10px} th{background:#14213d;color:#fff;text-align:left;padding:7px}
    td{padding:7px;border-bottom:1px solid #e6e9f0} .right{text-align:right}
    .totals{width:100%;margin-top:14px} .totals td{border:0;padding:4px 0} .grand{font-size:15px;font-weight:700;color:#ff5a00}
    .grid{display:flex;gap:24px;flex-wrap:wrap} .col{flex:1;min-width:220px}
  </style></head><body>
    <div class="brand">HapCargo</div>
    <h1>${escapeHtml(L.title)}</h1>
    <div class="muted"><b>${escapeHtml(s.quoteNumber)}</b> · ${L.version} ${escapeHtml(s.version)} · ${L.issued}: ${escapeHtml(String(s.issuedAt).slice(0, 10))}${s.terms?.validUntil ? ` · ${L.validUntil}: ${escapeHtml(s.terms.validUntil)}` : ''}</div>
    <div class="grid">
      <div class="col box">
        <h2>${L.client}</h2>
        <div><b>${escapeHtml(s.client?.companyName)}</b></div>
        <div>${escapeHtml(s.client?.contactPerson)}</div>
        <div class="muted">${escapeHtml(s.client?.email)} · ${escapeHtml(s.client?.phone)}</div>
      </div>
      <div class="col box">
        <h2>${L.route}</h2>
        <div>${escapeHtml(s.route?.from)} → ${escapeHtml(s.route?.to)}</div>
        <div class="muted">${L.loading}: ${escapeHtml(s.route?.loadingDate)} · ${L.unloading}: ${escapeHtml(s.route?.unloadingDate)}</div>
        <div class="muted">${L.distance}: ${escapeHtml(s.route?.distanceKm ?? '—')} km</div>
      </div>
    </div>
    <div class="box">
      <h2>${L.cargo}</h2>
      <div class="muted">${escapeHtml(s.cargo?.type)} · ${escapeHtml(s.cargo?.weightKg ?? '—')} kg · ${escapeHtml(s.cargo?.pallets ?? '—')} pal · ${escapeHtml(s.cargo?.volumeM3 ?? '—')} m³</div>
    </div>
    <h2>${L.services}</h2>
    <table><thead><tr><th>${L.description}</th><th class="right">${L.amount}</th></tr></thead><tbody>${rows}</tbody></table>
    <table class="totals">
      <tr><td>${L.net}</td><td class="right">${escapeHtml(money(s.price?.net, s.currency))}</td></tr>
      <tr><td>${escapeHtml(vatLabel)}</td><td class="right">${escapeHtml(money(s.price?.vat, s.currency))}</td></tr>
      <tr class="grand"><td>${L.total}</td><td class="right">${escapeHtml(money(s.price?.gross, s.currency))}</td></tr>
    </table>
    ${s.terms?.validityDays || s.terms?.paymentTermsDays ? `<div class="box muted">${L.validUntil}: ${escapeHtml(s.terms?.validUntil || `${s.terms?.validityDays} ${L.days}`)} · ${L.paymentTerms}: ${escapeHtml(s.terms?.paymentTermsDays ?? '—')} ${L.days}</div>` : ''}
    ${s.terms?.note ? `<div class="box muted"><b>${L.terms}:</b> ${escapeHtml(s.terms.note)}</div>` : ''}
  </body></html>`;
}
