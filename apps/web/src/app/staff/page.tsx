import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { getMe } from '@/lib/session';

export default function Page() {
  return (
    <Suspense fallback={<p role="status">Opening…</p>}>
      <FirstBusiness />
    </Suspense>
  );
}

async function FirstBusiness() {
  const { businesses } = await getMe();
  if (businesses[0]) redirect(`/staff/${businesses[0].slug}`);
  return <p>Your account does not belong to a business yet. Ask its owner to add you.</p>;
}
