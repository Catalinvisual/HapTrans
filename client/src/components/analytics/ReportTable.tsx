import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { fmtMoney, fmtNumber, fmtPercent } from '../../lib/format';
import { appLocale } from '../../lib/format';

export type ReportColumnType = 'currency' | 'percent' | 'number' | 'date' | 'text';

export interface ReportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right' | 'center';
  type?: ReportColumnType;
  width?: string;
  /**
   * Hide a secondary column on narrow screens instead of forcing the whole
   * table into a horizontal scroll that pushes the money columns off-screen.
   */
  hideBelow?: 'md' | 'lg' | 'xl' | '2xl';
  /** Custom cell (actions, translated labels); still driven by server data. */
  render?: (value: any, row: any) => ReactNode;
}

interface ReportTableProps {
  columns: ReportColumn[];
  rows: any[];
  /**
   * Maximum height of the scroll area. Every list is bounded by default so a
   * long dataset never turns the page into one endless scroll. Pass `null` to
   * let a table grow with its container.
   */
  maxHeight?: number | null;
  /** Dense rows for the finance panels. */
  dense?: boolean;
  totalRow?: string[];
  onRowClick?: (row: any) => void;
}

function cellValue(v: any, type?: ReportColumnType): string {
  if (v === null || v === undefined || v === '' || v === '—') return '—';
  switch (type) {
    case 'currency': return fmtMoney(v);
    case 'percent': return fmtPercent(v, 1);
    case 'number': return fmtNumber(v, Number(v) % 1 !== 0 ? 1 : 0);
    case 'date':
      return new Date(v).toLocaleDateString(appLocale());
    default: {
      if (v instanceof Date) return v.toLocaleDateString(appLocale());
      return String(v);
    }
  }
}

export default function ReportTable({
  columns, rows, maxHeight = 460, dense = false, totalRow, onRowClick,
}: ReportTableProps) {
  const { t } = useTranslation();
  const pad = dense ? 'px-2.5 py-1.5' : 'px-3.5 py-2.5';
  const text = dense ? 'text-[12px]' : 'text-[13px]';
  const hide = (c: ReportColumn) => (c.hideBelow === 'md'
    ? 'hidden md:table-cell'
    : c.hideBelow === 'lg'
      ? 'hidden lg:table-cell'
      : c.hideBelow === 'xl'
        ? 'hidden xl:table-cell'
        : c.hideBelow === '2xl'
          ? 'hidden 2xl:table-cell'
          : '');

  return (
    <div
      className="w-full overflow-auto custom-scrollbar"
      style={maxHeight === null ? undefined : { maxHeight }}
    >
      <table className="w-full table-auto text-left border-collapse">
        <thead className="sticky top-0 z-10">
          <tr className="bg-surface/95 backdrop-blur border-b border-border">
            {columns.map((c) => (
              <th
                key={c.key}
                className={`${pad} h-9 bg-surface font-semibold text-[10.5px] leading-none text-text-secondary uppercase tracking-wider whitespace-nowrap align-middle ${hide(c)}`}
                style={{ width: c.width, textAlign: c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left' }}
              >
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border/60">
          {rows.map((r, i) => (
            <tr
              key={i}
              onClick={onRowClick ? () => onRowClick(r) : undefined}
              className={`${i % 2 === 1 ? 'bg-surface/25' : ''} hover:bg-primary/[0.04] transition-colors${onRowClick ? ' cursor-pointer' : ''}`}
            >
              {columns.map((c) => {
                const numeric = c.type === 'currency' || c.type === 'percent' || c.type === 'number' || c.type === 'date';
                return (
                  <td
                    key={c.key}
                    className={`${pad} ${text} align-middle text-text ${numeric ? 'whitespace-nowrap tabular-nums' : 'break-words'} ${hide(c)}`}
                    style={{ textAlign: c.align === 'right' ? 'right' : c.align === 'center' ? 'center' : 'left' }}
                  >
                    {c.render ? c.render(r ? (r as any)[c.key] : undefined, r) : cellValue(r ? (r as any)[c.key] : undefined, c.type)}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
        {totalRow && rows.length > 0 && (
          <tfoot className="sticky bottom-0">
            <tr className="bg-surface border-t border-border">
              {columns.map((c, i) => (
                <td key={c.key} className={`${pad} ${text} font-black text-text`}>
                  {i < totalRow.length ? totalRow[i] : cellValue((totalRow as any)[c.key], c.type)}
                </td>
              ))}
            </tr>
          </tfoot>
        )}
      </table>
      {rows.length === 0 && (
        <div className="p-8 text-center">
          <p className="text-sm font-semibold text-text-secondary">—</p>
          <p className="text-xs text-text-muted mt-1 max-w-sm mx-auto">
            {t('fc_no_data')}. {t('fc_no_data_hint')}
          </p>
        </div>
      )}
    </div>
  );
}
