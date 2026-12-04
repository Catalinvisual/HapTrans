import { NotFoundException } from '@nestjs/common';
import { QuotesService } from './quotes.service';
import { PricingRulesService } from '../pricing/pricing-rules.service';

const COMPANY_A = '11111111-1111-4111-8111-111111111111';
const COMPANY_B = '22222222-2222-4222-8222-222222222222';
const QUOTE = '33333333-3333-4333-8333-333333333333';

const serviceWith = (rows: any[]) => {
  const calls: Array<{ sql: string; params: any[] }> = [];
  const service = Object.create(QuotesService.prototype) as QuotesService;
  (service as any).dataSource = {
    query: async (sql: string, params: any[]) => {
      calls.push({ sql, params });
      return rows;
    },
  };
  return { service, calls };
};

describe('quote tenant isolation', () => {
  it('lets a company read its own quote', async () => {
    const { service } = serviceWith([{ companyId: COMPANY_A }]);
    await expect(service.assertCompanyAccess(QUOTE, COMPANY_A)).resolves.toBeUndefined();
  });

  it('reports another company quote as not found, not as forbidden', async () => {
    const { service } = serviceWith([{ companyId: COMPANY_B }]);
    await expect(service.assertCompanyAccess(QUOTE, COMPANY_A)).rejects.toBeInstanceOf(NotFoundException);
  });

  it('keeps legacy rows without a company in the default company only', async () => {
    const { service } = serviceWith([{ companyId: null }]);
    await expect(service.assertCompanyAccess(QUOTE, COMPANY_A)).rejects.toBeInstanceOf(NotFoundException);
    await expect(service.assertCompanyAccess(QUOTE, null)).resolves.toBeUndefined();
  });

  it('rejects a malformed id before it reaches SQL', async () => {
    const { service, calls } = serviceWith([]);
    await expect(service.assertCompanyAccess('undefined', COMPANY_A)).rejects.toBeInstanceOf(NotFoundException);
    expect(calls).toHaveLength(0);
  });
});

describe('pricing tenant isolation', () => {
  it('lists the company rules together with the default rules', async () => {
    const queries: Array<{ sql: string; params: any[] }> = [];
    const service = Object.create(PricingRulesService.prototype) as PricingRulesService;
    (service as any).dataSource = {
      query: async (sql: string, params: any[]) => {
        queries.push({ sql, params });
        return [];
      },
    };
    await service.list(COMPANY_A);
    expect(queries[0].sql).toContain('"companyId" = $1::uuid');
    expect(queries[0].params).toEqual([COMPANY_A]);
    // The company's own rule is ordered before the default rule for the same key.
    expect(queries[0].sql).toContain('ORDER BY key, ("companyId" IS NULL)');
  });

  it('writes new rules with the caller company and never updates another company row', async () => {
    const queries: Array<{ sql: string; params: any[] }> = [];
    const service = Object.create(PricingRulesService.prototype) as PricingRulesService;
    (service as any).dataSource = {
      query: async (sql: string, params: any[]) => {
        queries.push({ sql, params });
        return [];
      },
    };
    const result = await service.save(
      [{ key: 'base_rate_per_km', value: 1.35, validFrom: '2026-12-03' } as any],
      { companyId: COMPANY_B, email: 'b@tenant.test' },
    );
    expect(result.success).toBe(true);
    const insert = queries.find((q) => q.sql.includes('INSERT INTO pricing_rules'))!;
    expect(insert.sql).toContain('"companyId"');
    expect(insert.params[insert.params.length - 1]).toBe(COMPANY_B);
  });
});
