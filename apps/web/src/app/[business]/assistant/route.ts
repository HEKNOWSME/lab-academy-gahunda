import { SlugSchema } from '@gahunda/contract';
import { API_URL, offline } from '@/lib/api';
import { visitorHeaders } from '@/lib/visitor';

/**
 * Passes the question on and the answer back, line by line as it is written. A Server Action could not: it answers once,
 * at the end. The browser's Origin goes along, so the API's own check keeps other sites from asking in a visitor's name.
 */
export async function POST(request: Request, { params }: RouteContext<'/[business]/assistant'>): Promise<Response> {
  const { business } = await params;
  const origin = request.headers.get('origin');
  try {
    const res = await fetch(`${API_URL}/businesses/${SlugSchema.parse(business)}/assistant`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...(await visitorHeaders()) },
      body: await request.text(),
      cache: 'no-store',
      // Someone who closes the page ends this request, that ends the API's, and that stops the model.
      signal: request.signal,
    });
    return new Response(res.body, { status: res.status, headers: { 'content-type': res.headers.get('content-type') ?? 'application/json', 'cache-control': 'no-store, no-transform', 'x-accel-buffering': 'no' } });
  } catch {
    return Response.json(offline, { status: 503 });
  }
}
