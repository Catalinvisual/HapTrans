import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, Repository } from 'typeorm';
import { QuoteRequest, QuoteStatus } from './quote.entity';
import { Order } from '../orders/order.entity';
import { ResendService } from '../email/resend.service';
import { QuoteReply } from './quote-reply.entity';
import { ClientsService } from '../clients/clients.service';
import { TripsService } from '../trips/trips.service';
import { OrdersService } from '../orders/orders.service';
import { nanoid } from 'nanoid';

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
  ) {}

  async findAll() {
    return this.repo.find({ 
      order: { createdAt: 'DESC' },
      relations: ['replies']
    });
  }

  async create(data: Partial<QuoteRequest>) {
    const quote = this.repo.create(data);
    const saved = await this.repo.save(quote);
    
    // Send confirmation email
    if (saved.email && saved.companyName) {
      await this.resendService.sendQuoteConfirmationEmail(saved.email, saved.companyName, (data as any).company);
    }
    
    return saved;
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

    const order = await this.ordersService.create({
      clientId: client.id,
      customerReference,
      transportType: 'ftl',
      priority: (quote.urgentSurcharge || quote.isUrgent) ? 'critical' : 'normal',
      equipmentRequirements: eqReqs,
      price: quote.estimatedPrice ? Number(quote.estimatedPrice) : undefined,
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

  // ------------------------------------------------------------- versions
  async listVersions(id: string) {
    return this.dataSource.query(
      `SELECT id, version, "totalAmount"::float AS "totalAmount", currency, "validUntil",
              status, "createdByName", "createdAt", snapshot
       FROM quote_versions WHERE "quoteRequestId" = $1 ORDER BY version DESC`,
      [id],
    );
  }

  /**
   * Freezes the current calculation of a quote as a numbered version. The
   * snapshot keeps the prices, surcharges, distance and terms that were valid
   * when it was sent, so later edits cannot rewrite history.
   */
  async createVersion(id: string, body: any, user?: any) {
    const quote = await this.repo.findOne({ where: { id } });
    if (!quote) throw new NotFoundException('Quote not found');
    const [{ max }] = await this.dataSource.query(
      `SELECT COALESCE(MAX(version), 0)::int AS max FROM quote_versions WHERE "quoteRequestId" = $1`, [id],
    );
    const version = Number(max) + 1;
    const totalAmount = body?.totalAmount !== undefined && body?.totalAmount !== null && body?.totalAmount !== ''
      ? Number(body.totalAmount)
      : (quote.estimatedPrice ? Number(quote.estimatedPrice) : null);
    const snapshot = {
      quote: { ...quote },
      breakdown: body?.breakdown ?? null,
      pricing: body?.pricing ?? null,
      distanceKm: quote.distanceKm ?? null,
      totalAmount,
      currency: body?.currency || 'EUR',
      terms: body?.terms ?? null,
    };
    const rows = await this.dataSource.query(
      `INSERT INTO quote_versions
         ("quoteRequestId", version, "totalAmount", currency, "validUntil", snapshot, status, "createdBy", "createdByName")
       VALUES ($1,$2,$3,$4,$5::date,$6::jsonb,'draft',$7,$8) RETURNING *`,
      [id, version, totalAmount, String(body?.currency || 'EUR').toUpperCase(), body?.validUntil || null,
        JSON.stringify(snapshot), user?.id || null, user?.name || user?.email || null],
    );
    return rows[0];
  }

  async acceptVersion(id: string, version: number, user?: any) {
    const rows = await this.dataSource.query(
      `UPDATE quote_versions SET status = 'accepted'
       WHERE "quoteRequestId" = $1 AND version = $2 RETURNING *`, [id, version],
    );
    if (!rows.length) throw new NotFoundException('Quote version not found');
    await this.dataSource.query(
      `UPDATE quote_versions SET status = 'superseded'
       WHERE "quoteRequestId" = $1 AND version <> $2 AND status = 'accepted'`, [id, version],
    );
    await this.repo.update(id, { status: 'accepted' as any });
    return { ...rows[0], acceptedBy: user?.name || user?.email || null };
  }

  /** Printable quote for one frozen version (HTML → PDF through PdfService). */
  async versionHtml(id: string, version: number): Promise<string> {
    const rows = await this.dataSource.query(
      `SELECT v.*, q."companyName", q."contactPerson", q.email, q.phone, q."loadingLocation",
              q."unloadingLocation", q."loadingDate", q."unloadingDate", q."cargoType", q."distanceKm"
       FROM quote_versions v JOIN quote_requests q ON q.id = v."quoteRequestId"
       WHERE v."quoteRequestId" = $1 AND v.version = $2`, [id, version],
    );
    if (!rows.length) throw new NotFoundException('Quote version not found');
    const r = rows[0];
    const esc = (v: any) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
    const snap = r.snapshot || {};
    const breakdown: any[] = Array.isArray(snap.breakdown) ? snap.breakdown : [];
    const total = r.totalAmount === null ? null : Number(r.totalAmount);
    const money = (v: any) => (v === null || v === undefined ? '—' : `${Number(v).toFixed(2)} ${esc(r.currency)}`);
    return `<!doctype html><html><head><meta charset="utf-8"><style>
      body{font-family:Arial,Helvetica,sans-serif;color:#14213d;padding:32px;font-size:12px}
      .brand{color:#ff5a00;font-size:22px;font-weight:800;letter-spacing:1px}
      h1{font-size:18px;margin:18px 0 4px} table{width:100%;border-collapse:collapse;margin-top:14px}
      th{background:#14213d;color:#fff;text-align:left;padding:8px} td{padding:8px;border-bottom:1px solid #e6e9f0}
      .total{font-size:16px;font-weight:700;color:#ff5a00;text-align:right;padding-top:12px}
      .muted{color:#5b647a} .box{border:1px solid #e6e9f0;border-radius:8px;padding:12px;margin-top:14px}
    </style></head><body>
      <div class="brand">HapCargo</div>
      <h1>Offer #${esc(r.version)} — ${esc(r.companyName)}</h1>
      <div class="muted">Issued ${esc(String(r.createdAt).slice(0, 10))}${r.validUntil ? ` · valid until ${esc(String(r.validUntil).slice(0, 10))}` : ''}</div>
      <div class="box">
        <div><b>${esc(r.loadingLocation)}</b> → <b>${esc(r.unloadingLocation)}</b></div>
        <div class="muted">Loading: ${esc(r.loadingDate)} · Unloading: ${esc(r.unloadingDate)} · Cargo: ${esc(r.cargoType)} · Distance: ${esc(r.distanceKm || snap.distanceKm || '—')} km</div>
      </div>
      ${breakdown.length ? `<table><thead><tr><th>Description</th><th>Amount</th></tr></thead><tbody>
        ${breakdown.map((b: any) => `<tr><td>${esc(b.label || b.name)}</td><td>${money(b.amount)}</td></tr>`).join('')}
      </tbody></table>` : ''}
      <div class="total">Total: ${money(total)}</div>
      ${snap.terms ? `<div class="box muted">${esc(snap.terms)}</div>` : ''}
      <div class="muted" style="margin-top:18px">Contact: ${esc(r.contactPerson)} · ${esc(r.email)} · ${esc(r.phone)}</div>
    </body></html>`;
  }
}
