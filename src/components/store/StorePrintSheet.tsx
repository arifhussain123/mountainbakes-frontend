import { COMPANY_NAME } from '@/utils/constants';

/** A Store list on paper (A4). Black on white whatever the theme. Columns named in `right` are figures. */
export function StorePrintSheet({ title, sub, storeCode, headers, right = [], rows, footer, lead = [], sign = [] }: {
  title: string;
  sub: string;
  storeCode: string;
  headers: string[];
  right?: number[];
  rows: string[][];
  footer?: string;
  /** Lines above the table, such as who the order is for. */
  lead?: string[];
  /** Places to sign, side by side at the foot. */
  sign?: string[];
}) {
  const cell = (i: number) => `border border-black px-1.5 py-1 ${right.includes(i) ? 'text-right tabular-nums' : 'text-left'}`;
  return (
    <div className="print-page bg-white p-6 text-black">
      <div className="mb-3 flex items-end justify-between border-b-2 border-black pb-2">
        <div>
          <p className="text-lg font-bold">{COMPANY_NAME}</p>
          <p className="text-sm">Dry Items Store · {storeCode}</p>
        </div>
        <div className="text-right text-xs">
          <p className="text-base font-bold">{title}</p>
          <p>{sub}</p>
        </div>
      </div>
      {lead.map((t) => <p key={t} className="mb-1 text-sm">{t}</p>)}
      <table className="w-full border-collapse text-[12px]">
        <thead><tr>{headers.map((h, i) => <th key={h} className={`${cell(i)} font-semibold`}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, n) => <tr key={n}>{r.map((v, i) => <td key={i} className={cell(i)}>{v || '\u00a0'}</td>)}</tr>)}
        </tbody>
      </table>
      {footer ? <p className="mt-3 text-right text-sm font-bold">{footer}</p> : null}
      {sign.length > 0 && <div className="mt-14 flex justify-between gap-10 text-xs">{sign.map((t) => <p key={t} className="flex-1 border-t border-black pt-1">{t}</p>)}</div>}
    </div>
  );
}
