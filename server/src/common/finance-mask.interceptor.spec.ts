import { CallHandler, ExecutionContext } from '@nestjs/common';
import { of, firstValueFrom } from 'rxjs';
import {
  FinanceMaskInterceptor,
  maskFinancialFields,
} from './finance-mask.interceptor';

const contextFor = (user: any): ExecutionContext =>
  ({
    switchToHttp: () => ({ getRequest: () => ({ user }) }),
  }) as unknown as ExecutionContext;

const run = async (user: any, body: any) => {
  const interceptor = new FinanceMaskInterceptor();
  const next: CallHandler = { handle: () => of(body) };
  return firstValueFrom(interceptor.intercept(contextFor(user), next));
};

const trip = () => ({
  id: 't1',
  price: 980,
  estimatedCost: 642.08,
  estimatedProfit: 337.92,
  omzet: 980,
  profit: 337.92,
  totalRevenue: 980,
  route: { estimatedProfit: 1, profitMargin: 0.34, price: 980 },
});

describe('FinanceMaskInterceptor', () => {
  it('keeps the numbers for an administrator', async () => {
    const body = await run({ role: 'admin', allowedPages: [] }, trip());
    expect(body.estimatedProfit).toBe(337.92);
    expect(body.estimatedCost).toBe(642.08);
    expect(body.route.profitMargin).toBe(0.34);
  });

  it('removes the numbers for a dispatcher without the financial page', async () => {
    const body = await run({ role: 'dispatcher', allowedPages: ['orders', 'trips'] }, trip());
    expect(body.price).toBe(980);
    expect(body.estimatedProfit).toBeUndefined();
    // Costs stay on the operational screens, so they stay in the response.
    expect(body.estimatedCost).toBe(642.08);
    expect(body.omzet).toBeUndefined();
    expect(body.profit).toBeUndefined();
    expect(body.totalRevenue).toBeUndefined();
    expect(body.route.price).toBe(980);
    expect(body.route.estimatedProfit).toBeUndefined();
    expect(body.route.profitMargin).toBeUndefined();
  });

  it('keeps the trip cost for a dispatcher', async () => {
    const body = await run({ role: 'dispatcher', allowedPages: ['trips'] }, { price: 1, estimatedCost: 2, estimatedProfit: 3 });
    expect(body.estimatedCost).toBe(2);
    expect(body.estimatedProfit).toBeUndefined();
  });

  it('keeps the numbers for an account that was given the financial page', async () => {
    const body = await run({ role: 'accountant', allowedPages: ['financial', 'invoices'] }, trip());
    expect(body.estimatedProfit).toBe(337.92);
    expect(body.omzet).toBe(980);
  });

  it('masks every row of a list', async () => {
    const body = await run({ role: 'dispatcher', allowedPages: [] }, [trip(), trip()]);
    expect(body).toHaveLength(2);
    expect(body[0].estimatedProfit).toBeUndefined();
    expect(body[1].price).toBe(980);
  });

  it('leaves a public response alone when there is no user', async () => {
    const body = await run(undefined, { price: 500, estimatedProfit: 100 });
    expect(body.estimatedProfit).toBe(100);
  });

  it('does not change the object the service returned', async () => {
    const original = trip();
    await run({ role: 'dispatcher', allowedPages: [] }, original);
    expect(original.estimatedProfit).toBe(337.92);
  });

  it('passes a streamed file through untouched', async () => {
    class FakeFile {
      pipe() {}
      price = 10;
    }
    const file = new FakeFile();
    const body = await run({ role: 'dispatcher', allowedPages: [] }, file);
    expect(body).toBe(file);
  });

  it('survives primitives and dates', () => {
    expect(maskFinancialFields('text')).toBe('text');
    expect(maskFinancialFields(12)).toBe(12);
    expect(maskFinancialFields(null)).toBeNull();
    const when = new Date('2026-12-13T00:00:00.000Z');
    expect(maskFinancialFields(when)).toBe(when);
  });
});
