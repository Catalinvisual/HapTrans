import {
  buildQuoteSnapshot,
  formatQuoteNumber,
  quoteNumberYear,
  quotePdfFileName,
  quoteSnapshotHtml,
  resolveQuoteLanguage,
} from './quote-version.logic';

const quote = {
  id: 'q-1',
  companyName: 'Acme SRL',
  contactPerson: 'Ana Pop',
  email: 'ana@acme.test',
  phone: '+40 700 000 000',
  loadingLocation: 'Bucharest',
  unloadingLocation: 'Rotterdam',
  loadingDate: '2026-12-10',
  unloadingDate: '2026-12-12',
  cargoType: 'Pallets',
  cargoWeightKg: '12000',
  numberOfPallets: '12',
  cargoVolumeM3: '18',
  distanceKm: '2100',
  adrSurcharge: true,
  nightSurcharge: true,
};

const input = (overrides: any = {}) => ({
  quote,
  version: 1,
  quoteNumber: 'HC-Q-2026-0001',
  language: 'ro',
  issuedAt: '2026-12-03T10:00:00.000Z',
  validUntil: '2026-12-17',
  validityDays: 14,
  paymentTermsDays: null,
  services: [{ key: 'transport', amount: 1900 }, { key: 'adr', amount: 100 }],
  pricing: {
    rulesVersion: 'abc123def456',
    rulesSource: 'database',
    settings: { profitMarginPercent: 15, minPricePerKm: 1.2 },
    breakdown: [{ key: 'transport', amount: 1900 }],
    recommendedPrice: 2000,
  },
  price: {
    net: 2000, vat: 380, gross: 2380, vatRate: 19,
    vatTreatment: 'standard', vatReason: 'standard_rate',
    vatCountry: 'NL', vatDate: '2026-12-03',
  },
  cost: { fleetCostPerKm: 1.05, total: 1800, costComplete: true },
  terms: 'Payment within agreed terms.',
  createdBy: { id: 'u-1', name: 'Dispatcher' },
  ...overrides,
});

describe('quote numbering', () => {
  it('formats HC-Q-YYYY-NNNN', () => {
    expect(formatQuoteNumber(2026, 1)).toBe('HC-Q-2026-0001');
    expect(formatQuoteNumber(2026, 42)).toBe('HC-Q-2026-0042');
    expect(formatQuoteNumber(2026, 12345)).toBe('HC-Q-2026-12345');
  });

  it('pads small numbers and rejects an invalid year', () => {
    expect(formatQuoteNumber(2026, 7)).toBe('HC-Q-2026-0007');
    expect(() => formatQuoteNumber(1999, 1)).toThrow();
  });

  it('takes the year from the issue date in UTC', () => {
    expect(quoteNumberYear(new Date('2026-01-01T00:00:00Z'))).toBe(2026);
  });

  it('names the PDF with the offer number, issue date and client', () => {
    expect(quotePdfFileName({
      quoteNumber: 'HC-Q-2026-0001',
      issuedAt: '2026-12-04T10:20:00.000Z',
      clientName: 'GammaLog SRL',
    })).toBe('Oferta - HC-Q-2026-0001 - 2026-12-04 - GammaLog SRL.pdf');
  });

  it('removes diacritics and unsafe characters from the client name', () => {
    expect(quotePdfFileName({
      quoteNumber: 'HC-Q-2026-0002',
      issuedAt: '2026-12-04',
      clientName: 'Tímisoara / Römork',
    })).toBe('Oferta - HC-Q-2026-0002 - 2026-12-04 - Timisoara Romork.pdf');
  });

  it('omits the client and the date when they are unknown', () => {
    expect(quotePdfFileName({ quoteNumber: 'HC-Q-2026-0003', issuedAt: null, clientName: null }))
      .toBe('Oferta - HC-Q-2026-0003.pdf');
    // A revision keeps the offer number and adds its version, so the files of
    // one offer never overwrite each other in the HC-PDF folder.
    expect(quotePdfFileName({
      quoteNumber: 'HC-Q-2026-0003',
      issuedAt: '2026-12-04T10:00:00.000Z',
      clientName: 'GammaLog SRL',
      version: 2,
    })).toBe('Oferta - HC-Q-2026-0003 v2 - 2026-12-04 - GammaLog SRL.pdf');
    expect(quotePdfFileName({ quoteNumber: 'HC-Q-2026-0003', version: 1 }))
      .toBe('Oferta - HC-Q-2026-0003.pdf');
  });
});

