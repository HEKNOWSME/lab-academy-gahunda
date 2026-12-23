import { BoardSchema } from '@gahunda/contract';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { api } from '@/lib/api';
import { getBusiness } from '@/lib/businesses';
import { LiveBoard } from './live-board';

export const metadata: Metadata = { title: 'Waiting room' };

export default function Page(props: PageProps<'/[business]/board'>) {
  return (
    <Suspense fallback={<p role="status">Opening the waiting room…</p>}>
      <WaitingRoom {...props} />
    </Suspense>
  );
}

async function WaitingRoom({ params }: PageProps<'/[business]/board'>) {
  const { business: slug } = await params;
  const business = await getBusiness(slug);
  if (!business?.queue) notFound();
  const res = await api(BoardSchema, `/businesses/${slug}/queue`);
  if (!res.ok) return <p role="alert">{res.problem.detail ?? res.problem.title}</p>;
  return (
    <div className="grid gap-8">
      <h1 className="text-xl font-semibold text-quiet">{business.name}, waiting room</h1>
      <LiveBoard business={slug} initial={res.data} />
    </div>
  );
}
