import { NextResponse, type NextRequest } from 'next/server';
import { getMe, navFor } from '@/lib/auth';
import type { Database } from '@/lib/database';
import { createClient } from '@/lib/supabase/server';

// CSV opens straight in Excel. The signed-in user's access rules apply to every row.
type Source = keyof Database['public']['Tables'] | keyof Database['public']['Views'];
const REPORTS: Record<string, { from: Source; date?: string; cols: string; admin?: boolean }> = {
  sales: {
    from: 'v_sales',
    date: 'sale_date',
    cols: 'id,sale_date,buyer,collected_by,purpose,purpose_note,crates,bonus_crates,loose_eggs,total_amount,paid,owing,status,released_on,void_reason',
  },
  eggs: {
    from: 'egg_collections',
    date: 'collect_date',
    cols: 'collect_date,rooms(code),collection_slots(label),eggs,broken,note',
  },
  birds: {
    from: 'daily_bird_records',
    date: 'record_date',
    cols: 'record_date,flocks(batch_code,rooms(code)),mortality,mortality_cause,culls,birds_in,birds_out,feed_kg,note',
  },
  debtors: { from: 'v_customer_balances', cols: 'name,phone,type,crates_taken,last_sale,unpriced_sales,balance' },
  payments: {
    from: 'payments',
    date: 'paid_on',
    cols: 'paid_on,customers(name),sale_id,amount,method,reference,status,reject_reason',
  },
  supplies: {
    from: 'item_movements',
    date: 'move_date',
    cols: 'move_date,items(name,unit),direction,quantity,particulars,supplier,expiry_date,remarks',
  },
  water: { from: 'v_tank_use', date: 'read_on', cols: 'read_at,tank,level_litres,level_pct,refill_litres,used_litres' },
  activity: { from: 'v_audit', date: 'changed_at', cols: 'changed_at,who,did,area,record,reason', admin: true },
};
const flat = (o: Record<string, unknown>, pre = ''): Record<string, unknown> =>
  Object.entries(o).reduce(
    (a, [k, v]) =>
      v && typeof v === 'object'
        ? { ...a, ...flat(v as Record<string, unknown>, `${pre}${k}_`) }
        : { ...a, [pre + k]: v },
    {},
  );
// Quotes every value, and stops text that starts with = + - @ from running as an Excel formula.
const csv = (v: unknown) => {
  let s = v == null ? '' : String(v);
  if (typeof v === 'string' && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
};

export async function GET(req: NextRequest) {
  const me = await getMe();
  if (!me?.active || !navFor(me).some((n) => n.href === '/reports'))
    return new NextResponse('Not allowed', { status: 403 });
  const p = req.nextUrl.searchParams;
  const type = p.get('type') ?? '';
  const r = Object.hasOwn(REPORTS, type) ? REPORTS[type] : null;
  if (!r) return new NextResponse('Unknown report', { status: 400 });
  const ok = (d: string | null) => (d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null);
  const db = await createClient();
  const rows: Record<string, unknown>[] = [];
  for (let at = 0; ; at += 1000) {
    // Supabase returns at most 1,000 rows at a time
    let q = db
      // One query for tables and views alike. The names are checked where REPORTS is written.
      .from(r.from as keyof Database['public']['Views'])
      .select(r.cols)
      .range(at, at + 999);
    const from = ok(p.get('from'));
    const to = ok(p.get('to'));
    if (r.date) {
      if (from) q = q.gte(r.date, from);
      if (to) q = q.lte(r.date, r.date === 'changed_at' ? `${to}T23:59:59.999Z` : to);
      q = q.order(r.date);
    }
    const { data, error } = await q;
    if (error) return new NextResponse(error.message, { status: 500 });
    rows.push(...((data ?? []) as unknown as Record<string, unknown>[]).map((x) => flat(x)));
    if (!data || data.length < 1000) break;
  }
  const head = [...new Set(rows.flatMap((x) => Object.keys(x)))];
  const body = '﻿' + [head.join(','), ...rows.map((x) => head.map((h) => csv(x[h])).join(','))].join('\r\n');
  return new NextResponse(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="terravi-${type}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
