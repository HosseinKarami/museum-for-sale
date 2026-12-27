// Talks to Shopify's Global Catalog. Everyone sees the same exhibits, so a busy day costs little:
// a few shared requests every ten minutes, and one small one for each visitor who walks in.
// With a key and a catalog ID the links earn. Without them everything still works, unpaid.

const ENDPOINT = 'https://catalog.shopify.com/api/ucp/mcp';
const PROFILE = 'https://shopify.dev/ucp/agent-profiles/examples/2026-08-25/valid-with-capabilities.json';
/** Looking things up by ID gives links that earn only in Shopify's draft version. Searching doesn't need it. */
const DRAFT = 'https://shopify.dev/ucp/agent-profiles/draft/valid-with-capabilities.json';
/** Cloudflare sends no User-Agent of its own, and Shopify refuses the key without one. */
const HEADERS = { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream', 'User-Agent': 'catalog-client/1.0' };
/** Shopify's limit is 5 requests a second. */
const GAP_MS = 210;
/** Catalog rules: prices and stock may be reused for 10 minutes. */
export const FRESH_MS = 10 * 60 * 1000;
/** How many products one lookup may ask for. */
const LOOKUP_SIZE = { paid: 50, unpaid: 10 };
const MAX_WAITING = 60;
/** With more requests than this in line, visitors share links instead of getting their own. */
const CALM = 5;
/** After the paid way fails, how long to leave it alone. */
const PAUSE_MS = 60 * 1000;

/** From .env on this computer, and from Cloudflare's secrets online. */
export interface Keys {
  SHOPIFY_CLIENT_ID?: string;
  SHOPIFY_CLIENT_SECRET?: string;
  SHOPIFY_CATALOG_ID?: string;
}

export interface Piece {
  /** The number at the end of Shopify's variant ID. */
  id: string;
  title: string;
  store: string;
  /** Minor units: 4999 is $49.99. */
  price: number;
  /** Exactly as the catalog returned it. Changing it cancels the commission. */
  url: string;
  image: string;
  /** The link is tracked, so the page has to say that we may earn. */
  earns: boolean;
  /** Shopify calls it a paid placement, so it has to be labelled. The rate itself never leaves the server. */
  promoted: boolean;
}

export interface RawVariant {
  id?: string;
  url?: string;
  seller?: { name?: string };
  price?: { amount?: number; currency?: string };
  availability?: { available?: boolean };
  media?: { type?: string; url?: string }[];
  placement?: { type?: string; commission?: { percentage?: { value?: number } } };
}
export interface RawProduct {
  title?: string;
  media?: { type?: string; url?: string }[];
  variants?: RawVariant[];
}
export interface RawAnswer {
  products?: RawProduct[];
  messages?: { code?: string; content?: string }[];
}

const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const fromBase64Url = (text: string) => atob(text.replaceAll('-', '+').replaceAll('_', '/'));
const byId = (ids: string[]) => ({ ids: ids.map((id) => `gid://shopify/ProductVariant/${id}`) });

export class Busy extends Error {}

export class Catalog {
  readonly #keys: Keys;
  readonly #gap: number;
  #memory = new Map<string, { at: number; answer: Promise<Piece[]> }>();
  #line: Promise<unknown> = Promise.resolve();
  #waiting = 0;
  #pass: { token: string; until: number } | null = null;
  #passRequest: Promise<string> | null = null;
  #unpaidUntil = 0;

  constructor(keys: Keys = {}, gap = GAP_MS) {
    this.#keys = keys;
    this.#gap = gap;
  }

  get canEarn(): boolean {
    return Boolean(this.#keys.SHOPIFY_CLIENT_ID && this.#keys.SHOPIFY_CLIENT_SECRET && this.#keys.SHOPIFY_CATALOG_ID);
  }

  /** The pieces that can be bought right now, by ID. Sold ones are simply absent. */
  lookup(ids: string[]): Promise<Piece[]> {
    return this.#preferPaid(async (paid) => {
      const size = LOOKUP_SIZE[paid ? 'paid' : 'unpaid'];
      const groups: string[][] = [];
      for (let i = 0; i < ids.length; i += size) groups.push(ids.slice(i, i + size));
      return (await Promise.all(groups.map((group) => this.#remember('lookup_catalog', byId(group), paid)))).flat();
    });
  }

  /**
   * The same pieces, asked again for one visitor. The memory is shared by everyone and each answer carries
   * its own click ID, so this gives the visitor links of their own. Null when there is nothing to gain or no time.
   */
  async lookupAfresh(ids: string[]): Promise<Piece[] | null> {
    if (!ids.length || !this.#earning || this.#waiting > CALM) return null;
    return toPieces(await this.ask('lookup_catalog', byId(ids.slice(0, LOOKUP_SIZE.paid)), true).catch(() => ({})));
  }

  search(query: string): Promise<Piece[]> {
    const catalog = { query, filters: { ships_to: { country: 'US' }, available: true, media: [{ type: 'image' }] }, pagination: { limit: 10 } };
    return this.#preferPaid((paid) => this.#remember('search_catalog', catalog, paid));
  }

  // ---- Earning ----

  get #earning(): boolean {
    return this.canEarn && Date.now() >= this.#unpaidUntil;
  }

  /** A problem with the key may cost a commission, but never the museum. */
  async #preferPaid<T>(work: (paid: boolean) => Promise<T>): Promise<T> {
    if (this.#earning) {
      try {
        return await work(true);
      } catch (error) {
        if (error instanceof Busy) throw error;
        if (this.#earning) console.warn(`[earning] ${(error as Error).message}. Showing everything without earning for a minute.`);
        this.#unpaidUntil = Date.now() + PAUSE_MS;
      }
    }
    return work(false);
  }

  /** Swaps the key for a pass that lasts about an hour, and reuses it until shortly before it ends. */
  async #accessToken(): Promise<string> {
    if (this.#pass && Date.now() < this.#pass.until) return this.#pass.token;
    this.#passRequest ??= this.#requestToken().finally(() => (this.#passRequest = null));
    return this.#passRequest;
  }

  async #requestToken(): Promise<string> {
    const response = await fetch('https://api.shopify.com/auth/access_token', {
      method: 'POST',
      headers: HEADERS,
      body: JSON.stringify({ client_id: this.#keys.SHOPIFY_CLIENT_ID, client_secret: this.#keys.SHOPIFY_CLIENT_SECRET, grant_type: 'client_credentials' }),
      signal: AbortSignal.timeout(10_000),
    });
    const token = response.ok ? ((await response.json()) as { access_token?: string }).access_token : undefined;
    if (!token) throw new Error(`Shopify refused the key (HTTP ${response.status}), so check SHOPIFY_CLIENT_ID and SHOPIFY_CLIENT_SECRET`);
    let ends = Date.now() + 50 * 60 * 1000;
    try {
      const { exp } = JSON.parse(fromBase64Url(token.split('.')[1] ?? '')) as { exp?: number };
      if (exp) ends = exp * 1000;
    } catch {
      // Not readable, so keep the cautious guess.
    }
    this.#pass = { token, until: ends - 3 * 60 * 1000 };
    return token;
  }

  // ---- Shopify ----

  #remember(tool: string, catalog: object, paid: boolean): Promise<Piece[]> {
    const key = `${paid} ${tool} ${JSON.stringify(catalog)}`;
    const known = this.#memory.get(key);
    if (known && Date.now() - known.at < FRESH_MS) return known.answer;
    if (this.#waiting >= MAX_WAITING) return Promise.reject(new Busy('Too many people are asking right now.'));
    const entry = { at: Date.now(), answer: this.ask(tool, catalog, paid).then((answer) => toPieces(answer) ?? []) };
    this.#memory.set(key, entry);
    entry.answer.catch(() => this.#memory.get(key) === entry && this.#memory.delete(key));
    while (this.#memory.size > 400) this.#memory.delete(this.#memory.keys().next().value!);
    return entry.answer;
  }

  /** One request at a time leaves this line, so the limit holds for all visitors together. */
  #turn(): Promise<void> {
    this.#waiting++;
    const mine = this.#line.then(() => void this.#waiting--);
    this.#line = mine.then(() => sleep(this.#gap));
    return mine;
  }

  async ask(tool: string, catalog: object, paid: boolean): Promise<RawAnswer> {
    let refused = 0;
    for (let attempt = 0; attempt < 4; attempt++) {
      const token = paid ? await this.#accessToken() : '';
      await this.#turn();
      const response = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { ...HEADERS, ...(token && { Authorization: `Bearer ${token}` }) },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 1,
          method: 'tools/call',
          params: {
            name: tool,
            arguments: {
              meta: { 'ucp-agent': { profile: paid && tool === 'lookup_catalog' ? DRAFT : PROFILE } },
              catalog: { ...catalog, ...(paid && { catalog_id: this.#keys.SHOPIFY_CATALOG_ID }), context: { address_country: 'US', currency: 'USD' } },
            },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      if (response.status === 401 && paid && !refused++) {
        this.#pass = null;
        continue;
      }
      if (response.status === 429) {
        await sleep(700 * (attempt + 1));
        continue;
      }
      if (!response.ok) throw new Error(`Shopify answered HTTP ${response.status}`);
      const answer = ((await response.json()) as { result?: { structuredContent?: RawAnswer } }).result?.structuredContent;
      if (!answer?.products) throw new Error('Shopify sent no product list');
      const problem = paid ? answer.messages?.find(({ code }) => code === 'unauthorized' || code === 'failed') : undefined;
      if (problem?.code === 'failed' && attempt < 2) continue; // Shopify couldn't check the enrolment and says to retry
      if (problem) console.warn(`[earning] Not earning: ${problem.content ?? problem.code}`);
      return answer;
    }
    throw new Busy('Shopify is limiting requests.');
  }
}

const toPieces = (answer: RawAnswer): Piece[] | null => answer.products?.flatMap(toPiece) ?? null;

/** Drops anything that can't be sold honestly: sold out, no US price, no store link or no photo. */
export function toPiece(product: RawProduct): Piece[] {
  const variant = product.variants?.[0];
  const { amount, currency } = variant?.price ?? {};
  const url = variant?.url ?? '';
  const image = [...(variant?.media ?? []), ...(product.media ?? [])].find((m) => m.type === 'image' && m.url?.startsWith('https://'))?.url;
  if (!variant?.id || variant.availability?.available === false || currency !== 'USD' || !amount || !url.startsWith('https://') || !image) return [];
  return [
    {
      id: variant.id.split('?')[0]!.split('/').pop()!,
      title: (product.title ?? '').replace(/<[^>]+>/g, '').trim(),
      store: variant.seller?.name?.trim() || new URL(url).hostname.replace(/^www\./, ''),
      price: amount,
      url,
      image,
      earns: Boolean(variant.placement) || /[?&]shclid=/.test(url),
      promoted: Boolean(variant.placement),
    },
  ];
}
