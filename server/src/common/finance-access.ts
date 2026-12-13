// Who may see cost, margin and profit.
//
// Only the administrator and the accounts explicitly given the Financial page
// work with these numbers. Every other account works with the single price of
// an order or a trip. The client applies the same rule (lib/navPermissions.ts)
// so a hidden field is also hidden in the API response.

export interface FinanceUserLike {
  role?: string;
  allowedPages?: string[] | null;
}

export function canSeeFinancials(user: FinanceUserLike | undefined | null): boolean {
  const role = String(user?.role || '').toLowerCase();
  if (role === 'admin') return true;
  if (role === 'driver') return false;
  const pages = user?.allowedPages;
  return Array.isArray(pages) && pages.includes('financial');
}
