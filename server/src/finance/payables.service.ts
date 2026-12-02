import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { num, round2 } from '../analytics/analytics.utils';

const DAY_MS = 86400000;

export interface PayablesFilters {
  asOf?: string;
  supplier?: string;
  overdueOnly?: string | boolean;
}

@Injectable()
export class PayablesService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private scope(companyId: string | null | undefined, params: any[]): string {
    if (!companyId) return '';
    params.push(companyId);
    return ` AND (si."companyId" IS NULL OR si."companyId" = $${params.length})`;
  }

  private dayDiff(from: Date, to: Date): number {
    const a = new Date(from); a.setHours(0, 0, 0, 0);
    const b = new Date(to); b.setHours(0, 0, 0, 0);
    return Math.round((b.getTime() - a.getTime()) / DAY_MS);
  }

  private bucket(daysLate: number | null): string {
    if (daysLate === null) return 'no_due_date';
    if (daysLate <= 0) return 'current';
    if (daysLate <= 30) return 'd0_30';
    if (daysLate <= 60) return 'd31_60';
    if (daysLate <= 90) return 'd61_90';
    return 'd90_plus';
  }

  async list(filters: PayablesFilters = {}, companyId?: string | null) {
    const asOf = filters.asOf ? new Date(filters.asOf) : new Date();
    const params: any[] = [];
    let where = `si.status <> 'cancelled'${this.scope(companyId, params)}`;
    if (filters.supplier) {
      params.push(`%${String(filters.supplier).toLowerCase()}%`);
      where += ` AND lower(si."supplierName") LIKE $${params.length}`;
    }

    const rows: any[] = await this.dataSource.query(
      `SELECT si.id, si."supplierName", si."invoiceNumber", si."invoiceDate", si."dueDate",
              si.currency, si."netAmount"::float AS net, si."vatAmount"::float AS vat,
              si."totalAmount"::float AS total, si.status, si."tripId", si."orderId",
              si."documentUrl", si.notes, si."createdAt",
              COALESCE((SELECT SUM(p.amount::float) FROM supplier_invoice_payments p WHERE p."invoiceId" = si.id), 0)::float AS paid,
              (SELECT COUNT(*)::int FROM supplier_invoice_payments p WHERE p."invoiceId" = si.id) AS payment_count
       FROM supplier_invoices si
       WHERE ${where}
       ORDER BY si."dueDate" NULLS LAST, si."invoiceDate" DESC`,
      params,
    );

    const invoices = rows.map(r => {
      const total = round2(num(r.total));
      const paid = round2(num(r.paid));
      const outstanding = round2(Math.max(0, total - paid));
      const due = r.dueDate ? new Date(r.dueDate) : null;
      const daysLate = due ? this.dayDiff(due, asOf) : null;
      const derivedStatus = outstanding <= 0 ? 'paid' : paid > 0 ? 'partial' : daysLate !== null && daysLate > 0 ? 'overdue' : 'open';
      return {
        id: r.id,
        supplierName: r.supplierName,
        invoiceNumber: r.invoiceNumber,
        invoiceDate: r.invoiceDate,
        dueDate: r.dueDate,
        currency: r.currency,
        netAmount: round2(num(r.net)),
        vatAmount: round2(num(r.vat)),
        totalAmount: total,
        paidAmount: paid,
        outstanding,
        daysLate: daysLate !== null && daysLate > 0 ? daysLate : 0,
        bucket: this.bucket(daysLate),
        status: derivedStatus,
        storedStatus: r.status,
        paymentCount: num(r.payment_count),
        tripId: r.tripId,
        orderId: r.orderId,
        documentUrl: r.documentUrl,
        notes: r.notes,
        createdAt: r.createdAt,
      };
    });

    const withDue = invoices.filter(i => i.dueDate);
    const overdue = invoices.filter(i => i.status !== 'paid' && i.daysLate > 0);
    const buckets = { current: 0, d0_30: 0, d31_60: 0, d61_90: 0, d90_plus: 0, no_due_date: 0 };
    for (const inv of invoices) {
      if (inv.status === 'paid') continue;
      buckets[inv.bucket as keyof typeof buckets] += inv.outstanding;
    }

    const bySupplier: Record<string, { supplierName: string; invoices: number; total: number; paid: number; outstanding: number; overdue: number }> = {};
    for (const inv of invoices) {
      const key = String(inv.supplierName).toLowerCase();
      const row = (bySupplier[key] ||= { supplierName: inv.supplierName, invoices: 0, total: 0, paid: 0, outstanding: 0, overdue: 0 });
      row.invoices += 1;
      row.total = round2(row.total + inv.totalAmount);
      row.paid = round2(row.paid + inv.paidAmount);
      row.outstanding = round2(row.outstanding + inv.outstanding);
      if (inv.daysLate > 0 && inv.status !== 'paid') row.overdue = round2(row.overdue + inv.outstanding);
    }

    return {
      meta: {
        asOf: asOf.toISOString(),
        currency: 'EUR',
        source: 'supplier_invoices',
        missingDueDates: invoices.filter(i => !i.dueDate).length,
        note:
          'Overdue Payables counts only supplier invoices that carry a due date. '
          + 'Carrier costs and driver settlements have no contractual due date in the current schema '
          + 'and are therefore not presented as overdue.',
      },
      summary: {
        count: invoices.length,
        total: round2(invoices.reduce((s, i) => s + i.totalAmount, 0)),
        paid: round2(invoices.reduce((s, i) => s + i.paidAmount, 0)),
        outstanding: round2(invoices.reduce((s, i) => s + i.outstanding, 0)),
        overdue: round2(overdue.reduce((s, i) => s + i.outstanding, 0)),
        overdueCount: overdue.length,
        withDueDate: withDue.length,
        buckets: Object.fromEntries(Object.entries(buckets).map(([k, v]) => [k, round2(v)])),
      },
      suppliers: Object.values(bySupplier).sort((a, b) => b.outstanding - a.outstanding),
      invoices,
    };
  }

  async getOne(id: string, companyId?: string | null) {
    const rows: any[] = await this.dataSource.query(
      `SELECT si.*, COALESCE((SELECT SUM(p.amount::float) FROM supplier_invoice_payments p WHERE p."invoiceId" = si.id), 0)::float AS paid
       FROM supplier_invoices si WHERE si.id = $1`,
      [id],
    );
    const inv = rows[0];
    if (!inv) throw new NotFoundException('Supplier invoice not found');
    if (companyId && inv.companyId && inv.companyId !== companyId) throw new NotFoundException('Supplier invoice not found');
    return inv;
  }

  async payments(id: string, companyId?: string | null) {
    await this.getOne(id, companyId);
    return this.dataSource.query(
      `SELECT id, amount::float AS amount, "paidAt", method, reference, "createdByName"
       FROM supplier_invoice_payments WHERE "invoiceId" = $1 ORDER BY "paidAt" DESC`,
      [id],
    );
  }

  async create(dto: any, user: any, companyId?: string | null) {
    const supplierName = String(dto?.supplierName || '').trim();
    const invoiceNumber = String(dto?.invoiceNumber || '').trim();
    const invoiceDate = dto?.invoiceDate ? String(dto.invoiceDate).slice(0, 10) : '';
    const dueDate = dto?.dueDate ? String(dto.dueDate).slice(0, 10) : null;
    const totalAmount = round2(num(dto?.totalAmount));
    const vatAmount = round2(num(dto?.vatAmount));
    const netAmount = dto?.netAmount !== undefined && dto?.netAmount !== null && dto?.netAmount !== ''
      ? round2(num(dto.netAmount))
      : round2(totalAmount - vatAmount);

    if (!supplierName) throw new BadRequestException('Supplier name is required');
    if (!invoiceNumber) throw new BadRequestException('Invoice number is required');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(invoiceDate)) throw new BadRequestException('Invoice date must be YYYY-MM-DD');
    if (dueDate && !/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) throw new BadRequestException('Due date must be YYYY-MM-DD');
    if (!(totalAmount > 0)) throw new BadRequestException('Total amount must be greater than zero');
    if (netAmount < 0 || vatAmount < 0 || round2(netAmount + vatAmount) !== totalAmount) {
      throw new BadRequestException('Net + VAT must equal the total amount');
    }
    if (dueDate && dueDate < invoiceDate) throw new BadRequestException('Due date cannot be before the invoice date');

    const company = companyId || null;
    const duplicate: any[] = await this.dataSource.query(
      `SELECT id FROM supplier_invoices
       WHERE lower("supplierName") = lower($1) AND lower("invoiceNumber") = lower($2)
         AND COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid)
             = COALESCE($3::uuid, '00000000-0000-0000-0000-000000000000'::uuid)
         AND status <> 'cancelled'
       LIMIT 1`,
      [supplierName, invoiceNumber, company],
    );
    if (duplicate.length) {
      throw new ConflictException(`Invoice ${invoiceNumber} from ${supplierName} already exists`);
    }

    let created: any;
    try {
      const rows: any[] = await this.dataSource.query(
        `INSERT INTO supplier_invoices
           ("companyId","supplierName","invoiceNumber","invoiceDate","dueDate","currency",
            "netAmount","vatAmount","totalAmount","status","tripId","orderId","documentUrl","notes","createdBy")
         VALUES ($1,$2,$3,$4::date,$5::date,$6,$7,$8,$9,'open',$10,$11,$12,$13,$14)
         RETURNING id`,
        [
          company, supplierName, invoiceNumber, invoiceDate, dueDate,
          String(dto?.currency || 'EUR').toUpperCase(),
          netAmount, vatAmount, totalAmount,
          dto?.tripId || null, dto?.orderId || null,
          dto?.documentUrl || null, dto?.notes || null,
          user?.id || null,
        ],
      );
      created = rows[0];
    } catch (err: any) {
      if (String(err?.code) === '23505') {
        throw new ConflictException(`Invoice ${invoiceNumber} from ${supplierName} already exists`);
      }
      throw err;
    }
    return this.getOne(created.id, companyId);
  }

  async addPayment(id: string, dto: any, user: any, companyId?: string | null) {
    const amount = round2(num(dto?.amount));
    if (!(amount > 0)) throw new BadRequestException('Payment amount must be greater than zero');

    return this.dataSource.transaction(async manager => {
      const rows: any[] = await manager.query(
        `SELECT id, "supplierName", "invoiceNumber", "companyId", status, "totalAmount"::float AS total
         FROM supplier_invoices WHERE id = $1 FOR UPDATE`,
        [id],
      );
      const inv = rows[0];
      if (!inv) throw new NotFoundException('Supplier invoice not found');
      if (companyId && inv.companyId && inv.companyId !== companyId) throw new NotFoundException('Supplier invoice not found');
      if (String(inv.status) === 'cancelled') throw new BadRequestException('Cannot pay a cancelled invoice');

      const paidRow: any[] = await manager.query(
        `SELECT COALESCE(SUM(amount::float), 0)::float AS paid FROM supplier_invoice_payments WHERE "invoiceId" = $1`,
        [id],
      );
      const paid = round2(num(paidRow[0]?.paid));
      const total = round2(num(inv.total));
      const outstanding = round2(total - paid);
      if (amount > outstanding + 0.005) {
        throw new BadRequestException(`Payment exceeds the outstanding amount (${outstanding.toFixed(2)})`);
      }

      await manager.query(
        `INSERT INTO supplier_invoice_payments
           ("companyId","invoiceId","amount","paidAt","method","reference","createdBy","createdByName")
         VALUES ($1,$2,$3,COALESCE($4::timestamp, now()),$5,$6,$7,$8)`,
        [
          inv.companyId || companyId || null, id, amount,
          dto?.paidAt || null, dto?.method || null, dto?.reference || null,
          user?.id || null, user?.name || user?.email || null,
        ],
      );

      const newPaid = round2(paid + amount);
      const status = newPaid >= total - 0.005 ? 'paid' : 'partial';
      await manager.query(
        `UPDATE supplier_invoices SET status = $2, "updatedAt" = now() WHERE id = $1`,
        [id, status],
      );

      return { id, status, paid: newPaid, outstanding: round2(total - newPaid) };
    });
  }

  async cancel(id: string, companyId?: string | null) {
    const inv: any = await this.getOne(id, companyId);
    const paid = round2(num(inv.paid));
    if (paid > 0) throw new BadRequestException('Cannot cancel an invoice that already has payments');
    await this.dataSource.query(
      `UPDATE supplier_invoices SET status = 'cancelled', "updatedAt" = now() WHERE id = $1`,
      [id],
    );
    return { id, status: 'cancelled' };
  }

  /** Compact AP figures for the company dashboard (used by AnalyticsService). */
  async summary(companyId?: string | null) {
    try {
      const params: any[] = [];
      const scope = this.scope(companyId, params);
      const rows: any[] = await this.dataSource.query(
        `SELECT
           COALESCE(SUM(si."totalAmount"::float), 0)::float AS total,
           COALESCE(SUM(GREATEST(si."totalAmount"::float - COALESCE(p.paid, 0), 0)), 0)::float AS outstanding,
           COALESCE(SUM(CASE WHEN si."dueDate" < CURRENT_DATE AND GREATEST(si."totalAmount"::float - COALESCE(p.paid, 0), 0) > 0
                             THEN GREATEST(si."totalAmount"::float - COALESCE(p.paid, 0), 0) ELSE 0 END), 0)::float AS overdue,
           COUNT(*)::int AS count
         FROM supplier_invoices si
         LEFT JOIN (SELECT "invoiceId", SUM(amount::float) AS paid FROM supplier_invoice_payments GROUP BY 1) p
           ON p."invoiceId" = si.id
         WHERE si.status <> 'cancelled'${scope}`,
        params,
      );
      const r = rows[0] || {};
      return {
        available: true,
        total: round2(num(r.total)),
        outstanding: round2(num(r.outstanding)),
        overdue: round2(num(r.overdue)),
        count: num(r.count),
      };
    } catch {
      return { available: false, total: 0, outstanding: 0, overdue: null as number | null, count: 0 };
    }
  }
}