describe('quote language', () => {
  it('keeps a supported language and normalises variants', () => {
    expect(resolveQuoteLanguage('ro-RO')).toBe('ro');
    expect(resolveQuoteLanguage('NL')).toBe('nl');
  });

  it('falls back to English', () => {
    expect(resolveQuoteLanguage('it')).toBe('en');
    expect(resolveQuoteLanguage('')).toBe('en');
    expect(resolveQuoteLanguage(null)).toBe('en');
  });
});

describe('quote snapshot', () => {
  it('freezes numbers, never formatted prices', () => {
    const snap = buildQuoteSnapshot(input());
    expect(snap.price.net).toBe(2000);
    expect(snap.price.vat).toBe(380);
    expect(snap.price.gross).toBe(2380);
    expect(typeof snap.price.net).toBe('number');
    expect(JSON.stringify(snap.price)).not.toMatch(/€|EUR\s*\d/);
  });

  it('keeps the pricing rules and their version with the calculation', () => {
    const snap = buildQuoteSnapshot(input());
    expect(snap.pricing.rulesVersion).toBe('abc123def456');
    expect(snap.pricing.settings?.profitMarginPercent).toBe(15);
    expect(snap.pricing.recommendedPrice).toBe(2000);
  });

  it('keeps the internal cost basis, in a block of its own', () => {
    const snap = buildQuoteSnapshot(input());
    expect(snap.internal.cost).toEqual({ fleetCostPerKm: 1.05, total: 1800, costComplete: true });
  });

  it('keeps payment terms unconfigured when nothing was agreed', () => {
    const snap = buildQuoteSnapshot(input());
    expect(snap.terms.paymentTermsDays).toBeNull();
  });

  it('records the VAT treatment and its reason', () => {
    const snap = buildQuoteSnapshot(input());
    expect(snap.price).toMatchObject({
      vatTreatment: 'standard', vatReason: 'standard_rate', vatCountry: 'NL', vatDate: '2026-12-03',
    });
  });

  it('records missing VAT as unconfigured, never as zero', () => {
    const snap = buildQuoteSnapshot(input({
      price: { net: 2000, vat: null, gross: null, vatRate: null, vatTreatment: 'unconfigured', vatReason: 'no_vat_rule_for_country_and_date' },
    }));
    expect(snap.price.vat).toBeNull();
    expect(snap.price.gross).toBeNull();
    expect(snap.price.vatReason).toBe('no_vat_rule_for_country_and_date');
  });

  it('is a JSON-serialisable, complete document snapshot', () => {
    const snap = buildQuoteSnapshot(input());
    expect(snap.schemaVersion).toBe(1);
    expect(snap.quoteNumber).toBe('HC-Q-2026-0001');
    expect(snap.client.companyName).toBe('Acme SRL');
    expect(snap.route.distanceKm).toBe(2100);
    expect(snap.cargo.services).toEqual(['adr', 'night']);
    expect(snap.services).toHaveLength(2);
    expect(JSON.parse(JSON.stringify(snap))).toEqual(expect.objectContaining({ schemaVersion: 1 }));
  });

  it('treats a customer language it does not support as English', () => {
    const snap = buildQuoteSnapshot(input({ language: 'it' }));
    expect(snap.language).toBe('en');
  });
});

