import { escapeHtml, kv, rule, wrapDocument, type PrintDocument } from './document';
import { paperSpec } from './styles';
import type { FinanceStatementDoc, PaperWidth } from './types';
import { validateFinanceStatementDoc } from './validate';

/** `1,234.50` — finance figures keep their paisa, unlike the till's whole rupees. */
function amount2(value: number): string {
  return value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

/**
 * The Monthly Ledger's Income (RV) or Expense (PV) statement on a POS roll.
 *
 * Mountain Bakes heading, the month and year, then one line per voucher —
 * date and voucher number over its detail, amount on the right — and the
 * total. Every figure is the API's own (the statement the screen shows);
 * nothing is recomputed here except the check that the lines add up to it.
 */
export function buildFinanceStatementDocument(doc: FinanceStatementDoc, paper: PaperWidth): PrintDocument {
  validateFinanceStatementDoc(doc);
  const spec = paperSpec(paper);
  const symbol = doc.currencySymbol?.trim() || 'Rs.';
  const isIncome = doc.type === 'income';
  const title = `Monthly ${isIncome ? 'Income' : 'Expense'} Statement`;

  const rows = doc.lines
    .map(
      (l) => `<tr><td class="name"><div class="b">${escapeHtml(l.dateText)} · ${escapeHtml(l.voucherNo)}</div>`
        + `<div class="small">${escapeHtml(l.detail)}</div></td>`
        + `<td class="num" style="width:36%">${amount2(l.amount)}</td></tr>`,
    )
    .join('');

  const body = `
<div class="c">
  <div class="company">MOUNTAIN BAKES</div>
  <div class="dept">FINANCE DEPARTMENT</div>
  <div class="sub">${escapeHtml(title)}</div>
</div>
${rule()}
<div class="meta">
  ${kv('Month', doc.monthText, 'full')}
  ${kv('Year', doc.yearText, 'full')}
  ${kv('Statement', isIncome ? 'Income (RV)' : 'Expense (PV)', 'full')}
  ${kv('Printed', `${doc.printDateText} ${doc.printTimeText}`, 'full')}
</div>
${rule()}
<table class="items">
  <thead><tr><th class="name">Date · ${isIncome ? 'RV' : 'PV'} / Detail</th><th class="num" style="width:36%">Amount</th></tr></thead>
  <tbody>${rows || `<tr><td colspan="2" class="note">No ${isIncome ? 'income' : 'expense'} vouchers this month.</td></tr>`}</tbody>
</table>
${rule()}
${kv(isIncome ? 'Total Income' : 'Total Expense', `${symbol} ${amount2(doc.total)}`, 'total')}
${kv('Vouchers', String(doc.lines.length))}
${rule()}
<div class="footer">Finance Department · Mountain Bakes</div>
`;

  return {
    kind: 'finance-statement',
    id: `${doc.type}-${doc.monthText}-${doc.yearText}`,
    title: `${title} — ${doc.monthText} ${doc.yearText}`,
    paper: spec,
    html: wrapDocument(`${title} — ${doc.monthText} ${doc.yearText}`, spec, body),
    mustContain: ['MOUNTAIN BAKES', title, doc.monthText],
  };
}
