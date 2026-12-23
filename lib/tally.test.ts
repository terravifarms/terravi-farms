import assert from 'node:assert/strict';
import { test } from 'node:test';
import { tallyXml, type LedgerLine } from './tally.ts';

const line = (p: Partial<LedgerLine>): LedgerLine => ({
  voucher_no: 'SAL-1',
  voucher_type: 'Sales',
  entry_date: '2026-12-23',
  ledger_key: 'walkin',
  ledger: 'Walk-in buyers',
  ledger_group: 'debtors',
  debit: 0,
  credit: 0,
  narration: 'Eggs to Ama & Sons',
  cancelled: false,
  ...p,
});

test('a sale becomes one voucher with a debit and a credit', () => {
  const x = tallyXml([
    line({ debit: 120 }),
    line({ ledger_key: 'inc:eggs', ledger: 'Egg sales', ledger_group: 'income', credit: 120 }),
  ]);
  assert.match(x, /<VOUCHER VCHTYPE="Sales" ACTION="Create"><DATE>20261223<\/DATE>/);
  assert.match(
    x,
    /<LEDGERNAME>Walk-in buyers<\/LEDGERNAME><ISDEEMEDPOSITIVE>Yes<\/ISDEEMEDPOSITIVE><AMOUNT>-120.00<\/AMOUNT>/,
  );
  assert.match(
    x,
    /<LEDGERNAME>Egg sales<\/LEDGERNAME><ISDEEMEDPOSITIVE>No<\/ISDEEMEDPOSITIVE><AMOUNT>120.00<\/AMOUNT>/,
  );
  assert.match(x, /Eggs to Ama &amp; Sons/);
  assert.match(x, /<LEDGER NAME="Egg sales" ACTION="Create"><NAME>Egg sales<\/NAME><PARENT>Sales Accounts<\/PARENT>/);
  assert.equal(x.match(/<VOUCHER /g)?.length, 1);
});
test('cancelled and opening entries are left out; cash and banks go to their groups', () => {
  const x = tallyXml([
    line({ voucher_no: 'X', cancelled: true, debit: 5 }),
    line({ voucher_no: 'OPEN-A1', voucher_type: 'Opening', debit: 5 }),
    line({
      voucher_no: 'TRF-1',
      voucher_type: 'Contra',
      ledger_key: 'acc:1',
      ledger: 'Cash box',
      ledger_group: 'money',
      credit: 9,
    }),
    line({
      voucher_no: 'TRF-1',
      voucher_type: 'Contra',
      ledger_key: 'acc:3',
      ledger: 'Bank account',
      ledger_group: 'money',
      debit: 9,
    }),
  ]);
  assert.equal(x.match(/<VOUCHER /g)?.length, 1);
  assert.match(x, /NAME="Cash box"[^]*?<PARENT>Cash-in-Hand</);
  assert.match(x, /NAME="Bank account"[^]*?<PARENT>Bank Accounts</);
});
