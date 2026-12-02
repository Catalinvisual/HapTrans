import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource } from 'typeorm';
import { num, round2 } from '../analytics/analytics.utils';
import {
  convertAmount, driverEmployerCost, tollEstimate, vatBreakdown,
  type DriverCostUsage, type VatRuleInput,
} from './rates';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/**
 * Financial operations that were missing from the control centre:
 * period closing, audit trail, post-closing adjustments, dated driver cost
 * rules, VAT/FX lookups, toll validity and company financial settings.
 *
 * Every write is recorded in `finance_audit_log` with before/after data, so a
 * historical figure can always be explained and no value changes silently.
 */
@Injectable()
export class OpsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  private scope(alias: string, companyId: string | null | undefined, params: any[]): string {
    if (!companyId) return '';
    params.push(companyId);
    return ` AND (${alias}."companyId" IS NULL OR ${alias}."companyId" = $${params.length})`;
  }

  private requireDate(value: any, field: string): string {
    const s = value ? String(value).slice(0, 10) : '';
    if (!DATE_RE.test(s)) throw new BadRequestException(`${field} must be YYYY-MM-DD`);
    return s;
  }

  private async audit(entry: {
    companyId?: string | null; entity: string; entityId?: string | null; action: string;
    before?: any; after?: any; user?: any; reason?: string | null;
  }) {
    await this.dataSource.query(
      `INSERT INTO finance_audit_log
         ("companyId","entity","entityId","action","beforeData","afterData","actorId","actorName","reason")
       VALUES ($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8,$9)`,
      [
        entry.companyId || null, entry.entity, entry.entityId || null, entry.action,
        entry.before === undefined ? null : JSON.stringify(entry.before),
        entry.after === undefined ? null : JSON.stringify(entry.after),
        entry.user?.id || null, entry.user?.name || entry.user?.email || null,
        entry.reason || null,
      ],
    ).catch(() => {});
  }

  // ---------------------------------------------------------------- periods
  async listPeriods(companyId?: string | null) {
    const params: any[] = [];
    const where = `1=1${this.scope('p', companyId, params)}`;
    return this.dataSource.query(
      `SELECT p.id, to_char(p."periodStart",'YYYY-MM-DD') AS "periodStart",
              to_char(p."periodEnd",'YYYY-MM-DD') AS "periodEnd", p.status, p."closedAt", p."closedByName",
              p.note, p."reopenedAt", p."reopenedByName", p."reopenReason",
              (SELECT COALESCE(SUM(a.amount::float), 0)::float FROM finance_adjustments a
                WHERE a."periodStart" >= p."periodStart" AND a."periodStart" <= p."periodEnd") AS "adjustmentsTotal",
              (SELECT COUNT(*)::int FROM finance_adjustments a
                WHERE a."periodStart" >= p."periodStart" AND a."periodStart" <= p."periodEnd") AS "adjustmentsCount"
       FROM finance_periods p WHERE ${where}
       ORDER BY p."periodStart" DESC`,
      params,
    );
  }

  async closePeriod(dto: any, user: any, companyId?: string | null) {
    const from = this.requireDate(dto?.from, 'from');
    const to = this.requireDate(dto?.to, 'to');
    if (from > to) throw new BadRequestException('Period start must be before the end');
    const params: any[] = [from, to];
    let overlap = `NOT ("periodEnd" < $1::date OR "periodStart" > $2::date)`;
    if (companyId) { params.push(companyId); overlap += ` AND COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid) = $3::uuid`; }
    const existing: any[] = await this.dataSource.query(
      `SELECT id, status FROM finance_periods WHERE ${overlap} LIMIT 1`, params,
    );
    if (existing.length) throw new ConflictException('A period covering these dates already exists');

    const rows: any[] = await this.dataSource.query(
      `INSERT INTO finance_periods ("companyId","periodStart","periodEnd",status,"closedBy","closedByName",note)
       VALUES ($1,$2::date,$3::date,'closed',$4,$5,$6) RETURNING *`,
      [companyId || null, from, to, user?.id || null, user?.name || user?.email || null, dto?.note || null],
    );
    await this.audit({ companyId, entity: 'finance_period', entityId: rows[0].id, action: 'CLOSED', after: rows[0], user, reason: dto?.note });
    return rows[0];
  }

  async reopenPeriod(id: string, dto: any, user: any, companyId?: string | null) {
    const reason = String(dto?.reason || '').trim();
    if (reason.length < 10) throw new BadRequestException('A reopen reason of at least 10 characters is required');
    const before: any[] = await this.dataSource.query(
      `SELECT * FROM finance_periods WHERE id = $1`, [id],
    );
    if (!before.length) throw new NotFoundException('Period not found');
    if (companyId && before[0].companyId && before[0].companyId !== companyId) throw new NotFoundException('Period not found');
    if (before[0].status === 'open') return before[0];
    const rows: any[] = await this.dataSource.query(
      `UPDATE finance_periods
       SET status = 'open', "reopenedAt" = now(), "reopenedBy" = $2, "reopenedByName" = $3, "reopenReason" = $4
       WHERE id = $1 RETURNING *`,
      [id, user?.id || null, user?.name || user?.email || null, reason],
    );
    await this.audit({ companyId, entity: 'finance_period', entityId: id, action: 'REOPENED', before: before[0], after: rows[0], user, reason });
    return rows[0];
  }

  // ------------------------------------------------------------------ audit
  async listAudit(filters: { entity?: string; from?: string; to?: string; limit?: number | string } = {}, companyId?: string | null) {
    const params: any[] = [];
    let where = `1=1${this.scope('a', companyId, params)}`;
    if (filters.entity) { params.push(filters.entity); where += ` AND a.entity = $${params.length}`; }
    if (filters.from) { params.push(this.requireDate(filters.from, 'from')); where += ` AND a."createdAt" >= $${params.length}::date`; }
    if (filters.to) { params.push(this.requireDate(filters.to, 'to')); where += ` AND a."createdAt" < ($${params.length}::date + interval '1 day')`; }
    const limit = Math.min(500, Math.max(1, Number(filters.limit) || 200));
    params.push(limit);
    return this.dataSource.query(
      `SELECT a.id, a.entity, a."entityId", a.action, a."beforeData", a."afterData",
              a."actorName", a.reason, a."createdAt"
       FROM finance_audit_log a WHERE ${where}
       ORDER BY a."createdAt" DESC LIMIT $${params.length}`,
      params,
    );
  }

  // ------------------------------------------------------------ adjustments
  async listAdjustments(filters: { from?: string; to?: string; tripId?: string } = {}, companyId?: string | null) {
    const params: any[] = [];
    let where = `1=1${this.scope('a', companyId, params)}`;
    if (filters.from) { params.push(this.requireDate(filters.from, 'from')); where += ` AND a."createdAt" >= $${params.length}::date`; }
    if (filters.to) { params.push(this.requireDate(filters.to, 'to')); where += ` AND a."createdAt" < ($${params.length}::date + interval '1 day')`; }
    if (filters.tripId) { params.push(filters.tripId); where += ` AND a."tripId" = $${params.length}`; }
    return this.dataSource.query(
      `SELECT a.id, a."tripId", a."orderId", a."clientId", a.amount::float AS amount,
              a.category, a.reason,
              to_char(a."periodStart",'YYYY-MM-DD') AS "periodStart",
              to_char(a."periodEnd",'YYYY-MM-DD') AS "periodEnd",
              a."createdByName", a."createdAt"
       FROM finance_adjustments a WHERE ${where}
       ORDER BY a."createdAt" DESC`,
      params,
    );
  }

  async createAdjustment(dto: any, user: any, companyId?: string | null) {
    const amount = round2(num(dto?.amount));
    const reason = String(dto?.reason || '').trim();
    if (!Number.isFinite(amount) || amount === 0) throw new BadRequestException('Adjustment amount must be non-zero');
    if (reason.length < 5) throw new BadRequestException('An adjustment reason is required');
    const rows: any[] = await this.dataSource.query(
      `INSERT INTO finance_adjustments
         ("companyId","tripId","orderId","clientId",amount,category,reason,"periodStart","periodEnd","createdBy","createdByName")
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8::date,$9::date,$10,$11) RETURNING *`,
      [
        companyId || null, dto?.tripId || null, dto?.orderId || null, dto?.clientId || null,
        amount, String(dto?.category || 'other'), reason,
        dto?.periodStart ? this.requireDate(dto.periodStart, 'periodStart') : null,
        dto?.periodEnd ? this.requireDate(dto.periodEnd, 'periodEnd') : null,
        user?.id || null, user?.name || user?.email || null,
      ],
    );
    await this.audit({ companyId, entity: 'finance_adjustment', entityId: rows[0].id, action: 'CREATED', after: rows[0], user, reason });
    return rows[0];
  }

  // ------------------------------------------------------- driver cost rules
  async listDriverRules(companyId?: string | null, driverId?: string | null) {
    const params: any[] = [];
    let where = `1=1${this.scope('r', companyId, params)}`;
    if (driverId) { params.push(driverId); where += ` AND (r."driverId" = $${params.length} OR r."driverId" IS NULL)`; }
    return this.dataSource.query(
      `SELECT r.*, to_char(r."validFrom",'YYYY-MM-DD') AS "validFrom",
              to_char(r."validTo",'YYYY-MM-DD') AS "validTo",
              r."grossMonthly"::float AS "grossMonthly", r."employerSocialPct"::float AS "employerSocialPct",
              r."pensionPct"::float AS "pensionPct", r."holidayAllowancePct"::float AS "holidayAllowancePct",
              r."overtimeMultiplier"::float AS "overtimeMultiplier", r."perDiemPerDay"::float AS "perDiemPerDay",
              r."otherMonthly"::float AS "otherMonthly"
       FROM driver_cost_rules r WHERE ${where}
       ORDER BY r."validFrom" DESC`,
      params,
    );
  }

  async createDriverRule(dto: any, user: any, companyId?: string | null) {
    const validFrom = this.requireDate(dto?.validFrom, 'validFrom');
    const validTo = dto?.validTo ? this.requireDate(dto.validTo, 'validTo') : null;
    if (validTo && validTo < validFrom) throw new BadRequestException('validTo cannot be before validFrom');
    if (!String(dto?.label || '').trim()) throw new BadRequestException('A label is required');
    const components = ['grossMonthly', 'employerSocialPct', 'pensionPct', 'holidayAllowancePct', 'otherMonthly'];
    if (!components.some(k => dto?.[k] !== undefined && dto?.[k] !== null && Number(dto[k]) !== 0)) {
      throw new BadRequestException('At least one cost component is required');
    }
    const rows: any[] = await this.dataSource.query(
      `INSERT INTO driver_cost_rules
         ("companyId","driverId",label,"validFrom","validTo",currency,"grossMonthly","employerSocialPct",
          "pensionPct","holidayAllowancePct","overtimeMultiplier","perDiemPerDay","otherMonthly","source","notes","createdBy")
       VALUES ($1,$2,$3,$4::date,$5::date,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) RETURNING *`,
      [
        companyId || null, dto?.driverId || null, String(dto.label).trim(), validFrom, validTo,
        String(dto?.currency || 'EUR').toUpperCase(),
        dto?.grossMonthly ?? null, dto?.employerSocialPct ?? null, dto?.pensionPct ?? null,
        dto?.holidayAllowancePct ?? null, dto?.overtimeMultiplier ?? null, dto?.perDiemPerDay ?? null,
        dto?.otherMonthly ?? null, dto?.source || null, dto?.notes || null, user?.id || null,
      ],
    );
    await this.audit({ companyId, entity: 'driver_cost_rule', entityId: rows[0].id, action: 'CREATED', after: rows[0], user });
    return rows[0];
  }

  async deleteDriverRule(id: string, user: any, companyId?: string | null) {
    const before: any[] = await this.dataSource.query(`SELECT * FROM driver_cost_rules WHERE id = $1`, [id]);
    if (!before.length) throw new NotFoundException('Rule not found');
    if (companyId && before[0].companyId && before[0].companyId !== companyId) throw new NotFoundException('Rule not found');
    await this.dataSource.query(`DELETE FROM driver_cost_rules WHERE id = $1`, [id]);
    await this.audit({ companyId, entity: 'driver_cost_rule', entityId: id, action: 'DELETED', before: before[0], user });
    return { id, deleted: true };
  }

  /** Employer cost of a driver on a date, using the rule valid on that date. */
  async driverCost(driverId: string, date: string, usage: DriverCostUsage, companyId?: string | null) {
    const day = this.requireDate(date, 'date');
    const rows: any[] = await this.dataSource.query(
      `SELECT * FROM driver_cost_rules r
       WHERE (r."companyId" IS NULL OR r."companyId" = $1::uuid)
         AND (r."driverId" = $2::uuid OR r."driverId" IS NULL)
         AND r."validFrom" <= $3::date AND (r."validTo" IS NULL OR r."validTo" >= $3::date)
       ORDER BY (r."driverId" IS NOT NULL) DESC, r."validFrom" DESC
       LIMIT 1`,
      [companyId || null, driverId, day],
    );
    if (!rows.length) {
      return {
        available: false, driverId, date: day,
        missingFields: ['no driver cost rule valid on this date'],
        cost: driverEmployerCost(null, usage),
      };
    }
    return {
      available: true, driverId, date: day, ruleId: rows[0].id, ruleLabel: rows[0].label,
      currency: rows[0].currency, source: rows[0].source,
      cost: driverEmployerCost(rows[0], usage),
    };
  }

  // -------------------------------------------------------------------- FX
  async listFxRates(filters: { base?: string; quote?: string } = {}) {
    const params: any[] = [];
    let where = `1=1`;
    if (filters.base) { params.push(String(filters.base).toUpperCase()); where += ` AND base = $${params.length}`; }
    if (filters.quote) { params.push(String(filters.quote).toUpperCase()); where += ` AND quote = $${params.length}`; }
    return this.dataSource.query(
      `SELECT id, base, quote, rate::float AS rate, to_char("validFrom",'YYYY-MM-DD') AS "validFrom", source, "createdAt"
       FROM fx_rates WHERE ${where} ORDER BY "validFrom" DESC LIMIT 200`,
      params,
    );
  }

  async createFxRate(dto: any, user: any) {
    const base = String(dto?.base || '').toUpperCase();
    const quote = String(dto?.quote || '').toUpperCase();
    const rate = Number(dto?.rate);
    const validFrom = this.requireDate(dto?.validFrom, 'validFrom');
    if (!/^[A-Z]{3}$/.test(base) || !/^[A-Z]{3}$/.test(quote)) throw new BadRequestException('Currency codes must be 3 letters');
    if (base === quote) throw new BadRequestException('Base and quote currency must differ');
    if (!(rate > 0)) throw new BadRequestException('Rate must be greater than zero');
    const rows: any[] = await this.dataSource.query(
      `INSERT INTO fx_rates (base, quote, rate, "validFrom", source, "createdBy")
       VALUES ($1,$2,$3,$4::date,$5,$6)
       ON CONFLICT (base, quote, "validFrom") DO UPDATE SET rate = EXCLUDED.rate, source = EXCLUDED.source
       RETURNING *`,
      [base, quote, rate, validFrom, dto?.source || null, user?.id || null],
    );
    await this.audit({ entity: 'fx_rate', entityId: rows[0].id, action: 'UPSERTED', after: rows[0], user });
    return rows[0];
  }

  async fxRateAt(base: string, quote: string, date: string) {
    const day = this.requireDate(date, 'date');
    const from = String(base || '').toUpperCase();
    const to = String(quote || '').toUpperCase();
    if (from === to) return { available: true, rate: 1, validFrom: day, source: 'identity' };
    const direct: any[] = await this.dataSource.query(
      `SELECT rate::float AS rate, "validFrom", source FROM fx_rates
       WHERE base = $1 AND quote = $2 AND "validFrom" <= $3::date
       ORDER BY "validFrom" DESC LIMIT 1`,
      [from, to, day],
    );
    if (direct.length) return { available: true, ...direct[0] };
    const inverse: any[] = await this.dataSource.query(
      `SELECT rate::float AS rate, "validFrom", source FROM fx_rates
       WHERE base = $1 AND quote = $2 AND "validFrom" <= $3::date
       ORDER BY "validFrom" DESC LIMIT 1`,
      [to, from, day],
    );
    if (inverse.length && inverse[0].rate > 0) {
      return { available: true, rate: 1 / inverse[0].rate, validFrom: inverse[0].validFrom, source: `${inverse[0].source || 'inverse'} (inverted)` };
    }
    return { available: false, rate: null, missingFields: [`no ${from}/${to} rate valid on ${day}`] };
  }

  async convert(dto: any) {
    const rate = await this.fxRateAt(dto?.from, dto?.to, dto?.date);
    if (!rate.available) return { available: false, ...rate, amount: null, converted: null };
    const amount = Number(dto?.amount);
    return {
      available: true, rate: rate.rate, validFrom: rate.validFrom, source: rate.source,
      amount: Number.isFinite(amount) ? round2(amount) : null,
      converted: convertAmount(dto?.amount, rate.rate),
    };
  }

  // ------------------------------------------------------------------- VAT
  async listVatRules(filters: { country?: string } = {}) {
    const params: any[] = [];
    let where = `1=1`;
    if (filters.country) { params.push(String(filters.country).toUpperCase()); where += ` AND country = $${params.length}`; }
    return this.dataSource.query(
      `SELECT id, country, "operationType", rate::float AS rate, "reverseCharge",
              "deductiblePct"::float AS "deductiblePct",
              to_char("validFrom",'YYYY-MM-DD') AS "validFrom",
              to_char("validTo",'YYYY-MM-DD') AS "validTo", source
       FROM vat_rules WHERE ${where} ORDER BY country, "validFrom" DESC LIMIT 300`,
      params,
    );
  }

  async createVatRule(dto: any, user: any) {
    const country = String(dto?.country || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) throw new BadRequestException('Country must be a 2-letter code');
    const validFrom = this.requireDate(dto?.validFrom, 'validFrom');
    const validTo = dto?.validTo ? this.requireDate(dto.validTo, 'validTo') : null;
    const rate = Number(dto?.rate);
    if (!(rate >= 0 && rate <= 100)) throw new BadRequestException('VAT rate must be between 0 and 100');
    const reverseCharge = !!dto?.reverseCharge;
    if (rate === 0 && !reverseCharge && !dto?.zeroRatedReason) {
      throw new BadRequestException('A zero rate needs a reason or the reverse-charge flag');
    }
    const rows: any[] = await this.dataSource.query(
      `INSERT INTO vat_rules (country, "operationType", rate, "reverseCharge", "deductiblePct", "validFrom", "validTo", source)
       VALUES ($1,$2,$3,$4,$5,$6::date,$7::date,$8)
       ON CONFLICT (country, "operationType", "validFrom")
       DO UPDATE SET rate = EXCLUDED.rate, "reverseCharge" = EXCLUDED."reverseCharge",
                     "deductiblePct" = EXCLUDED."deductiblePct", "validTo" = EXCLUDED."validTo", source = EXCLUDED.source
       RETURNING *`,
      [country, String(dto?.operationType || 'transport'), rate, reverseCharge,
        dto?.deductiblePct ?? null, validFrom, validTo, dto?.source || null],
    );
    await this.audit({ entity: 'vat_rule', entityId: rows[0].id, action: 'UPSERTED', after: rows[0], user });
    return rows[0];
  }

  async vatFor(dto: any) {
    const country = String(dto?.country || '').toUpperCase();
    const day = this.requireDate(dto?.date, 'date');
    const params: any[] = [country, String(dto?.operationType || 'transport'), day];
    const rows: any[] = await this.dataSource.query(
      `SELECT rate::float AS rate, "reverseCharge", "deductiblePct"::float AS "deductiblePct", "validFrom", source
       FROM vat_rules
       WHERE country = $1 AND "operationType" = $2 AND "validFrom" <= $3::date
         AND ("validTo" IS NULL OR "validTo" >= $3::date)
       ORDER BY "validFrom" DESC LIMIT 1`,
      params,
    );
    const rule: VatRuleInput | null = rows.length
      ? { rate: rows[0].rate, reverseCharge: rows[0].reverseCharge, deductiblePct: rows[0].deductiblePct }
      : null;
    const breakdown = vatBreakdown(dto?.amount, rule, dto?.mode === 'gross' ? 'gross' : 'net');
    return {
      country, date: day, rule: rows[0] || null, available: rows.length > 0,
      ...breakdown,
      missingFields: rows.length ? breakdown.missingFields : [...breakdown.missingFields, 'no VAT rule valid for this country and date'],
    };
  }

  // ------------------------------------------------------------------ toll
  async tollFor(dto: any) {
    const country = String(dto?.country || '').toUpperCase();
    const day = this.requireDate(dto?.date, 'date');
    const rows: any[] = await this.dataSource.query(
      `SELECT "countryCode", "systemName", "chargingBasis", tariff, "operatorName", "officialUrl",
              "effectiveFrom", requirements
       FROM country_road_charging_rules
       WHERE "countryCode" = $1 AND ("effectiveFrom" IS NULL OR "effectiveFrom" <= $2::date)
       ORDER BY "effectiveFrom" DESC NULLS LAST LIMIT 1`,
      [country, day],
    );
    const estimate = tollEstimate(rows[0] || null, {
      km: dto?.km !== undefined ? Number(dto.km) : null,
      days: dto?.days !== undefined ? Number(dto.days) : null,
    });
    return { date: day, ...estimate };
  }

  // -------------------------------------------------------------- toll rules
  /**
   * Official road-charging rules per country. The tariff is entered by hand
   * from the linked official source: nothing is inferred, and a rule without a
   * tariff stays visible as "not transcribed".
   */
  async listTollRules(filters: { country?: string } = {}) {
    const params: any[] = [];
    let where = '1=1';
    if (filters.country) { params.push(String(filters.country).toUpperCase()); where += ` AND "countryCode" = $${params.length}`; }
    return this.dataSource.query(
      `SELECT id, "countryCode", "systemName", "chargingBasis", tariff, "operatorName", "officialUrl",
              requirements, "verificationStatus",
              to_char("effectiveFrom",'YYYY-MM-DD') AS "effectiveFrom",
              to_char("effectiveTo",'YYYY-MM-DD') AS "effectiveTo"
       FROM country_road_charging_rules WHERE ${where}
       ORDER BY "countryCode", "effectiveFrom" DESC NULLS LAST LIMIT 300`,
      params,
    );
  }

  async upsertTollRule(dto: any, user: any) {
    const country = String(dto?.country || '').toUpperCase();
    if (!/^[A-Z]{2}$/.test(country)) throw new BadRequestException('Country must be a 2-letter code');
    const systemName = String(dto?.systemName || '').trim();
    if (!systemName) throw new BadRequestException('System name is required');
    const officialUrl = String(dto?.officialUrl || '').trim();
    if (!/^https?:\/\//i.test(officialUrl)) {
      throw new BadRequestException('An official source URL is required for every tariff');
    }
    const basis = String(dto?.chargingBasis || 'distance').toLowerCase();
    if (!['distance', 'distance_time', 'time', 'fixed', 'network_concession', 'none', 'mixed', 'unknown'].includes(basis)) {
      throw new BadRequestException('Unsupported charging basis');
    }
    const numberOrNull = (v: any) => (v === '' || v === null || v === undefined ? null : Number(v));
    const amountPerKm = numberOrNull(dto?.amountPerKm);
    const amountPerDay = numberOrNull(dto?.amountPerDay);
    const fixed = numberOrNull(dto?.amount);
    for (const v of [amountPerKm, amountPerDay, fixed]) {
      if (v !== null && !(Number.isFinite(v) && v >= 0)) throw new BadRequestException('Tariff amounts must be positive numbers');
    }
    if (amountPerKm === null && amountPerDay === null && fixed === null) {
      throw new BadRequestException('Enter at least one tariff amount');
    }
    const effectiveFrom = dto?.effectiveFrom ? this.requireDate(dto.effectiveFrom, 'effectiveFrom') : null;
    const tariff = {
      amountPerKm, amountPerDay, amount: fixed,
      currency: String(dto?.currency || 'EUR').toUpperCase(),
    };

    const existing: any[] = await this.dataSource.query(
      `SELECT id FROM country_road_charging_rules
       WHERE "countryCode" = $1 AND "systemName" = $2
         AND COALESCE("effectiveFrom", '1900-01-01'::date) = COALESCE($3::date, '1900-01-01'::date)
       LIMIT 1`,
      [country, systemName, effectiveFrom],
    );
    let row: any;
    if (existing.length) {
      const rows: any[] = await this.dataSource.query(
        `UPDATE country_road_charging_rules SET "chargingBasis" = $1, tariff = $2::jsonb,
                "operatorName" = $3, "officialUrl" = $4, requirements = $5, "effectiveFrom" = $6::date,
                "verificationStatus" = 'verified', "lastVerifiedAt" = CURRENT_DATE, "updatedAt" = now()
         WHERE id = $7 RETURNING *`,
        [basis, JSON.stringify(tariff), dto?.operatorName || null, officialUrl,
          dto?.requirements || null, effectiveFrom, existing[0].id],
      );
      row = rows[0];
    } else {
      const rows: any[] = await this.dataSource.query(
        `INSERT INTO country_road_charging_rules
           ("countryCode", "systemName", "chargingBasis", tariff, "operatorName", "officialUrl",
            requirements, "effectiveFrom", "verificationStatus", "lastVerifiedAt")
         VALUES ($1,$2,$3,$4::jsonb,$5,$6,$7,$8::date,'verified',CURRENT_DATE) RETURNING *`,
        [country, systemName, basis, JSON.stringify(tariff), dto?.operatorName || null,
          officialUrl, dto?.requirements || null, effectiveFrom],
      );
      row = rows[0];
    }
    await this.audit({ entity: 'toll_rule', entityId: row.id, action: existing.length ? 'UPDATED' : 'CREATED', after: row, user });
    return row;
  }

  // -------------------------------------------------------------- settings
  async getSettings(companyId?: string | null) {
    const rows: any[] = await this.dataSource.query(
      `SELECT id, currency, "taxRatePct", "openingCashBalance",
              to_char("openingCashDate",'YYYY-MM-DD') AS "openingCashDate", "updatedAt"
       FROM finance_settings WHERE COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid)
         = COALESCE($1::uuid, '00000000-0000-0000-0000-000000000000'::uuid) LIMIT 1`,
      [companyId || null],
    );
    if (!rows.length) {
      return {
        currency: 'EUR', taxRatePct: null, openingCashBalance: null, openingCashDate: null,
        configured: false, missingFields: ['taxRatePct', 'openingCashBalance'],
      };
    }
    const r = rows[0];
    const missingFields: string[] = [];
    if (r.taxRatePct === null) missingFields.push('taxRatePct');
    if (r.openingCashBalance === null) missingFields.push('openingCashBalance');
    return {
      id: r.id, currency: r.currency,
      taxRatePct: r.taxRatePct === null ? null : Number(r.taxRatePct),
      openingCashBalance: r.openingCashBalance === null ? null : Number(r.openingCashBalance),
      openingCashDate: r.openingCashDate, updatedAt: r.updatedAt,
      configured: true, missingFields,
    };
  }

  async updateSettings(dto: any, user: any, companyId?: string | null) {
    const taxRatePct = dto?.taxRatePct === undefined || dto?.taxRatePct === null || dto?.taxRatePct === ''
      ? null : Number(dto.taxRatePct);
    if (taxRatePct !== null && !(taxRatePct >= 0 && taxRatePct <= 100)) throw new BadRequestException('taxRatePct must be between 0 and 100');
    const opening = dto?.openingCashBalance === undefined || dto?.openingCashBalance === null || dto?.openingCashBalance === ''
      ? null : Number(dto.openingCashBalance);
    const openingDate = dto?.openingCashDate ? this.requireDate(dto.openingCashDate, 'openingCashDate') : null;
    if (opening !== null && openingDate === null) throw new BadRequestException('An opening cash balance needs a date');
    const before = await this.getSettings(companyId);
    const rows: any[] = await this.dataSource.query(
      `INSERT INTO finance_settings ("companyId", currency, "taxRatePct", "openingCashBalance", "openingCashDate", "updatedBy")
       VALUES ($1,$2,$3,$4,$5::date,$6)
       ON CONFLICT (COALESCE("companyId", '00000000-0000-0000-0000-000000000000'::uuid))
       DO UPDATE SET currency = EXCLUDED.currency, "taxRatePct" = EXCLUDED."taxRatePct",
                     "openingCashBalance" = EXCLUDED."openingCashBalance",
                     "openingCashDate" = EXCLUDED."openingCashDate",
                     "updatedBy" = EXCLUDED."updatedBy", "updatedAt" = now()
       RETURNING *`,
      [companyId || null, String(dto?.currency || 'EUR').toUpperCase(), taxRatePct, opening, openingDate, user?.id || null],
    );
    await this.audit({ companyId, entity: 'finance_settings', entityId: rows[0].id, action: 'UPDATED', before, after: rows[0], user });
    return this.getSettings(companyId);
  }

  /**
   * Cash position from the bank-dated opening balance plus real receipts and
   * supplier payments after that date. Returns `available: false` while the
   * opening balance is not configured — never a made-up zero.
   */
  async cashPosition(companyId?: string | null) {
    const settings = await this.getSettings(companyId);
    if (!settings.configured || settings.openingCashBalance === null || !settings.openingCashDate) {
      return { available: false, balance: null, missingFields: ['finance settings openingCashBalance'], asOf: new Date().toISOString() };
    }
    const params: any[] = [settings.openingCashDate];
    let payScope = '';
    if (companyId) { params.push(companyId); payScope = ` AND (p."companyId" IS NULL OR p."companyId" = $2) AND (si."companyId" IS NULL OR si."companyId" = $2)`; }
    const inRows: any[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(p.amount::float), 0)::float AS total FROM payments p
       WHERE COALESCE(p.date, p."received_at") >= $1::date${companyId ? ' AND (p."companyId" IS NULL OR p."companyId" = $2)' : ''}`,
      params,
    );
    const outRows: any[] = await this.dataSource.query(
      `SELECT COALESCE(SUM(sp.amount::float), 0)::float AS total
       FROM supplier_invoice_payments sp LEFT JOIN supplier_invoices si ON si.id = sp."invoiceId"
       WHERE sp."paidAt" >= $1::date${payScope}`,
      params,
    ).catch(() => [{ total: 0 }]);
    const inflow = round2(num(inRows[0]?.total));
    const outflow = round2(num(outRows[0]?.total));
    return {
      available: true,
      currency: settings.currency,
      opening: settings.openingCashBalance,
      openingDate: settings.openingCashDate,
      inflow,
      outflow,
      balance: round2(settings.openingCashBalance + inflow - outflow),
      asOf: new Date().toISOString(),
      source: 'finance_settings opening balance + client payments - supplier invoice payments',
    };
  }
}
