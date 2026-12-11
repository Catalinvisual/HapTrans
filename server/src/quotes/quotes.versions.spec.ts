import { QuotesService } from './quotes.service';
import { QuoteStatus } from './quote.entity';

/**
 * Service-level tests for frozen offer versions: numbering, numeric amounts,
 * snapshot immutability, VAT handling, conversion from the accepted version and
 * rendering from the snapshot. No database is involved.
 */
describe('QuotesService offer versions', () => {
  let service: QuotesService;
  let quoteRepo: any;
  let orderRepo: any;
  let ordersService: any;
  let clientsService: any;
  let dataSource: any;
  let manager: any;
  let quotePricing: any;
  let query: jest.Mock;
  let quote: any;

  const makeQuote = (overrides: any = {}) => ({
    id: 'q-1',
    companyName: 'Acme SRL',
    contactPerson: 'Ana',
    email: 'ana@acme.test',
    phone: '+40 700',
    loadingLocation: 'Bucharest',
    unloadingLocation: 'Rotterdam',
    loadingDate: '2026-12-10',
    unloadingDate: '2026-12-12',
    cargoType: 'Pallets',
    cargoWeightKg: '12000',
    numberOfPallets: '12',
    cargoVolumeM3: '18',
    distanceKm: '2100',
    estimatedPrice: null,
    estimatedPriceAmount: 2000,
    status: QuoteStatus.QUOTED,
    ...overrides,
  });

  beforeEach(() => {
    quote = makeQuote();
    quotePricing = { priceQuote: jest.fn(async () => ({ success: false })) };
    query = jest.fn(async (sql: string, params?: any[]) => {
      if (sql.includes('COALESCE(MAX(version)')) return [{ max: 0 }];
      if (sql.includes('INSERT INTO quote_number_seq')) return [{ lastNumber: 7 }];
      if (sql.includes('FROM vat_rules')) {
        return params?.[0] === 'NL' ? [{ rate: 21, reverseCharge: false, deductiblePct: 100 }] : [];
      }
      if (sql.includes('INSERT INTO quote_versions')) return [{ id: 'v-1', version: params?.[1], quoteNumber: params?.[2] }];
      if (sql.includes('FROM quote_versions')) return [];
      return [];
    });

    quoteRepo = {
      findOne: jest.fn(async () => quote),
      update: jest.fn(async (_id: string, patch: any) => { quote = { ...quote, ...patch }; }),
      create: jest.fn((data: any) => data),
      save: jest.fn(async (data: any) => data),
    };
    orderRepo = { findOne: jest.fn(async () => null) };
    ordersService = { create: jest.fn(async (dto: any) => ({ id: 'order-1', client: { id: 'c-1' }, price: dto.price })) };
    clientsService = {
      repo: { findOne: jest.fn(async () => ({ id: 'c-1' })) },
      create: jest.fn(),
      findByEmail: jest.fn(),
    };
    manager = {
      getRepository: jest.fn((entity: any) => (entity?.name === 'QuoteRequest' ? quoteRepo : orderRepo)),
      query: jest.fn(async (sql: string, params?: any[]) => {
        if (sql.includes('netAmount') && sql.includes('accepted')) return [{ netAmount: 2380, totalAmount: 2380 }];
        return [];
      }),
    };
    dataSource = {
      query,
      transaction: jest.fn(async (cb: any) => cb(manager)),
    };

    service = new QuotesService(
      quoteRepo,
      { create: jest.fn(), save: jest.fn(), find: jest.fn() } as any,
      orderRepo,
      { sendQuoteConfirmationEmail: jest.fn() } as any,
      clientsService as any,
      { findByTripNumber: jest.fn(), create: jest.fn(), assignOrders: jest.fn() } as any,
      ordersService as any,
      dataSource as any,
      quotePricing as any,
    );
  });

  const insertParams = () => query.mock.calls.find(([sql]) => String(sql).includes('INSERT INTO quote_versions'))?.[1] as any[];

  describe('createVersion', () => {
    it('numbers the offer HC-Q-YYYY-NNNN and stores numeric amounts', async () => {
      await service.createVersion('q-1', {
        price: { net: 2000 },
        pricing: { rulesVersion: 'rules-v1' },
        issuedAt: '2026-12-03T09:00:00.000Z',
        validityDays: 14,
        services: [{ key: 'transport', amount: 1900 }],
      }, { id: 'u-1', name: 'Dispatcher' });

      const params = insertParams();
      expect(params[2]).toBe('HC-Q-2026-0007');
      expect(params[4]).toBe(2000);
      expect(typeof params[4]).toBe('number');
      const snapshot = JSON.parse(params[13]);
      expect(snapshot.schemaVersion).toBe(1);
      expect(snapshot.price.net).toBe(2000);
      expect(snapshot.terms.paymentTermsDays).toBeNull();
      expect(snapshot.internal.createdBy).toBe('Dispatcher');
    });

    it('edits the latest draft in place instead of creating a revision', async () => {
      query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT status FROM quote_versions')) return [{ status: 'draft' }];
        if (sql.includes('UPDATE quote_versions SET')) return [{ id: 'v-1', version: 1 }];
        if (sql.includes('INSERT INTO quote_versions')) return [{ id: 'v-2', version: 2 }];
        return [];
      });

      const row = await service.updateVersion('q-1', 1, {
        price: { net: 2100 },
        pricing: { rulesVersion: 'rules-v1' },
      }, { id: 'u-1', name: 'Dispatcher' });

      expect(row.version).toBe(1);
      expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO quote_versions'))).toBe(false);
      expect(query.mock.calls.some(([sql]) => String(sql).includes('UPDATE quote_versions SET'))).toBe(true);
    });

    it('refuses to rewrite an accepted version', async () => {
      query.mockImplementation(async (sql: string) => {
        if (sql.includes('SELECT status FROM quote_versions')) return [{ status: 'accepted' }];
        return [];
      });

      await expect(service.updateVersion('q-1', 1, {
        price: { net: 2100 },
        pricing: { rulesVersion: 'rules-v1' },
      })).rejects.toThrow('quote_version_locked');
    });

    it('keeps the rule version and pricing settings with the offer', async () => {
      await service.createVersion('q-1', {
        price: { net: 2000 },
        pricing: {
          rulesVersion: 'sha123456789',
          rulesSource: 'database',
          settings: { profitMarginPercent: 15 },
          breakdown: [{ key: 'transport', amount: 1900 }, { key: 'margin', amount: 300 }],
        },
        cost: { fleetCostPerKm: 1.05 },
      });

      const snapshot = JSON.parse(insertParams()[13]);
      expect(snapshot.pricing.rulesVersion).toBe('sha123456789');
      expect(snapshot.pricing.settings.profitMarginPercent).toBe(15);
      // Only customer-facing lines are printed, and they add up to the price:
      // the transport line absorbs the margin, which is never itemised.
      expect(snapshot.services).toEqual([{ key: 'transport', amount: 2000 }]);
      expect(snapshot.services.reduce((total: number, line: any) => total + line.amount, 0)).toBe(snapshot.price.net);
      expect(snapshot.internal.cost).toEqual({ fleetCostPerKm: 1.05 });
    });

    it('computes VAT from vat_rules when the country is given', async () => {
      await service.createVersion('q-1', { price: { net: 2000 }, pricing: { rulesVersion: 'rules-v1' }, vatCountry: 'NL', vatDate: '2026-12-03' });

      const params = insertParams();
      const snapshot = JSON.parse(params[13]);
      expect(snapshot.price).toMatchObject({
        net: 2000, vat: 420, gross: 2420, vatRate: 21,
        vatTreatment: 'standard', vatReason: 'standard_rate', vatCountry: 'NL',
      });
      expect(params[4]).toBe(2000);
      expect(params[5]).toBe(420);
      expect(params[6]).toBe(2420);
      expect(params[7]).toBe(21);
    });

    it('leaves VAT unconfigured when no rule applies instead of assuming 0', async () => {
      await service.createVersion('q-1', { price: { net: 2000 }, pricing: { rulesVersion: 'rules-v1' }, vatCountry: 'IT' });

      const params = insertParams();
      const snapshot = JSON.parse(params[13]);
      expect(snapshot.price.vat).toBeNull();
      expect(snapshot.price.gross).toBeNull();
      expect(snapshot.price.vatTreatment).toBe('unconfigured');
      expect(snapshot.price.vatReason).toBe('no_vat_rule_for_country_and_date');
      expect(params[8]).toBe('unconfigured');
    });

    it('does not invent payment terms and does not default them to 14 days', async () => {
      await service.createVersion('q-1', {
        price: { net: 2000 },
        pricing: { rulesVersion: 'rules-v1', settings: { quoteValidityDays: 14, paymentTermsDays: null } },
      });
      const snapshot = JSON.parse(insertParams()[13]);
      expect(snapshot.terms.validityDays).toBe(14);
      expect(snapshot.terms.paymentTermsDays).toBeNull();
    });

    it('keeps an explicitly agreed payment term', async () => {
      await service.createVersion('q-1', { price: { net: 2000 }, pricing: { rulesVersion: 'rules-v1' }, paymentTermsDays: 30 });
      expect(JSON.parse(insertParams()[13]).terms.paymentTermsDays).toBe(30);
    });

    it('refuses an official version that did not come from a server calculation', async () => {
      await expect(service.createVersion('q-1', { price: { net: 2000 } }))
        .rejects.toThrow('server_calculation_required');
      expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO quote_versions'))).toBe(false);
    });

    it('journals an explicit manual adjustment of a calculated price', async () => {
      await service.createVersion('q-1', {
        price: { net: 2100 },
        pricing: { rulesVersion: 'rules-v1', recommendedPrice: 2000 },
        adjustment: { baseValue: 2000, newValue: 2100, reason: 'Client agreed to a higher weekend rate' },
      }, { id: 'u-1', name: 'Dispatcher' });

      const snapshot = JSON.parse(insertParams()[13]);
      expect(snapshot.pricing.rulesVersion).toBe('rules-v1');
      expect(snapshot.pricing.recommendedPrice).toBe(2000);
      expect(snapshot.pricing.adjustment).toMatchObject({
        baseValue: 2000,
        newValue: 2100,
        reason: 'Client agreed to a higher weekend rate',
        user: 'Dispatcher',
      });
      expect(typeof snapshot.pricing.adjustment.at).toBe('string');
      expect(snapshot.price.net).toBe(2100);
    });

    it('requires a reason for a manual adjustment', async () => {
      await expect(service.createVersion('q-1', {
        price: { net: 2100 },
        pricing: { rulesVersion: 'rules-v1' },
        adjustment: { baseValue: 2000, newValue: 2100, reason: '  ' },
      })).rejects.toThrow('adjustment_reason_required');
    });

    it('refuses an adjustment that does not match the offered price', async () => {
      await expect(service.createVersion('q-1', {
        price: { net: 2100 },
        pricing: { rulesVersion: 'rules-v1' },
        adjustment: { baseValue: 2000, newValue: 2150, reason: 'Typo in the form' },
      })).rejects.toThrow('adjustment_mismatch');
    });

    it('rejects a version without a numeric price', async () => {
      quote.estimatedPriceAmount = null;
      await expect(service.createVersion('q-1', { price: { net: '€ 2 000' } }))
        .rejects.toThrow('numeric net price');
      expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO quote_versions'))).toBe(false);
    });

    it('keeps the offer number on every revision', async () => {
      quote.quoteNumber = 'HC-Q-2026-0007';
      query.mockImplementation(async (sql: string, params?: any[]) => {
        if (sql.includes('COALESCE(MAX(version)')) return [{ max: 1 }];
        if (sql.includes('INSERT INTO quote_versions')) return [{ id: 'v-2', version: params?.[1] }];
        return [];
      });
      await service.createVersion('q-1', { price: { net: 2100 }, pricing: { rulesVersion: 'rules-v1' } });
      expect(insertParams()[1]).toBe(2);
      expect(insertParams()[2]).toBe('HC-Q-2026-0007');
      // The revision reuses the offer number: no number is taken from the year.
      expect(query.mock.calls.some(([sql]) => String(sql).includes('INSERT INTO quote_number_seq'))).toBe(false);
    });
  });

  describe('calculateOffer', () => {
    const priced = {
      success: true, net: 2000, currency: 'EUR',
      minEstimate: 2000, maxEstimate: 2200,
      rulesVersion: 'rules-v1', rulesSource: 'database',
      settings: { quoteValidityDays: 14, paymentTermsDays: null, profitMarginPercent: 15 },
      breakdown: [{ key: 'transport', amount: 1900 }, { key: 'adr', amount: 100 }],
      services: [{ key: 'transport', amount: 1900 }, { key: 'adr', amount: 100 }],
      unconfigured: [], disabled: [],
    };

    it('prices the request and returns a frozen-version payload', async () => {
      quote = makeQuote({ distanceKm: '2100' });
      quoteRepo.findOne.mockResolvedValue(quote);
      quotePricing.priceQuote.mockResolvedValue(priced);

      const result: any = await service.calculateOffer('q-1', { vatCountry: 'NL', language: 'nl' });

      expect(result.success).toBe(true);
      expect(result.net).toBe(2000);
      expect(result.rulesVersion).toBe('rules-v1');
      expect(result.vat).toMatchObject({ vat: 420, gross: 2420, rate: 21, treatment: 'standard', country: 'NL' });
      expect(result.versionPayload).toMatchObject({
        price: { net: 2000 },
        currency: 'EUR',
        validityDays: 14,
        paymentTermsDays: null,
        language: 'nl',
        vatCountry: 'NL',
      });
      expect(result.versionPayload.pricing.rulesVersion).toBe('rules-v1');
      expect(result.versionPayload.pricing.settings.profitMarginPercent).toBe(15);
      expect(result.versionPayload.services.reduce((s: number, l: any) => s + l.amount, 0)).toBe(2000);
    });

    it('leaves VAT unconfigured when the country has no rule', async () => {
      quote = makeQuote({ distanceKm: '2100' });
      quoteRepo.findOne.mockResolvedValue(quote);
      quotePricing.priceQuote.mockResolvedValue(priced);

      const result: any = await service.calculateOffer('q-1', { vatCountry: 'IT' });

      expect(result.vat).toMatchObject({ vat: null, gross: null, rate: null, treatment: 'unconfigured' });
      expect(result.vat.reason).toBe('no_vat_rule_for_country_and_date');
      expect(result.versionPayload.vatCountry).toBeNull();
    });

    it('does not price a request without a distance', async () => {
      quote = makeQuote({ distanceKm: null });
      quoteRepo.findOne.mockResolvedValue(quote);
      const result: any = await service.calculateOffer('q-1');
      expect(result).toEqual({ success: false, error: 'distance_required' });
      expect(quotePricing.priceQuote).not.toHaveBeenCalled();
    });
  });

  describe('accepting a version', () => {
    it('marks one version accepted and supersedes the others', async () => {
      query.mockImplementation(async (sql: string) => {
        if (sql.includes("SET status = 'accepted'")) return [{ id: 'v-1', version: 1, status: 'accepted' }];
        return [];
      });

      const accepted = await service.acceptVersion('q-1', 1, { name: 'Client' });

      expect(accepted.status).toBe('accepted');
      const supersede = query.mock.calls.find(([sql]) => String(sql).includes("status = 'superseded'"));
      expect(supersede).toBeDefined();
      expect(quote.status).toBe(QuoteStatus.ACCEPTED);
    });

    it('reports a missing version', async () => {
      query.mockImplementation(async () => []);
      await expect(service.acceptVersion('q-1', 9)).rejects.toThrow('Quote version not found');
    });
  });

  describe('converting to an order', () => {
    it('uses the accepted version net price instead of recalculating', async () => {
      await service.convertToOrder('q-1');

      expect(ordersService.create).toHaveBeenCalledTimes(1);
      const dto = ordersService.create.mock.calls[0][0];
      expect(dto.price).toBe(2380);
      expect(dto.price).not.toBe(quote.estimatedPriceAmount);
    });

    it('never inherits the value the client typed into the website form', async () => {
      // No accepted version and no server-calculated estimate: the client's own
      // estimate must not become the order price.
      manager.query.mockResolvedValue([]);
      quote.estimatedPriceAmount = null;
      quote.clientEstimateAmount = 2000;

      await service.convertToOrder('q-1');

      expect(ordersService.create.mock.calls[0][0].price).toBeUndefined();
    });

    it('falls back to a server-calculated estimate when no version was accepted', async () => {
      manager.query.mockResolvedValue([]);
      quote.estimatedPriceAmount = 2000;
      await service.convertToOrder('q-1');
      expect(ordersService.create.mock.calls[0][0].price).toBe(2000);
    });
  });

  describe('create', () => {
    it('keeps the client estimate apart from the server price', async () => {
      await service.create({
        companyName: 'Acme',
        email: 'ana@acme.test',
        estimatedPrice: '€250 – €260',
        clientEstimateAmount: '250',
        clientEstimateMin: '250,00',
        clientEstimateMax: 260,
        quoteLanguage: 'ro-RO',
      } as any);

      const saved = quoteRepo.create.mock.calls[0][0];
      // A formatted range is never stored as a price.
      expect(saved.estimatedPrice).toBeNull();
      // The visitor's numbers are kept as an estimate, clearly labelled.
      expect(saved.clientEstimateAmount).toBe(250);
      expect(saved.clientEstimateMin).toBe(250);
      expect(saved.clientEstimateMax).toBe(260);
      expect(saved.estimateSource).toBe('client');
      // Nothing claims to be a calculated price.
      expect(saved.estimatedPriceAmount).toBeNull();
      expect(saved.estimatedPriceMin).toBeNull();
      expect(saved.estimatedPriceMax).toBeNull();
      expect(saved.quoteLanguage).toBe('ro');
    });

    it('treats a legacy numeric field from the public form as a client estimate', async () => {
      await service.create({
        companyName: 'Acme',
        email: 'ana@acme.test',
        estimatedPriceAmount: '310',
      } as any);

      const saved = quoteRepo.create.mock.calls[0][0];
      expect(saved.clientEstimateAmount).toBe(310);
      expect(saved.estimatedPriceAmount).toBeNull();
    });

    it('prices the request on the server and never trusts the client figure', async () => {
      quote = makeQuote({ distanceKm: '2100', clientEstimateAmount: 1 });
      quoteRepo.findOne.mockResolvedValue(quote);
      quotePricing.priceQuote.mockResolvedValue({
        success: true, net: 2000, minEstimate: 2000, maxEstimate: 2200,
        currency: 'EUR', rulesVersion: 'rules-v1', rulesSource: 'database',
      });

      await service.create({
        companyName: 'Acme',
        email: 'ana@acme.test',
        distanceKm: '2100',
        cargoWeightKg: '12000',
        numberOfPallets: '12',
        clientEstimateAmount: '1',
      } as any);

      const saved = quoteRepo.create.mock.calls[0][0];
      expect(quotePricing.priceQuote).toHaveBeenCalledWith(2100, expect.objectContaining({ weightKg: '12000', pallets: '12' }), null);
      expect(saved.estimatedPriceAmount).toBe(2000);
      expect(saved.estimatedPriceMin).toBe(2000);
      expect(saved.estimatedPriceMax).toBe(2200);
      expect(saved.priceSource).toBe('server');
      expect(saved.priceRulesVersion).toBe('rules-v1');
      // The visitor's number stays an estimate, never the price.
      expect(saved.clientEstimateAmount).toBe(1);
    });

    it('keeps the lead when pricing fails, without inventing a price', async () => {
      quotePricing.priceQuote.mockResolvedValue({ success: false, error: 'pricing_rules_incomplete' });

      await service.create({
        companyName: 'Acme', email: 'ana@acme.test', distanceKm: '2100', clientEstimateAmount: '310',
      } as any);

      const saved = quoteRepo.create.mock.calls[0][0];
      expect(saved.estimatedPriceAmount).toBeNull();
      expect(saved.priceSource).toBeNull();
      expect(saved.clientEstimateAmount).toBe(310);
    });

    it('stores no estimate when the form sent none', async () => {
      await service.create({ companyName: 'Acme', email: 'ana@acme.test' } as any);
      const saved = quoteRepo.create.mock.calls[0][0];
      expect(saved.estimateSource).toBeNull();
      expect(saved.clientEstimateAmount).toBeNull();
    });
  });

  describe('printing', () => {
    it('renders the PDF from the stored snapshot', async () => {
      const snapshot = {
        schemaVersion: 1,
        quoteNumber: 'HC-Q-2026-0003',
        version: 2,
        language: 'nl',
        currency: 'EUR',
        issuedAt: '2026-12-03T09:00:00.000Z',
        client: { companyName: 'Acme SRL', contactPerson: 'Ana', email: 'a@b.c', phone: '1' },
        route: { from: 'Bucharest', to: 'Rotterdam', loadingDate: '2026-12-10', unloadingDate: '2026-12-12', distanceKm: 2100 },
        cargo: { type: 'Pallets', weightKg: 12000, pallets: 12, volumeM3: 18, services: ['adr'] },
        services: [{ key: 'transport', amount: 1900 }, { key: 'adr', amount: 100 }],
        price: { net: 2000, vat: 380, gross: 2380, vatRate: 19, vatTreatment: 'standard', vatReason: 'standard_rate' },
        terms: { validUntil: '2026-12-17', validityDays: 14, paymentTermsDays: 30, note: 'Net 30' },
        pricing: { rulesVersion: 'r1', rulesSource: 'database', settings: {}, breakdown: [], recommendedPrice: 2000 },
        internal: { cost: { total: 1800 }, createdBy: 'Dispatcher' },
      };
      query.mockImplementation(async () => [{ version: 2, snapshot, currency: 'EUR', createdAt: '2026-12-03' }]);

      const html = await service.versionHtml('q-1', 2);

      expect(html).toContain('HC-Q-2026-0003');
      expect(html).toContain('TRANSPORT QUOTATION');
      expect(html).toContain('2380.00 EUR');
      expect(html).toContain('Net 30');
      expect(html).not.toContain('1800');
    });

    it('lifts a legacy version into the current shape with VAT undetermined', async () => {
      query.mockImplementation(async () => [{
        version: 1,
        totalAmount: 1500,
        netAmount: 1500,
        currency: 'EUR',
        createdAt: '2025-06-01T00:00:00.000Z',
        validUntil: '2025-06-15',
        snapshot: { quote: { companyName: 'Old SRL', loadingLocation: 'A', unloadingLocation: 'B' }, breakdown: [{ key: 'transport', amount: 1500 }], terms: 'Old terms' },
        qCompanyName: 'Old SRL',
        qLoadingLocation: 'A',
        qUnloadingLocation: 'B',
      }]);

      const html = await service.versionHtml('q-1', 1);

      expect(html).toContain('Old SRL');
      // An undetermined VAT is explained in words; the amount line is not
      // printed as "N/A".
      expect(html).toContain('Total (VAT excluded)');
      expect(html).not.toContain('>N/A<');
      expect(html).toContain('1500.00 EUR');
    });

    it('names the file after the offer number, its issue date and the client', async () => {
      query.mockImplementation(async () => [{
        quoteNumber: 'HC-Q-2026-0003',
        createdAt: '2026-12-03T09:00:00.000Z',
        issuedAt: '2026-12-03T09:00:00.000Z',
        companyName: 'Acme SRL',
      }]);
      await expect(service.versionFileName('q-1', 2))
        .resolves.toBe('Oferta - HC-Q-2026-0003 v2 - 2026-12-03 - Acme SRL.pdf');
      await expect(service.versionFileName('q-1', 1))
        .resolves.toBe('Oferta - HC-Q-2026-0003 - 2026-12-03 - Acme SRL.pdf');
    });
  });
});
