'use client';

import type { Board } from '@gahunda/contract';
import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useBoard } from '@/lib/use-board';

/** The public stream has no names, so it only says "something changed": the page then asks for the list with its own rights. */
export function FollowQueue({ business, initial }: { business: string; initial: Board }) {
  const { board, live } = useBoard(business, initial);
  const router = useRouter();
  const now = JSON.stringify(board);
  const shown = useRef(now);
  useEffect(() => {
    if (shown.current === now) return;
    shown.current = now;
    router.refresh();
  }, [now, router]);
  return live ? null : (
    <p role="alert" className="text-sm text-alert">
      The connection is lost: what colleagues do is not shown here until it is back.
    </p>
  );
}
