// The database's types, from lib/database.types.ts (written by `npm run db:types`, never edited by hand),
// with one correction the generator cannot make: any argument of a database function may be null, and the
// farm's functions use null on purpose (a walk-in buyer has no customer id, a sale may be unpaid).
import type { Database as Generated } from './database.types';

type NullableArgs<F> = {
  [K in keyof F]: F[K] extends { Args: infer A }
    ? [A] extends [never]
      ? F[K]
      : Omit<F[K], 'Args'> & { Args: { [P in keyof A]: A[P] | null } }
    : F[K];
};

type Fns = NullableArgs<Generated['public']['Functions']>;
/** Functions that answer with JSON get the shape of that JSON, which the generator cannot see. */
type Functions = Omit<Fns, 'dashboard' | 'period_summary'> & {
  dashboard: Omit<Fns['dashboard'], 'Returns'> & { Returns: FarmDay };
  period_summary: Omit<Fns['period_summary'], 'Returns'> & { Returns: PeriodSummary };
};

export type Database = Omit<Generated, 'public'> & {
  public: Omit<Generated['public'], 'Functions'> & { Functions: Functions };
};

/** public.dashboard(): the manager's day. Egg figures are in eggs, sales in crates and cedis. */
export type FarmDay = {
  date: string;
  capacity: number;
  birds: number;
  rooms: number;
  laying_birds: number;
  production: number | null;
  mortality: number;
  mortality7: number;
  eggs: number;
  broken: number;
  eggs_yesterday: number;
  opening: number;
  taken: number;
  adjusted: number;
  closing: number;
  sold_crates: number;
  bonus_crates: number;
  sales_value: number;
  sales_count: number;
  unpriced: number;
  owed: number;
  to_confirm: number;
  water_used: number;
};

/** public.period_summary(): the day, week or month summary. */
export type PeriodSummary = {
  from: string;
  to: string;
  days: number;
  days_recorded: number;
  eggs: number;
  broken: number;
  production: number | null;
  best_rooms: { room: string; p: number }[];
  worst_rooms: { room: string; p: number }[];
  stock_start: number;
  stock_end: number;
  birds_start: number;
  birds_end: number;
  deaths: number;
  culls: number;
  death_rooms: { room: string; deaths: number }[];
  treatments: string[];
  sales_count: number;
  crates_sold: number;
  plus_crates: number;
  crates_given: number;
  sales_value: number;
  avg_price: number | null;
  unpriced: number;
  by_size: { size: string; crates: number; value: number | null }[];
  top_buyers: { buyer: string; crates: number; value: number | null }[];
  received: Record<string, number>;
  waiting: number;
  supplies_used: { name: string; unit: string; qty: number; cost: number | null }[];
  water_used: number;
  daily: { day: string; eggs: number; broken: number; sold_eggs: number; mortality: number; value: number }[];
  staff: { who: string; added: number; changed: number }[];
};

type Public = Generated['public'];
/** A row of a table, e.g. Row<'sales'>. */
export type Row<T extends keyof Public['Tables']> = Public['Tables'][T]['Row'];
/** A row of a view, e.g. ViewRow<'v_sales'>. Every column of a view may be null. */
export type ViewRow<V extends keyof Public['Views']> = Public['Views'][V]['Row'];
/** The allowed words of a database list, e.g. Enum<'pay_method'> is 'cash' | 'momo' | 'bank' | 'cheque'. */
export type Enum<E extends keyof Public['Enums']> = Public['Enums'][E];
export { Constants } from './database.types';
