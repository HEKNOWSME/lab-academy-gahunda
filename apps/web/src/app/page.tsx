import Link from 'next/link';
import { Suspense } from 'react';
import { getBusinesses } from '@/lib/businesses';

export default function Home() {
  return (
    <div className="grid gap-6">
      <h1 className="text-3xl font-semibold text-balance">Who would you like to book?</h1>
      {/* With the API up, the list is part of the page itself. Without it, the build still works and visitors get the list later. */}
      <Suspense fallback={<p role="status">Opening the list…</p>}>
        <Businesses />
      </Suspense>
    </div>
  );
}

async function Businesses() {
  const businesses = await getBusinesses();
  if (!businesses.length) return <p className="text-quiet">The list is not available right now. Please try again in a minute.</p>;
  return (
    <ul className="grid gap-3">
      {businesses.map((b) => (
        <li key={b.slug}>
          <Link href={`/${b.slug}`} className="grid gap-1 rounded-2xl border border-line bg-card p-4 hover:border-brand">
            <span className="text-lg font-semibold">{b.name}</span>
            <span className="text-quiet">{b.about}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
