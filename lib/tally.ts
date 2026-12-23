// A Tally import file (XML) made from the day book (FR-ACC-05). The accountant's Tally version is still to be
// confirmed (Q19); this follows the import format Tally Prime and Tally ERP 9 both read.
export type LedgerLine = {
  voucher_no: string;
  voucher_type: string;
  entry_date: string;
  ledger_key: string;
  ledger: string;
  ledger_group: string;
  debit: number;
  credit: number;
  narration: string | null;
  cancelled: boolean;
};

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
// Tally's own groups, so a new company can take the file as it is
const PARENT: Record<string, string> = {
  debtors: 'Sundry Debtors',
  creditors: 'Sundry Creditors',
  income: 'Sales Accounts',
  expense: 'Indirect Expenses',
  stock: 'Current Assets',
  advances: 'Loans & Advances (Asset)',
  duties: 'Duties & Taxes',
  capital: 'Capital Account',
};
const parent = (l: LedgerLine) =>
  l.ledger_group === 'money'
    ? /cash/i.test(l.ledger) && !/bank|momo/i.test(l.ledger)
      ? 'Cash-in-Hand'
      : 'Bank Accounts'
    : l.ledger_key.startsWith('exp:feed') || l.ledger_key.startsWith('exp:medicine')
      ? 'Direct Expenses'
      : l.ledger_key === 'inc:birds'
        ? 'Direct Incomes'
        : (PARENT[l.ledger_group] ?? 'Suspense A/c');
const TYPE: Record<string, string> = {
  Sales: 'Sales',
  Receipt: 'Receipt',
  Payment: 'Payment',
  Purchase: 'Purchase',
  Contra: 'Contra',
  Payroll: 'Journal',
  Journal: 'Journal',
};
const amount = (n: number) => n.toFixed(2);

/** Opening entries are left out: opening balances go on the ledgers in Tally. Cancelled entries are left out. */
export function tallyXml(lines: LedgerLine[], company = '') {
  const live = lines.filter((l) => !l.cancelled && l.voucher_type !== 'Opening');
  const ledgers = new Map<string, string>();
  for (const l of live) ledgers.set(l.ledger, parent(l));
  const vouchers = new Map<string, LedgerLine[]>();
  for (const l of live) vouchers.set(l.voucher_no, [...(vouchers.get(l.voucher_no) ?? []), l]);
  const masters = [...ledgers]
    .map(
      ([name, group]) =>
        `<TALLYMESSAGE xmlns:UDF="TallyUDF"><LEDGER NAME="${esc(name)}" ACTION="Create"><NAME>${esc(name)}</NAME><PARENT>${esc(group)}</PARENT></LEDGER></TALLYMESSAGE>`,
    )
    .join('\n');
  const body = [...vouchers]
    .map(([no, ls]) => {
      const v = ls[0];
      const type = TYPE[v.voucher_type] ?? 'Journal';
      const entries = ls
        .map((l) => {
          const dr = Number(l.debit) > 0;
          // Tally writes debits as negative amounts
          return `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${esc(l.ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${dr ? 'Yes' : 'No'}</ISDEEMEDPOSITIVE><AMOUNT>${amount(dr ? -Number(l.debit) : Number(l.credit))}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
        })
        .join('');
      return `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${type}" ACTION="Create"><DATE>${v.entry_date.replace(/-/g, '')}</DATE><VOUCHERTYPENAME>${type}</VOUCHERTYPENAME><VOUCHERNUMBER>${esc(no)}</VOUCHERNUMBER><NARRATION>${esc(v.narration ?? '')}</NARRATION>${entries}</VOUCHER></TALLYMESSAGE>`;
    })
    .join('\n');
  const desc = company ? `<STATICVARIABLES><SVCURRENTCOMPANY>${esc(company)}</SVCURRENTCOMPANY></STATICVARIABLES>` : '';
  return `<?xml version="1.0" encoding="UTF-8"?>
<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>All Masters</REPORTNAME>${desc}</REQUESTDESC><REQUESTDATA>
${masters}
</REQUESTDATA></IMPORTDATA><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME>${desc}</REQUESTDESC><REQUESTDATA>
${body}
</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>
`;
}
