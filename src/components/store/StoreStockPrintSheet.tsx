import type { StoreStockRow } from '@mb/shared';
import { COMPANY_NAME } from '@/utils/constants';
import { fd, num, rs, stockTone, titleCase } from './parts';

/** The chosen Store Stock rows on paper (A4). Black on white whatever the theme. */
export function StoreStockPrintSheet({ rows, from, to, storeCode }: { rows: StoreStockRow[]; from: string; to: string; storeCode: string }) {
  const th = 'border border-black px-1.5 py-1 font-semibold';
  const td = 'border border-black px-1.5 py-1 tabular-nums';
  return (
    <div className="print-page bg-white p-6 text-black">
      <div className="mb-3 flex items-end justify-between border-b-2 border-black pb-2">
        <div>
          <h1 className="text-lg font-bold">{COMPANY_NAME}</h1>
          <p className="text-sm">Dry Items Store · {storeCode}</p>
        </div>
        <div className="text-right text-xs">
          <p className="text-base font-bold">Store Stock</p>
          <p>{from === to ? fd(from) : `${fd(from)} to ${fd(to)}`}</p>
        </div>
      </div>
      <table className="w-full border-collapse text-[11px]">
        <thead>
          <tr>
            {['Item ID', 'Item'].map((h) => <th key={h} className={`${th} text-left`}>{h}</th>)}
            {['Opening', 'Received', 'Issued', 'Returned', 'Adjusted', 'Available', 'Committed'].map((h) => <th key={h} className={`${th} text-right`}>{h}</th>)}
            {['Unit', 'Status'].map((h) => <th key={h} className={`${th} text-left`}>{h}</th>)}
            <th className={`${th} text-right`}>Value</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id}>
              <td className={td}>{r.itemNo}</td>
              <td className={td}>{titleCase(r.name)}</td>
              {[r.opening, r.received, r.issued, r.returned, r.adjusted, r.closing, r.committed].map((v, i) => (
                <td key={i} className={`${td} text-right`}>{num(v)}</td>
              ))}
              <td className={td}>{r.baseUnit}</td>
              <td className={td}>{stockTone(r.status, r.availableQty, r.minStock).label}</td>
              <td className={`${td} text-right`}>{rs(r.stockValue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
