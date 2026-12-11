import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, IsNull, Repository } from 'typeorm';
import { QuoteRequest, QuoteStatus } from './quote.entity';
import { Order } from '../orders/order.entity';
import { ResendService } from '../email/resend.service';
import { QuoteReply } from './quote-reply.entity';
import { ClientsService } from '../clients/clients.service';
import { TripsService } from '../trips/trips.service';
import { OrdersService } from '../orders/orders.service';
import { nanoid } from 'nanoid';
import { vatBreakdown } from '../finance/rates';
import { customerServiceLines } from '../pricing/public-quote';
import { QuotePricingService } from '../pricing/quote-pricing.service';
import {
  buildQuoteSnapshot,
  formatQuoteNumber,
  QuoteDocumentCompany,
  quoteNumberYear,
  quotePdfFileName,
  quoteSnapshotHtml,
  resolveQuoteLanguage,
} from './quote-version.logic';

@Injectable()
export class QuotesService {
  constructor(
    @InjectRepository(QuoteRequest)
    private repo: Repository<QuoteRequest>,
    @InjectRepository(QuoteReply)
    private replyRepo: Repository<QuoteReply>,
    @InjectRepository(Order)
    private orderRepo: Repository<Order>,
    private resendService: ResendService,
    private clientsService: ClientsService,
    private tripsService: TripsService,
    private ordersService: OrdersService,
    private dataSource: DataSource,
    private quotePricing: QuotePricingService,
  ) {}

  async findAll(companyId?: string | null) {
    const quotes = await this.repo.find({
      where: companyId ? { companyId } : { companyId: IsNull() },
      order: { createdAt: 'DESC' },
      relations: ['replies'],
    });
    await this.assignMissingQuoteNumbers(quotes);
    return quotes;
  }

