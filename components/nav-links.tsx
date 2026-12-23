'use client';
import { Suspense } from 'react';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';

type Item = { href: string; label: string };
// Pages that can show an earlier day. Moving between them keeps the day chosen (FR-RPT-06).
const DATED = [
  '/dashboard',
  '/summary',
  '/eggs',
  '/birds',
  '/stock',
  '/sales',
  '/payments',
  '/expenses',
  '/money',
  '/water',
  '/reports',
];

function Links({ items, date }: { items: Item[]; date?: string | null }) {
  const path = usePathname();
  const dated = DATED.some((d) => path.startsWith(d));
  return (
    <nav>
      {items.map((i) => (
        <Link
          key={i.href}
          href={date && dated && DATED.includes(i.href) ? `${i.href}?date=${date}` : i.href}
          aria-current={path.startsWith(i.href) ? 'page' : undefined}
        >
          {i.label}
        </Link>
      ))}
    </nav>
  );
}
function WithDate({ items }: { items: Item[] }) {
  const d = useSearchParams().get('date');
  return <Links items={items} date={d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : null} />;
}
export function NavLinks({ items }: { items: Item[] }) {
  return (
    <Suspense fallback={<Links items={items} />}>
      <WithDate items={items} />
    </Suspense>
  );
}
