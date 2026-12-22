import { CancelList } from '@/components/cancel-entry';
import { EggBook } from '@/components/egg-book';
import { DateBar, Empty, Head } from '@/components/ui';
import { isBoss, pageFor } from '@/lib/auth';
import { clock, pickDate, today } from '@/lib/format';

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
  const code = new Map(shown.map((r: { room_id: number; room_code: string }) => [r.room_id, r.room_code]));
  const slot = new Map((slots ?? []).map((s) => [s.id, s.label]));
  const name = new Map((people ?? []).map((p) => [p.id, p.full_name]));
  const cancellable = (entries ?? [])
    .filter((e) => code.has(e.room_id) && (isBoss(me) || (e.recorded_by === me.id && date === today())))
    .map((e) => ({
      table: 'egg_collections',
      id: e.id,
      what: `Room ${code.get(e.room_id)}, ${slot.get(e.slot_id) ?? ''}: ${e.eggs} good, ${e.broken} broken`,
      who: name.get(e.recorded_by ?? '') ?? '',
      at: clock(e.created_at),
      sort: `${code.get(e.room_id)}|${String(e.slot_id).padStart(3, '0')}`,
    }))
    .sort((a, b) => a.sort.localeCompare(b.sort, 'en', { numeric: true }));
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
      <CancelList
        rows={cancellable}
        admin={isBoss(me)}
        tables={['egg_collections']}
        date={date}
        describe={(_, r) =>
          `Room ${code.get(Number(r.room_id)) ?? ''}, ${slot.get(Number(r.slot_id)) ?? ''}: ${r.eggs} good, ${r.broken} broken`
        }
      />
    </>
  );
}