  /**
   * A company only sees its own quote requests. Legacy rows without a company
   * belong to the default company. Another company's quote is reported as not
   * found, so its existence is not leaked.
   */
  async assertCompanyAccess(id: string, companyId?: string | null): Promise<void> {
    // A malformed id is not an existing quote: reject it before touching SQL.
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(id))) {
      throw new NotFoundException('Quote not found');
    }
    const rows: any[] = await this.dataSource.query(
      `SELECT "companyId" FROM quote_requests WHERE id = $1::uuid`, [id],
    );
    if (!rows.length) throw new NotFoundException('Quote not found');
    const owner = rows[0].companyId || null;
    const mine = companyId || null;
    if (owner !== mine) throw new NotFoundException('Quote not found');
  }

  async create(data: Partial<QuoteRequest>, options: { notifyClient?: boolean } = {}) {
    // Estimates are stored as numbers. A formatted price string ("€250 – €260")
    // is never persisted: it is dropped, and the numeric fields carry the value.
    const numeric = (value: any): number | null => {
      if (value === null || value === undefined || value === '') return null;
      const n = Number(String(value).replace(',', '.'));
      return Number.isFinite(n) ? n : null;
    };
    const raw = data as any;
    // Ownership is set by the authenticated route, never by the request body.
    data.companyId = (data as any).companyId || null;

    // Anything arriving on the public form is a client estimate, never a price.
    // It goes to the `clientEstimate*` columns and can never be inherited by an
    // order; `estimatedPrice*` is reserved for a trusted server calculation.
    const clientAmount = numeric(raw.clientEstimateAmount ?? raw.estimatedPriceAmount);
    const clientMin = numeric(raw.clientEstimateMin ?? raw.estimatedPriceMin);
    const clientMax = numeric(raw.clientEstimateMax ?? raw.estimatedPriceMax);
    raw.clientEstimateAmount = clientAmount;
    raw.clientEstimateMin = clientMin;
    raw.clientEstimateMax = clientMax;
    raw.estimateSource = clientAmount === null && clientMin === null && clientMax === null ? null : 'client';
    raw.estimatedPriceAmount = null;
    raw.estimatedPriceMin = null;
    raw.estimatedPriceMax = null;

    const legacyEstimate = String(raw.estimatedPrice ?? '').trim();
    raw.estimatedPrice = /^\d+([.,]\d+)?$/.test(legacyEstimate) ? legacyEstimate.replace(',', '.') : null;
    if (raw.quoteLanguage) raw.quoteLanguage = resolveQuoteLanguage(raw.quoteLanguage);

    // The authoritative estimate is priced here, on the server, with the same
    // engine and rules as every other flow. A distance is required; without it
    // there is simply no server price yet (and never a trusted one from the
    // browser).
    raw.priceSource = null;
    raw.priceRulesVersion = null;
    if (this.quotePricing && Number(raw.distanceKm) > 0) {
      try {
        const priced = await this.quotePricing.priceQuote(Number(raw.distanceKm), {
          weightKg: raw.cargoWeightKg,
          pallets: raw.numberOfPallets,
          transportMode: raw.truckType,
          adr: raw.adrSurcharge,
          frigo: raw.frigoSurcharge,
          urgent: raw.urgentSurcharge || raw.isUrgent,
          tailLift: raw.tailLiftSurcharge,
          night: raw.nightSurcharge,
          weekend: raw.weekendSurcharge,
          holiday: raw.holidaySurcharge,
        }, raw.companyId ?? null);
        if (priced.success && priced.net !== undefined) {
          raw.estimatedPriceAmount = priced.net;
          raw.estimatedPriceMin = priced.minEstimate ?? null;
          raw.estimatedPriceMax = priced.maxEstimate ?? null;
          raw.priceSource = 'server';
          raw.priceRulesVersion = priced.rulesVersion ?? null;
        }
      } catch {
        // A pricing failure must not block the lead: it stays without a
        // server price, which the dispatcher can calculate later in the TMS.
      }
    }

    // Every quote gets its readable offer number immediately, so the
    // dispatcher can quote it to the client before the first PDF exists. A
    // numbering failure must never lose the lead.
    try {
      (data as any).quoteNumber = await this.nextQuoteNumber(new Date());
    } catch {
      (data as any).quoteNumber = null;
    }

    const quote = this.repo.create(data);
    const saved = await this.repo.save(quote);
    
    // Send confirmation email (public form only; a dispatcher-created request
    // must not mail the client an unrequested confirmation).
    if (options.notifyClient !== false && saved.email && saved.companyName) {
      await this.resendService.sendQuoteConfirmationEmail(saved.email, saved.companyName, (data as any).company);
    }
    
    return saved;
  }

  /**
   * Deletes one offer with everything that belongs to it. The dispatcher asks
   * for this on purpose; there is no soft delete, so the caller confirms first.
   */
  async remove(id: string) {
    return this.dataSource.transaction(async (manager) => {
      await manager.query(`DELETE FROM quote_versions WHERE "quoteRequestId" = $1`, [id]);
      await manager.query(`DELETE FROM quote_replies WHERE "quoteRequestId" = $1`, [id]);
      await manager.query(`DELETE FROM quote_requests WHERE id = $1`, [id]);
      return { deleted: true, id };
    });
  }

  async updateStatus(id: string, status: any) {
    await this.repo.update(id, { status });
    return this.repo.findOne({ where: { id }, relations: ['replies'] });
  }

  async replyToQuote(id: string, replyData: Partial<QuoteReply>) {
    const quote = await this.repo.findOne({ where: { id } });
    if (!quote) throw new Error('Quote not found');

    const reply = this.replyRepo.create({
      ...replyData,
      quoteRequestId: id,
    });
    const savedReply = await this.replyRepo.save(reply);

    // Send the email
    if (quote.email && quote.companyName) {
      await this.resendService.sendQuoteReplyEmail(quote.email, quote.companyName, savedReply, (replyData as any).company);
    }

    // Update status to quoted
    await this.updateStatus(id, 'quoted');

    return savedReply;
  }

  async convertToTrip(id: string) {
    const quote = await this.repo.findOne({ where: { id } });
    if (!quote) throw new NotFoundException('Quote not found');

    // Convert the quote into a full order (client, stops, cargo) first. This
    // call is itself atomic/idempotent, so retries reuse the same order.
    const order = await this.convertToOrder(id);
    if (!order) throw new NotFoundException('Order conversion failed');

    // Serialize the trip phase on the quote row. Concurrent requests for the
    // same quote queue here; the first creates the trip, the rest reuse it.
    return this.dataSource.transaction(async (manager) => {
      const quoteRepo = manager.getRepository(QuoteRequest);
      const locked = await quoteRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!locked) throw new NotFoundException('Quote not found');

      // Deterministic trip number + unique constraint is the second guard:
      // even if this lock is not honoured, a retry reuses the existing trip.
      const tripReference = `QT-${quote.id}`;
      let trip = await this.tripsService.findByTripNumber(tripReference);

      if (!trip) {
        try {
          trip = await this.tripsService.create({
            referenceNumber: tripReference,
            notes: `Converted from Quote Request ${quote.id.slice(0, 8)}.\nWeight: ${quote.cargoWeightKg || 'N/A'}, Pallets: ${quote.numberOfPallets || 'N/A'}\nNotes: ${quote.notes || ''}`,
            plannedDeparture: quote.loadingDate ? new Date(`${quote.loadingDate}T${quote.loadingTime || '08:00'}`) : null,
            plannedArrival: quote.unloadingDate ? new Date(`${quote.unloadingDate}T${quote.unloadingTime || '18:00'}`) : null,
          });
        } catch (error) {
          // Unique tripNumber conflict: another request won the race.
          trip = await this.tripsService.findByTripNumber(tripReference);
          if (!trip) throw error;
        }
      }

      // assignOrders is idempotent, so recovery after a crash between trip
      // creation and assignment also works.
      await this.tripsService.assignOrders(trip.id, [order.id]);

      await quoteRepo.update(id, { status: QuoteStatus.ACCEPTED });

      return { tripId: trip.id, orderId: order.id, clientId: (order as any).client?.id };
    });
  }

  /**
   * Converts a quote request into a full Order (client find-or-create, stops, cargo).
   * Price is taken from the quote's estimated price when available.
   */
  async convertToOrder(id: string) {
    // Everything runs in a single transaction with a row lock on the quote:
    // - concurrent requests serialize on the lock, so only the first creates
    //   an order; the rest reuse it (idempotent retries / double clicks);
    // - if order creation fails, quote status and the order are rolled back
    //   together, so a subsequent attempt can safely recover;
    // - a quote already marked "accepted" but without an order (e.g. crashed
    //   previous attempt) is recovered by creating the missing order.
    return this.dataSource.transaction(async (manager) => {
      const quoteRepo = manager.getRepository(QuoteRequest);
      const orderRepo = manager.getRepository(Order);

      const quote = await quoteRepo.findOne({
        where: { id },
        lock: { mode: 'pessimistic_write' },
      });
      if (!quote) throw new NotFoundException('Quote not found');

      const customerReference = `QUOTE-${quote.id.slice(0, 8)}`;

      const existingOrder = await orderRepo.findOne({ where: { customerReference } });
      if (existingOrder) {
        if (quote.status !== QuoteStatus.ACCEPTED) {
          await quoteRepo.update(id, { status: QuoteStatus.ACCEPTED });
        }
        return existingOrder;
      }

      const order = await this.createOrderFromQuote(quote, customerReference, manager);
      await quoteRepo.update(id, { status: QuoteStatus.ACCEPTED });
      return order;
    });
  }

  private async createOrderFromQuote(quote: QuoteRequest, customerReference: string, manager?: EntityManager) {
    // Find or create client
    let client: any = null;
    if (quote.companyName) {
      client = await this.clientsService.repo.findOne({ where: { name: quote.companyName } });
    } else if (quote.email) {
      client = await this.clientsService.findByEmail(quote.email);
    }
    
    if (!client) {
      const clientDto = {
        name: quote.companyName || 'Client from Quote',
        contactName: quote.contactPerson,
        contactEmail: quote.email,
        phone: quote.phone,
        address: quote.loadingLocation || '',
      };
      client = await this.clientsService.create(clientDto as any, null);
    }

    // Helper to parse DD/MM/YYYY to YYYY-MM-DD
    const parseDate = (d: string) => {
      if (!d) return null;
      if (d.includes('/')) {
        const parts = d.split('/');
        if (parts.length === 3) {
          // Assuming DD/MM/YYYY
          return `${parts[2]}-${parts[1]}-${parts[0]}`;
        }
      }
      return d;
    };

    const eqReqs: string[] = [];
    if (quote.adrSurcharge) eqReqs.push('adr');
    if (quote.frigoSurcharge || (quote.truckType && quote.truckType.toLowerCase().includes('frigo')) || quote.temperatureRequired) eqReqs.push('frigo');
    if (quote.urgentSurcharge || quote.isUrgent) eqReqs.push('urgent');
    if (quote.tailLiftSurcharge) eqReqs.push('tail_lift');

    // The accepted version is the source of truth: its frozen net price is
    // copied into the order instead of pricing the trip again. Only when no
    // version was accepted do we fall back to a server-calculated estimate —
    // never to the value the visitor typed into the website form.
    const acceptedNet = await this.acceptedNetPrice(quote.id, manager);
    const estimateNet = quote.estimatedPriceAmount === null || quote.estimatedPriceAmount === undefined
      ? null
      : Number(quote.estimatedPriceAmount);
    const orderPrice = acceptedNet ?? (Number.isFinite(estimateNet as number) ? estimateNet : null);

    const order = await this.ordersService.create({
      clientId: client.id,
      customerReference,
      transportType: 'ftl',
      priority: (quote.urgentSurcharge || quote.isUrgent) ? 'critical' : 'normal',
      equipmentRequirements: eqReqs,
      price: orderPrice === null ? undefined : orderPrice,
      currency: 'EUR',
      notes: quote.notes || null,
      stops: [
        {
          type: 'pickup',
          sequence: 1,
          address: quote.loadingLocation || '',
          companyName: quote.companyName || null,
          dateFrom: parseDate(quote.loadingDate) || null,
          timeFrom: quote.loadingTime || null,
        },
        {
          type: 'dropoff',
          sequence: 2,
          address: quote.unloadingLocation || '',
          companyName: null,
          dateFrom: parseDate(quote.unloadingDate) || null,
          timeFrom: quote.unloadingTime || null,
        },
      ],
      cargoItems: [
        {
          description: quote.cargoType || 'Cargo',
          quantity: quote.numberOfPallets ? Number(quote.numberOfPallets) : 1,
          unit: 'pallet',
          weightKg: quote.cargoWeightKg ? Number(quote.cargoWeightKg) : undefined,
          volumeCbm: quote.cargoVolumeM3 ? Number(quote.cargoVolumeM3) : undefined,
        },
      ],
    }, undefined, manager);

    return order;
  }

  /** Net price of the accepted version, if the customer accepted one. */
  private async acceptedNetPrice(quoteId: string, manager?: EntityManager): Promise<number | null> {
    const runner: any = manager || this.dataSource;
    const rows: any[] = await runner.query(
      `SELECT "netAmount"::float AS "netAmount", "totalAmount"::float AS "totalAmount"
       FROM quote_versions
       WHERE "quoteRequestId" = $1 AND status = 'accepted'
       ORDER BY version DESC LIMIT 1`, [quoteId],
    );
    const value = rows?.[0]?.netAmount ?? rows?.[0]?.totalAmount;
    const net = Number(value);
    return Number.isFinite(net) && net > 0 ? net : null;
  }

  // ------------------------------------------------------------- versions

  /**
   * Next free number of the year, atomically. `HC-Q-YYYY-NNNN` is unique across
   * the whole system, so a gap-free per-year sequence is kept in its own table.
   */
  private async nextQuoteNumber(now: Date = new Date()): Promise<string> {
    const year = quoteNumberYear(now);
    const rows: any[] = await this.dataSource.query(
      `INSERT INTO quote_number_seq ("year", "lastNumber") VALUES ($1, 1)
       ON CONFLICT ("year") DO UPDATE SET "lastNumber" = quote_number_seq."lastNumber" + 1
       RETURNING "lastNumber"`, [year],
    );
    return formatQuoteNumber(year, Number(rows?.[0]?.lastNumber) || 1);
  }

  /**
   * Quotes that arrived before numbering existed get their number the first
   * time they are read. Idempotent: a row that already has one is untouched.
   */
  private async assignMissingQuoteNumbers(rows: QuoteRequest[]): Promise<void> {
    for (const row of rows) {
      if ((row as any).quoteNumber) continue;
      try {
        const quoteNumber = await this.nextQuoteNumber(new Date());
        await this.dataSource.query(
          `UPDATE quote_requests SET "quoteNumber" = $2 WHERE id = $1 AND "quoteNumber" IS NULL`,
          [row.id, quoteNumber],
        );
        (row as any).quoteNumber = quoteNumber;
      } catch {
        // Reading a lead never depends on its number.
      }
    }
  }

  /**
   * The dated VAT rule for a country, exactly like `vat_rules` is meant to be
   * read. A missing rule is reported, never turned into 0%.
   */
  private async vatRuleFor(country: string | null, date: string): Promise<{ rule: any | null; reason: string }> {
    if (!country) return { rule: null, reason: 'vat_country_missing' };
    const rows: any[] = await this.dataSource.query(
      `SELECT rate::float AS rate, "reverseCharge", "deductiblePct"::float AS "deductiblePct"
       FROM vat_rules
       WHERE country = $1 AND "operationType" = $2 AND "validFrom" <= $3::date
         AND ("validTo" IS NULL OR "validTo" >= $3::date)
       ORDER BY "validFrom" DESC LIMIT 1`,
      [String(country).toUpperCase(), 'transport', date],
    );
    return rows.length
      ? { rule: rows[0], reason: 'vat_rule_found' }
      : { rule: null, reason: 'no_vat_rule_for_country_and_date' };
  }

  async listVersions(id: string) {
    return this.dataSource.query(
      `SELECT id, version, "quoteNumber", "totalAmount"::float AS "totalAmount",
              "netAmount"::float AS "netAmount", "vatAmount"::float AS "vatAmount",
              "grossAmount"::float AS "grossAmount", "vatTreatment", "rulesVersion",
              language, currency, "validUntil", status, "createdByName", "createdAt",
              snapshot->'services' AS services,
              snapshot->'price'->>'vatCountry' AS "vatCountry"
       FROM quote_versions WHERE "quoteRequestId" = $1 ORDER BY version DESC`,
      [id],
    );
  }

  /**
   * Freezes a calculation as a numbered, immutable version.
   *
   * The caller sends the numbers it wants frozen (net price, services, VAT
   * country/date, cost basis). The service never recomputes a price here: it
   * stores what was offered, together with the pricing-rule version and the
   * settings that produced it, so the offer can be reproduced and audited
   * years later even after the rules change.
   */
  async createVersion(id: string, body: any, user?: any) {
    const quote = await this.repo.findOne({ where: { id } });
    if (!quote) throw new NotFoundException('Quote not found');

    const [{ max }] = await this.dataSource.query(
      `SELECT COALESCE(MAX(version), 0)::int AS max FROM quote_versions WHERE "quoteRequestId" = $1`, [id],
    );
    return this.saveVersion(quote, Number(max) + 1, body, user, false);
  }

  /**
   * Edits the latest draft version in place. A dispatcher can change the price
   * or the terms of the existing offer and print a new PDF without piling up
   * revisions. An accepted version is history and is never rewritten.
   */
  async updateVersion(id: string, version: number, body: any, user?: any) {
    const quote = await this.repo.findOne({ where: { id } });
    if (!quote) throw new NotFoundException('Quote not found');

    const rows: any[] = await this.dataSource.query(
      `SELECT status FROM quote_versions WHERE "quoteRequestId" = $1 AND version = $2`,
      [id, version],
    );
    if (!rows.length) throw new NotFoundException('Quote version not found');
    if (String(rows[0].status) !== 'draft') throw new BadRequestException('quote_version_locked');

    return this.saveVersion(quote, version, body, user, true);
  }

  private async saveVersion(quote: QuoteRequest, version: number, body: any, user: any, update: boolean) {
    const id = quote.id;
    const issuedAt = body?.issuedAt ? new Date(body.issuedAt) : new Date();
    const currency = String(body?.currency || 'EUR').toUpperCase();

    const net = body?.price?.net !== undefined && body?.price?.net !== null && body?.price?.net !== ''
      ? Number(body.price.net)
      : (body?.totalAmount !== undefined && body?.totalAmount !== null && body?.totalAmount !== ''
        ? Number(body.totalAmount)
        : (quote.estimatedPriceAmount !== null && quote.estimatedPriceAmount !== undefined
          ? Number(quote.estimatedPriceAmount)
          : null));
    if (net === null || !Number.isFinite(net)) {
      throw new BadRequestException('A quote version needs a numeric net price');
    }

    // An official version always starts from a server calculation: the rules
    // version proves it. A dispatcher may deviate from that price, but only as
    // an explicit, reasoned adjustment that is journaled in the snapshot.
    const rulesVersion = body?.pricing?.rulesVersion ? String(body.pricing.rulesVersion).trim() : '';
    if (!rulesVersion) {
      throw new BadRequestException('server_calculation_required');
    }
    let adjustment = null;
    if (body?.adjustment) {
      const base = Number(body.adjustment.baseValue);
      const next = Number(body.adjustment.newValue);
      const reason = String(body.adjustment.reason || '').trim();
      if (!Number.isFinite(base) || !Number.isFinite(next)) {
        throw new BadRequestException('adjustment_values_invalid');
      }
      if (reason.length < 3) {
        throw new BadRequestException('adjustment_reason_required');
      }
      if (Math.abs(next - net) > 0.005) {
        throw new BadRequestException('adjustment_mismatch');
      }
      adjustment = {
        baseValue: base,
        newValue: next,
        reason,
        user: user?.name || user?.email || null,
        at: issuedAt.toISOString(),
      };
    }

    const vatDate = String(body?.vatDate || issuedAt.toISOString()).slice(0, 10);
    let vatRule: any | null = null;
    let vatReason = 'vat_not_determined';
    if (body?.vatRule && typeof body.vatRule === 'object') {
      vatRule = body.vatRule;
      vatReason = 'vat_rule_supplied';
    } else if (body?.vatCountry) {
      const found = await this.vatRuleFor(String(body.vatCountry), vatDate);
      vatRule = found.rule;
      vatReason = found.reason;
    }
    const vat = vatBreakdown(net, vatRule, 'net');
    const vatTreatment = !vatRule
      ? 'unconfigured'
      : vatRule.reverseCharge ? 'reverse_charge' : 'standard';

    const language = resolveQuoteLanguage(body?.language ?? (quote as any).quoteLanguage);
    // Every revision keeps the number of the offer it belongs to: the customer
    // quotes one number, and the version (`v2`) marks the revision.
    let quoteNumber = (quote as any).quoteNumber ? String((quote as any).quoteNumber) : '';
    if (!quoteNumber) {
      quoteNumber = await this.nextQuoteNumber(issuedAt);
      await this.dataSource.query(
        `UPDATE quote_requests SET "quoteNumber" = $2 WHERE id = $1`, [id, quoteNumber],
      );
      (quote as any).quoteNumber = quoteNumber;
    }

    const pricingSettings = body?.pricing?.settings ?? null;
    // The printed itemisation must add up to the price: transport absorbs the
    // margin and any floor, surcharges stay separate. A caller that supplies
    // its own lines is trusted to have done the same.
    const services = Array.isArray(body?.pricing?.breakdown)
      ? customerServiceLines(body.pricing.breakdown, net)
      : (Array.isArray(body?.services) ? body.services : []);

    const snapshot = buildQuoteSnapshot({
      quote,
      version,
      quoteNumber,
      language,
      currency,
      issuedAt,
      validUntil: body?.validUntil || null,
      validityDays: body?.validityDays ?? pricingSettings?.quoteValidityDays ?? null,
      // Payment terms are only recorded when they were agreed; there is no
      // universal default, so an unconfigured rule stays null.
      paymentTermsDays: body?.paymentTermsDays ?? pricingSettings?.paymentTermsDays ?? null,
      services,
      // Additive document facts, recorded when they exist. Nothing is invented:
      // a missing address simply does not appear on the offer.
      clientAddress: body?.clientAddress ?? null,
      clientVatNumber: body?.clientVatNumber ?? null,
      loadingTime: body?.loadingTime ?? quote.loadingTime ?? null,
      unloadingTime: body?.unloadingTime ?? quote.unloadingTime ?? null,
      transportMode: body?.transportMode ?? quote.truckType ?? null,
      loadingMeters: body?.loadingMeters ?? null,
      pickup: body?.pickup ?? null,
      delivery: body?.delivery ?? null,
      author: { id: user?.id ?? null, name: user?.name || user?.email || null },
      pricing: {
        rulesVersion: body?.pricing?.rulesVersion ?? null,
        rulesSource: body?.pricing?.rulesSource ?? null,
        settings: pricingSettings,
        breakdown: Array.isArray(body?.pricing?.breakdown) ? body.pricing.breakdown : null,
        recommendedPrice: body?.pricing?.recommendedPrice ?? net,
        adjustment,
      },
      price: {
        net,
        vat: vatTreatment === 'unconfigured' ? null : vat.vat,
        gross: vatTreatment === 'unconfigured' ? null : vat.gross,
        vatRate: vatTreatment === 'unconfigured' ? null : (vat.rate ?? 0),
        vatTreatment,
        vatReason: vatTreatment === 'unconfigured' ? vatReason : (vatTreatment === 'reverse_charge' ? 'reverse_charge' : 'standard_rate'),
        vatCountry: body?.vatCountry ?? null,
        vatDate,
      },
      cost: body?.cost ?? null,
      terms: body?.terms ?? null,
      createdBy: { id: user?.id ?? null, name: user?.name || user?.email || null },
    });

    if (update) {
      const rows = await this.dataSource.query(
        `UPDATE quote_versions SET
           "quoteNumber" = $3, "totalAmount" = $4, "netAmount" = $5, "vatAmount" = $6,
           "grossAmount" = $7, "vatRate" = $8, "vatTreatment" = $9, "rulesVersion" = $10,
           language = $11, currency = $12, "validUntil" = $13::date, snapshot = $14::jsonb,
           "createdBy" = $15, "createdByName" = $16
         WHERE "quoteRequestId" = $1 AND version = $2
         RETURNING *`,
        [
          id, version, quoteNumber, net, net,
          snapshot.price.vat, snapshot.price.gross, snapshot.price.vatRate,
          vatTreatment, snapshot.pricing.rulesVersion, language, currency,
          body?.validUntil || null, JSON.stringify(snapshot),
          user?.id || null, user?.name || user?.email || null,
        ],
      );
      return rows[0];
    }

    const rows = await this.dataSource.query(
      `INSERT INTO quote_versions
         ("quoteRequestId", version, "quoteNumber", "totalAmount", "netAmount", "vatAmount",
          "grossAmount", "vatRate", "vatTreatment", "rulesVersion", language, currency,
          "validUntil", snapshot, status, "createdBy", "createdByName")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::date,$14::jsonb,'draft',$15,$16)
       RETURNING *`,
      [
        id, version, quoteNumber, net, net,
        snapshot.price.vat, snapshot.price.gross, snapshot.price.vatRate,
        vatTreatment, snapshot.pricing.rulesVersion, language, currency,
        body?.validUntil || null, JSON.stringify(snapshot),
        user?.id || null, user?.name || user?.email || null,
      ],
    );
    return rows[0];
  }

  /**
   * Prices one quote request with the shared Pricing Engine and returns
   * everything needed to freeze an offer version: net price, additive services,
   * the rules and their version, and the VAT treatment for the chosen country.
   * Nothing is written here; the dispatcher reviews the figures first.
   */
  async calculateOffer(id: string, options: { vatCountry?: string | null; language?: string | null } = {}) {
    const quote = await this.repo.findOne({ where: { id } });
    if (!quote) throw new NotFoundException('Quote not found');

    const distanceKm = Number(quote.distanceKm);
    if (!(distanceKm > 0)) {
      return { success: false, error: 'distance_required' };
    }

    const priced = await this.quotePricing.priceQuote(distanceKm, {
      weightKg: quote.cargoWeightKg,
      pallets: quote.numberOfPallets,
      transportMode: quote.truckType,
      adr: quote.adrSurcharge,
      frigo: quote.frigoSurcharge,
      urgent: quote.urgentSurcharge || quote.isUrgent,
      tailLift: quote.tailLiftSurcharge,
      night: quote.nightSurcharge,
      weekend: quote.weekendSurcharge,
      holiday: quote.holidaySurcharge,
    }, quote.companyId ?? null);
    if (!priced.success) return priced;

    const vatDate = new Date().toISOString().slice(0, 10);
    const found = await this.vatRuleFor(options?.vatCountry ? String(options.vatCountry) : null, vatDate);
    const vat = vatBreakdown(priced.net, found.rule, 'net');
    const vatTreatment = !found.rule
      ? 'unconfigured'
      : found.rule.reverseCharge ? 'reverse_charge' : 'standard';

    const validityDays = priced.settings?.quoteValidityDays ?? null;
    const validUntil = validityDays
      ? new Date(new Date().getTime() + Number(validityDays) * 86400000).toISOString().slice(0, 10)
      : null;

    const versionPayload = {
      price: { net: priced.net },
      currency: priced.currency,
      validityDays,
      validUntil,
      paymentTermsDays: priced.settings?.paymentTermsDays ?? null,
      services: priced.services,
      language: resolveQuoteLanguage(options?.language ?? (quote as any).quoteLanguage),
      vatCountry: found.rule ? String(options?.vatCountry).toUpperCase() : null,
      vatDate,
      pricing: {
        rulesVersion: priced.rulesVersion,
        rulesSource: priced.rulesSource,
        settings: priced.settings ?? null,
        breakdown: priced.breakdown ?? null,
        recommendedPrice: priced.net,
      },
    };

    return {
      success: true,
      net: priced.net,
      currency: priced.currency,
      services: priced.services,
      breakdown: priced.breakdown,
      rulesVersion: priced.rulesVersion,
      rulesSource: priced.rulesSource,
      unconfigured: priced.unconfigured,
      disabled: priced.disabled,
      vat: {
        net: vatTreatment === 'unconfigured' ? priced.net : vat.net,
        vat: vatTreatment === 'unconfigured' ? null : vat.vat,
        gross: vatTreatment === 'unconfigured' ? null : vat.gross,
        rate: vatTreatment === 'unconfigured' ? null : (vat.rate ?? 0),
        treatment: vatTreatment,
        reason: vatTreatment === 'unconfigured' ? found.reason : (vatTreatment === 'reverse_charge' ? 'reverse_charge' : 'standard_rate'),
        country: found.rule ? String(options?.vatCountry).toUpperCase() : null,
        date: vatDate,
      },
      versionPayload,
    };
  }

  /** The version the customer accepted, if any. */
  async acceptedVersion(id: string) {
    const rows: any[] = await this.dataSource.query(
      `SELECT * FROM quote_versions
       WHERE "quoteRequestId" = $1 AND status = 'accepted'
       ORDER BY version DESC LIMIT 1`, [id],
    );
    return rows[0] || null;
  }

  async acceptVersion(id: string, version: number, user?: any) {
    const rows = await this.dataSource.query(
      `UPDATE quote_versions SET status = 'accepted', "acceptedAt" = now(), "acceptedBy" = $3
       WHERE "quoteRequestId" = $1 AND version = $2 RETURNING *`, [id, version, user?.name || user?.email || null],
    );
    if (!rows.length) throw new NotFoundException('Quote version not found');
    await this.dataSource.query(
      `UPDATE quote_versions SET status = 'superseded'
       WHERE "quoteRequestId" = $1 AND version <> $2 AND status = 'accepted'`, [id, version],
    );
    await this.repo.update(id, { status: 'accepted' as any });
    return { ...rows[0], acceptedBy: user?.name || user?.email || null };
  }

  /**
   * Printable offer for one frozen version. It is rendered from the snapshot
   * only — no pricing rule is read and no amount is recalculated.
   */
  async versionHtml(id: string, version: number): Promise<string> {
    const rows = await this.dataSource.query(
      `SELECT v.*, q."companyName" AS "qCompanyName", q."contactPerson" AS "qContactPerson",
              q.email AS "qEmail", q.phone AS "qPhone", q."loadingLocation" AS "qLoadingLocation",
              q."unloadingLocation" AS "qUnloadingLocation", q."loadingDate" AS "qLoadingDate",
              q."unloadingDate" AS "qUnloadingDate", q."cargoType" AS "qCargoType",
              q."distanceKm" AS "qDistanceKm"
       FROM quote_versions v JOIN quote_requests q ON q.id = v."quoteRequestId"
       WHERE v."quoteRequestId" = $1 AND v.version = $2`, [id, version],
    );
    if (!rows.length) throw new NotFoundException('Quote version not found');
    const row = rows[0];
    const snapshot = row.snapshot?.schemaVersion === 1
      ? row.snapshot
      : legacySnapshot(row);
    const owner: any[] = await this.dataSource.query(
      `SELECT "companyId" FROM quote_requests WHERE id = $1::uuid`, [id],
    );
    const company = await this.companyProfile(owner?.[0]?.companyId || null);
    return quoteSnapshotHtml(snapshot, { company });
  }

  /**
   * Company identity printed on the offer, read from Settings. Presentation
   * only: a missing setting is omitted, never replaced with invented data.
   */
  async companyProfile(companyId?: string | null): Promise<QuoteDocumentCompany | null> {
    try {
      const rows: any[] = await this.dataSource.query(
        `SELECT "value" FROM website_cms WHERE "key" = $1`,
        [companyId ? `company_settings_${companyId}` : 'company_settings'],
      );
      const raw = rows?.[0]?.value;
      const stored = typeof raw === 'string' ? JSON.parse(raw) : raw;
      if (!stored || typeof stored !== 'object') return null;
      return {
        name: stored.name ?? null,
        address: stored.address ?? null,
        postalCode: stored.postalCode ?? stored.zipCode ?? null,
        city: stored.city ?? null,
        country: stored.country ?? null,
        phone: stored.phone ?? null,
        email: stored.email ?? null,
        website: stored.website ?? null,
        vatNumber: stored.cui ?? stored.vatNumber ?? null,
        regNo: stored.regNo ?? null,
        bank: stored.bank ?? null,
        iban: stored.iban ?? null,
        logoUrl: stored.logo ?? null,
      };
    } catch {
      // A missing settings table must not stop an offer from being printed.
      return null;
    }
  }

  /**
   * File name of a version's PDF: the unique offer number, the issue date and
   * the client, so the file is recognisable both in the browser and in the
   * HC-PDF shared folder where the NAS worker files it.
   */
  async versionFileName(id: string, version: number): Promise<string> {
    const rows: any[] = await this.dataSource.query(
      `SELECT v."quoteNumber", v."createdAt" AS "createdAt",
              v.snapshot->>'issuedAt' AS "issuedAt",
              q."companyName" AS "companyName"
       FROM quote_versions v JOIN quote_requests q ON q.id = v."quoteRequestId"
       WHERE v."quoteRequestId" = $1 AND v.version = $2`, [id, version],
    );
    if (!rows.length) throw new NotFoundException('Quote version not found');
    const row = rows[0];
    return quotePdfFileName({
      // A version is always numbered; the fallback only serves a row written
      // before numbering existed.
      quoteNumber: row.quoteNumber || `HC-Q-${quoteNumberYear(new Date())}-${String(version).padStart(4, '0')}`,
      issuedAt: row.issuedAt || row.createdAt || null,
      clientName: row.companyName || null,
      version,
    });
  }
}

