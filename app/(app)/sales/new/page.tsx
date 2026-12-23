import Link from 'next/link';
import { SaleForm } from '@/components/sale-form';
import { Head } from '@/components/ui';
import { Unsent } from '@/components/unsent';
import { pageFor } from '@/lib/auth';
import { today } from '@/lib/format';

export default async function NewSale() {
  const { db, me } = await pageFor('/sales');
  const [{ data: sizes }, { data: prices }, { data: customers }, { data: s }, { data: stock }] = await Promise.all([
    db.from('egg_sizes').select('id, name').eq('active', true).order('sort'),
    db.from('egg_prices').select('*').lte('effective_from', today()).order('effective_from', { ascending: false }),
    db.from('customers').select('id, name, credit_allowed').eq('active', true).order('name'),
    db.from('settings').select('*').single(),
    db.rpc('eggs_in_stock'),
  ]);
  const list = (sizes ?? []).map((z) => {
    const p = prices?.find((x) => x.size_id === z.id);
    return { id: z.id, name: z.name, low: Number(p?.low_price ?? 0), high: Number(p?.high_price ?? 0) };
  });
  return (
    <>
      <Head title="New sale">
        <Link className="btn quiet" href="/sales">
          All sales
        </Link>
      </Head>
      <Unsent user={me.id} kinds={['sale']} />
      <section className="card">
        <SaleForm
          user={me.id}
          sizes={list}
          customers={customers ?? []}
          bonusPct={Number(s?.bonus_pct ?? 0)}
          bonusMin={s?.bonus_min_crates ?? 100}
          crateSize={s?.crate_size ?? 30}
          stock={stock ?? 0}
          taxRate={s?.vat_on ? Number(s.vat_rate) : 0}
        />
      </section>
    </>
  );
}
