'use client';

import { BoardSchema, type Board } from '@gahunda/contract';
import { useEffect, useState } from 'react';

/** The server gives a sign of life every 20 seconds. When Wi-Fi drops, a connection does not fail: it goes silent. */
const SILENCE_MS = 45_000;

/** The queue as it is now, and whether we would hear of a change. */
export function useBoard(business: string, initial: Board): { board: Board; live: boolean } {
  const [board, setBoard] = useState(initial);
  const [live, setLive] = useState(true);

  useEffect(() => {
    let source: EventSource | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const open = () => {
      source?.close();
      source = new EventSource(`/${business}/board/live`);
      source.onmessage = ({ data }) => {
        heard();
        const parsed = BoardSchema.safeParse(JSON.parse(data));
        if (parsed.success) setBoard(parsed.data);
      };
      source.addEventListener('beat', heard);
      source.onerror = () => lost(5_000);
      again(SILENCE_MS);
    };
    /** Connects again after a while, unless something is heard first. */
    const again = (ms: number) => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        setLive(false);
        open();
      }, ms);
    };
    const heard = () => {
      setLive(true);
      again(SILENCE_MS);
    };
    const lost = (ms: number) => {
      setLive(false);
      again(ms);
    };
    const offline = () => lost(SILENCE_MS);
    open();
    window.addEventListener('offline', offline);
    window.addEventListener('online', open);
    return () => {
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', open);
      clearTimeout(timer);
      source?.close();
    };
  }, [business]);

  return { board, live };
}
