import { resolveRecordTarget } from './record-target';

const ID = '3f2504e0-4f89-11d3-9a0c-0305e82c3301';

describe('resolveRecordTarget', () => {
  it('maps a plain record route', () => {
    expect(resolveRecordTarget(`/api/orders/${ID}`)).toEqual({ entityType: 'Order', entityId: ID });
  });

  it('does not let the stop route hide behind the trip route', () => {
    expect(resolveRecordTarget(`/api/trips/stops/${ID}/status`)).toEqual({
      entityType: 'TripStop',
      entityId: ID,
    });
  });

  it('ignores lists, imports and routes without a record id', () => {
    expect(resolveRecordTarget('/api/orders')).toBeNull();
    expect(resolveRecordTarget('/api/orders/excel/confirm')).toBeNull();
    expect(resolveRecordTarget('/api/trucks/scan')).toBeNull();
  });

  it('leaves planning and the client portal to their own versioning', () => {
    expect(resolveRecordTarget(`/api/planning/trucks/${ID}/route`)).toBeNull();
    expect(resolveRecordTarget(`/api/portal/orders/${ID}`)).toBeNull();
  });

  it('ignores a query string', () => {
    expect(resolveRecordTarget(`/api/clients/${ID}?tab=rates`)).toEqual({
      entityType: 'Client',
      entityId: ID,
    });
  });

  it('covers the pages the TMS edits', () => {
    const cases: Array<[string, string]> = [
      [`/api/trucks/${ID}`, 'Truck'],
      [`/api/trailers/${ID}`, 'Trailer'],
      [`/api/drivers/${ID}`, 'Driver'],
      [`/api/invoices/${ID}`, 'Invoice'],
      [`/api/expenses/${ID}`, 'Expense'],
      [`/api/maintenance/${ID}`, 'Maintenance'],
      [`/api/users/${ID}`, 'User'],
      [`/api/trips/${ID}`, 'Trip'],
    ];
    for (const [path, entityType] of cases) {
      expect(resolveRecordTarget(path)?.entityType).toBe(entityType);
    }
  });
});
