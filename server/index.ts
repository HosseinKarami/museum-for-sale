// Only addresses under /museum-for-sale/api/ reach this code. Cloudflare serves the page itself.
import { FIRST_YEAR, LAST_YEAR } from '../src/span.ts';
export { Storeroom } from './storeroom.ts';

const reply = (status: number, body: object) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } });

export default {
  async fetch(request, env, ctx): Promise<Response> {
    const { pathname, searchParams } = new URL(request.url);
    const page = pathname.replace('/museum-for-sale/api/', '');
    if (page !== 'exhibits' && page !== 'year') return reply(404, { error: 'Nothing here.' });
    if (request.method !== 'GET') return reply(405, { error: 'Only GET works here.' });
    // Our own page only, so nobody else spends the searches Shopify gives us.
    if (request.headers.get('Sec-Fetch-Site') !== 'same-origin') return reply(403, { error: 'This only answers its own page.' });
    const visitor = request.headers.get('CF-Connecting-IP') ?? 'local';
    if (!(await env.VISITOR_LIMIT.limit({ key: visitor })).success) return reply(429, { error: 'That was a lot of requests. Wait a minute, then try again.', busy: true });

    const room = ctx.exports.Storeroom.getByName('shopify');
    let answer;
    if (page === 'year') {
      const year = Number(searchParams.get('y'));
      if (!Number.isInteger(year) || year < FIRST_YEAR || year > LAST_YEAR) return reply(400, { error: `Type a year from ${FIRST_YEAR} to ${LAST_YEAR}.` });
      answer = await room.year(year);
    } else answer = await room.exhibits(searchParams.has('own'));
    return reply('error' in answer ? (answer.busy ? 503 : 502) : 200, answer);
  },
} satisfies ExportedHandler<Env>;
