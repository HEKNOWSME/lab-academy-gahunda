/** @module-tag lab28 */
import { connectMcpClient } from '@nestjs/mcp/testing';
import type { Client } from '@modelcontextprotocol/client';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, MONDAY, type TestApp } from './app.js';

let t: TestApp;
let client: Client;
beforeAll(async () => {
  t = await createTestApp();
  client = await connectMcpClient(t.app);
});
afterAll(async () => {
  await client.close();
  await t.close();
});
beforeEach(async () => {
  t.at(MONDAY);
  await t.reset();
});
const use = (name: string, args: Record<string, unknown> = {}) => client.callTool({ name, arguments: args });

it('shows other people’s agents four tools, and says that none of them changes anything', async () => {
  const { tools } = await client.listTools();
  expect(tools.map((tool) => tool.name).sort()).toEqual(['free-times', 'get-business', 'list-businesses', 'offer-time']);
  expect(tools.every((tool) => tool.annotations?.readOnlyHint)).toBe(true);
});

it('leads an agent from the list to a link that a person opens', async () => {
  const list = await use('list-businesses');
  expect(list.structuredContent).toMatchObject({ businesses: [{ slug: 'ineza-clinic' }, { slug: 'remera-five' }, { slug: 'studio-nyota' }] });
  const studio = await use('get-business', { business: 'studio-nyota' });
  expect(studio.structuredContent).toMatchObject({ name: 'Studio Nyota', timeZone: 'Africa/Kigali', services: [{ name: 'Box braids', deposit: { amount: 10_000 } }, { name: 'Cut', minutes: 45 }] });
  const free = await use('free-times', { business: 'studio-nyota', service: 'Cut', day: '2027-01-05', part: 'evening' });
  expect(free.structuredContent).toEqual({ service: 'Cut', day: '2027-01-05', times: ['17:00', '17:30', '18:00'] });
  const { id } = (await t.business('studio-nyota')).services.find((s) => s.name === 'Cut')!;
  const offer = await use('offer-time', { business: 'studio-nyota', service: 'Cut', day: '2027-01-05', time: '17:30' });
  expect(offer.structuredContent).toEqual({ service: 'Cut', day: '2027-01-05', time: '17:30', link: `http://web.test/studio-nyota?service=${id}&day=2027-01-05&time=17%3A30#time` });
  expect(await t.prisma.booking.count()).toBe(0);
});

it('answers a mistake with what to try instead', async () => {
  const wrong = await use('offer-time', { business: 'studio-nyota', service: 'Shave', day: '2027-01-05', time: '10:00' });
  expect(wrong).toMatchObject({ isError: true, content: [{ text: 'There is no service "Shave". Services: Box braids, Cut' }] });
  expect(await use('get-business', { business: 'nobody' })).toMatchObject({ isError: true, content: [{ text: 'No such business' }] });
});

describe('over HTTP', () => {
  const list = (headers: Record<string, string> = {}) =>
    t.call('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }, headers: { accept: 'application/json, text/event-stream', ...headers } });

  it('needs no sign-in, but refuses pages of other sites', async () => {
    expect((await fetch(`${t.url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' })).status).toBe(200);
    expect((await list({ origin: 'https://evil.example' })).status).toBe(403);
  });

  it('has a limit for an agent in a loop', async () => {
    const visitor = { 'x-visitor-ip': '203.0.113.9' };
    const statuses = await Promise.all(Array.from({ length: 125 }, () => fetch(`${t.url}/mcp`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...visitor, 'x-proxy-secret': process.env.PROXY_SECRET! }, body: '{"jsonrpc":"2.0","id":1,"method":"tools/list","params":{}}' }).then((r) => r.status)));
    expect([statuses.filter((s) => s === 200).length, statuses.filter((s) => s === 429).length]).toEqual([120, 5]);
  });
});
