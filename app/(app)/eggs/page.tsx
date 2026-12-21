import { EggBook } from '@/components/egg-book';
import { DateBar, Empty, Head } from '@/components/ui';
import { isBoss, pageFor } from '@/lib/auth';
import { pickDate, today } from '@/lib/format';

export default async function Eggs({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { db, me } = await pageFor('/eggs');
  const date = pickDate((await searchParams).date);
  const [{ data: rooms }, { data: slots }, { data: entries }, { data: people }, { data: mine }] = await Promise.all([
    db.rpc('room_day', { p_date: date }),
    db.from('collection_slots').select('id, label').eq('active', true).order('slot_time'),
    db
      .from('egg_collections')
      .select('id, room_id, slot_id, eggs, broken, recorded_by, updated_by, created_at, updated_at')
      .eq('collect_date', date),
    db.from('profiles').select('id, full_name'),
    db.from('user_blocks').select('blocks(code)').eq('user_id', me.id),
  ]);
  const only = new Set((mine ?? []).map((b) => (b.blocks as unknown as { code: string }).code));
  const shown = (rooms ?? []).filter((r: { block_code: string }) => !only.size || only.has(r.block_code));
  return (
    <>
      <Head title="Egg collection">
        <DateBar date={date} />
      </Head>
      <p className="empty">Type good eggs and broken eggs separately. The totals work themselves out.</p>
      {shown.length ? (
        <EggBook
          key={date}
          userId={me.id}
          date={date}
          isToday={date === today()}
          rooms={shown}
          names={isBoss(me) ? Object.fromEntries((people ?? []).map((p) => [p.id, p.full_name])) : undefined}
          slots={slots ?? []}
          entries={entries ?? []}
          canWrite
        />
      ) : (
        <Empty>No rooms had birds on this date.</Empty>
      )}
    </>
  );
}
