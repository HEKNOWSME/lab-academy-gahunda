import { SlugSchema } from '@gahunda/contract';
import { API_URL } from '@/lib/api';
import { visitorHeaders } from '@/lib/visitor';

/**
 * Passes the API's live stream on, so the browser talks to one site only. Where a function may not run for ever
 * (Vercel stops it after five minutes) the browser simply connects again and is sent the whole board.
 */
export async function GET(request: Request, { params }: RouteContext<'/[business]/board/live'>): Promise<Response> {
  const slug = SlugSchema.safeParse((await params).business);
  if (!slug.success) return new Response(null, { status: 404 });
  try {
    // The signal ends the API's side too, when the screen is switched off.
    const res = await fetch(`${API_URL}/businesses/${slug.data}/queue/live`, { headers: await visitorHeaders(), cache: 'no-store', signal: request.signal });
    if (!res.ok || !res.body) return new Response(null, { status: res.status });
    return new Response(res.body, { headers: { 'content-type': 'text/event-stream', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
  } catch {
    return new Response(null, { status: 503 });
  }
}