describe('quote document', () => {
  it('renders every required field from the snapshot', () => {
    const html = quoteSnapshotHtml(buildQuoteSnapshot(input()));
    // The number is printed once, in the badge; the revision is not printed.
    expect(html.match(/HC-Q-2026-0001/g)?.length).toBe(2); // <title> + badge
    expect(html).not.toContain('v1');
    expect(html).toContain('Acme SRL');
    expect(html).toContain('Bucharest');
    expect(html).toContain('Rotterdam');
    expect(html).toContain('1900.00 EUR');
    expect(html).toContain('2000.00 EUR');
    expect(html).toContain('2380.00 EUR');
    expect(html).toContain('17/12/2026');
    expect(html).toContain('Payment within agreed terms.');
  });

  it('is always the English document, whatever the customer language', () => {
    // The interface keeps its seven languages; the PDF offer is English only.
    const ro = quoteSnapshotHtml(buildQuoteSnapshot(input({ language: 'ro' })));
    const nl = quoteSnapshotHtml(buildQuoteSnapshot(input({ language: 'nl' })));
    const it = quoteSnapshotHtml(buildQuoteSnapshot(input({ language: 'it' })));
    for (const html of [ro, nl, it]) {
      expect(html).toContain('TRANSPORT QUOTATION');
      expect(html).toContain('<html lang="en">');
      expect(html).toContain('Customer details');
    }
    expect(ro).not.toContain('Transportofferte');
  });

  it('shows undetermined VAT instead of a zero amount', () => {
    const snap = buildQuoteSnapshot(input({
      language: 'en',
      price: { net: 2000, vat: null, gross: null, vatRate: null, vatTreatment: 'unconfigured', vatReason: 'no_vat_rule_for_country_and_date' },
    }));
    const html = quoteSnapshotHtml(snap);
    // An unknown VAT gets an explanation, never an "N/A" amount line.
    expect(html).toContain('The applicable VAT could not be determined');
    expect(html).not.toContain('N/A');
    expect(html).toContain('Total (VAT excluded)');
  });

  it('marks reverse charge explicitly', () => {
    const snap = buildQuoteSnapshot(input({
      language: 'en',
      price: { net: 2000, vat: 0, gross: 2000, vatRate: 0, vatTreatment: 'reverse_charge', vatReason: 'reverse_charge' },
    }));
    expect(quoteSnapshotHtml(snap)).toContain('VAT - reverse charge');
    expect(quoteSnapshotHtml(snap)).toContain('reverse charge mechanism');
  });

  it('never prints an internal cost, margin or rule version', () => {
    const html = quoteSnapshotHtml(buildQuoteSnapshot(input()));
    expect(html).not.toContain('1.05');
    expect(html).not.toContain('abc123def456');
    expect(html).not.toContain('profitMarginPercent');
    expect(html).not.toContain('1800');
  });

  it('prints one all-in line when stored lines do not add up to the net price', () => {
    // A version frozen before itemisations were additive: 1105 + 88.40 shown
    // against a 1522 total. The customer sees a consistent single line, the
    // snapshot itself is left untouched.
    const snap = buildQuoteSnapshot(input({
      language: 'en',
      services: [{ key: 'transport', amount: 1105 }, { key: 'fuel_surcharge', amount: 88.4 }],
      price: { net: 1522, vat: null, gross: null, vatRate: null, vatTreatment: 'unconfigured', vatReason: 'vat_not_determined' },
    }));
    const html = quoteSnapshotHtml(snap);
    expect(html).toContain('1522.00 EUR');
    expect(html).not.toContain('1105.00 EUR');
    expect(html).not.toContain('88.40 EUR');
    expect(snap.services).toHaveLength(2);
  });

  it('prints the stored lines when they add up to the net price', () => {
    const snap = buildQuoteSnapshot(input({
      language: 'en',
      services: [{ key: 'transport', amount: 1900 }, { key: 'adr', amount: 100 }],
    }));
    const html = quoteSnapshotHtml(snap);
    expect(html).toContain('1900.00 EUR');
    expect(html).toContain('100.00 EUR');
  });

  it('escapes client-provided text', () => {
    const snap = buildQuoteSnapshot(input({ quote: { ...quote, companyName: '<script>alert(1)</script>' } }));
    const html = quoteSnapshotHtml(snap);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