const CUSTOMER_SERVICE_KEYS = new Set([
  'transport', 'weight_surcharge', 'fuel_surcharge', 'handling',
  'adr', 'frigo', 'urgent', 'tail_lift', 'night', 'weekend', 'holiday',
]);

/**
 * Versions created before the snapshot schema existed keep working: their
 * stored fields are lifted into the current shape, with VAT explicitly
 * undetermined instead of assumed.
 */
function legacySnapshot(row: any): any {
  const snap = row.snapshot || {};
  const quote = snap.quote || {};
  const total = row.netAmount !== null && row.netAmount !== undefined ? Number(row.netAmount) : Number(row.totalAmount);
  return {
    schemaVersion: 1,
    quoteNumber: row.quoteNumber || '',
    version: Number(row.version),
    language: resolveQuoteLanguage(row.language),
    currency: String(row.currency || 'EUR'),
    issuedAt: row.createdAt ? new Date(row.createdAt).toISOString() : new Date().toISOString(),
    client: {
      companyName: quote.companyName ?? row.qCompanyName ?? null,
      contactPerson: quote.contactPerson ?? row.qContactPerson ?? null,
      email: quote.email ?? row.qEmail ?? null,
      phone: quote.phone ?? row.qPhone ?? null,
    },
    route: {
      from: quote.loadingLocation ?? row.qLoadingLocation ?? null,
      to: quote.unloadingLocation ?? row.qUnloadingLocation ?? null,
      loadingDate: quote.loadingDate ?? row.qLoadingDate ?? null,
      unloadingDate: quote.unloadingDate ?? row.qUnloadingDate ?? null,
      distanceKm: quote.distanceKm ?? row.qDistanceKm ?? null,
    },
    cargo: {
      type: quote.cargoType ?? row.qCargoType ?? null,
      weightKg: quote.cargoWeightKg ?? null,
      pallets: quote.numberOfPallets ?? null,
      volumeM3: quote.cargoVolumeM3 ?? null,
      services: [],
    },
    services: Array.isArray(snap.breakdown)
      ? snap.breakdown.filter((line: any) => CUSTOMER_SERVICE_KEYS.has(String(line?.key)))
      : [],
    price: {
      net: Number.isFinite(total) ? total : null,
      vat: null,
      gross: null,
      vatRate: null,
      vatTreatment: 'unconfigured',
      vatReason: 'legacy_version',
    },
    terms: {
      validUntil: row.validUntil ? String(row.validUntil).slice(0, 10) : null,
      validityDays: null,
      paymentTermsDays: null,
      note: snap.terms ?? null,
    },
    pricing: { rulesVersion: null, rulesSource: null, settings: null, breakdown: snap.breakdown ?? null, recommendedPrice: Number.isFinite(total) ? total : null },
    internal: { cost: null, createdBy: row.createdByName ?? null },
  };
}
