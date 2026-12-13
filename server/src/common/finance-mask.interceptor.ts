import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, map } from 'rxjs';
import { canSeeFinancials } from './finance-access';

/**
 * Profit, margin and revenue-total keys that only financial users get.
 *
 * `price` is deliberately absent: it is the amount the customer pays, and the
 * dispatcher needs it. `estimatedCost` is absent too: the operational screens
 * keep the costs. Hiding a key here also hides it from the network tab of an
 * employee who never opened the Financial page.
 */
export const FINANCE_KEYS = new Set([
  'estimatedProfit',
  'actualProfit',
  'profitMargin',
  'grossProfit',
  'netProfit',
  'profit',
  'omzet',
  'totalRevenue',
  'revenueTotal',
]);

/** Removes the financial keys from a response body, at any depth. */
export function maskFinancialFields(value: unknown): unknown {
  if (Array.isArray(value)) {
    for (const item of value) maskFinancialFields(item);
    return value;
  }
  if (!value || typeof value !== 'object') return value;
  // Dates, buffers and other leaves are left alone: they carry no keys to drop.
  if (value instanceof Date || Buffer.isBuffer(value)) return value;

  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (FINANCE_KEYS.has(key)) delete record[key];
    else maskFinancialFields(record[key]);
  }
  return value;
}

/**
 * Keeps company financials out of the responses of accounts that have no
 * financial access. Public endpoints (no user on the request) are untouched, so
 * a quote link still shows its price.
 */
@Injectable()
export class FinanceMaskInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
    const request = context.switchToHttp().getRequest?.() || {};
    const user = request?.user;
    if (!user || canSeeFinancials(user)) return next.handle();
    return next.handle().pipe(
      map((body) => {
        // Only plain JSON is touched. Files and other streamed answers go out
        // unchanged, and a copy keeps the mask out of any cached object.
        const plain =
          Array.isArray(body) ||
          (body !== null && typeof body === 'object' && body.constructor === Object);
        if (!plain) return body;
        return maskFinancialFields(structuredClone(body));
      }),
    );
  }
}
