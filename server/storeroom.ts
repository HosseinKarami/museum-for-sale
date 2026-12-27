import { DurableObject } from 'cloudflare:workers';
import { EXHIBITS } from '../src/exhibits.ts';
import { Busy, Catalog, type Piece } from './catalog.ts';
import { finds, type Find } from './years.ts';

export type Reply<T> = T | { error: string; busy: boolean };

/** There is only ever one of these, so every visitor shares the same answers and the same limit. */
export class Storeroom extends DurableObject<Env> {
  readonly #catalog = new Catalog(this.env);

  /** For each exhibit, the first of our picks that is still for sale. Null means it was sold. */
  exhibits(own: boolean): Promise<Reply<{ pieces: Record<string, Piece | null> }>> {
    return this.#safely(async () => {
      const picks = EXHIBITS.flatMap((exhibit) => exhibit.picks);
      const answer = (own && (await this.#catalog.lookupAfresh(picks))) || (await this.#catalog.lookup(picks));
      const found = new Map(answer.map((piece) => [piece.id, piece]));
      return { pieces: Object.fromEntries(EXHIBITS.map((exhibit) => [exhibit.key, exhibit.picks.map((id) => found.get(id)).find(Boolean) ?? null])) };
    });
  }

  year(year: number): Promise<Reply<{ pieces: Find[] }>> {
    return this.#safely(async () => {
      const pieces = await finds(year, (query) => this.#catalog.search(query));
      // Searches are shared for ten minutes, so ask once more for links that belong to this visitor.
      const own = new Map((await this.#catalog.lookupAfresh(pieces.map(({ id }) => id)))?.map((piece) => [piece.id, piece]));
      return {
        pieces: pieces.map((find) => {
          const { url, price, earns, promoted } = own.get(find.id) ?? find;
          return { ...find, url, price, earns, promoted: promoted || find.promoted };
        }),
      };
    });
  }

  async #safely<T>(work: () => Promise<T>): Promise<Reply<T>> {
    try {
      return await work();
    } catch (error) {
      return { error: (error as Error).message, busy: error instanceof Busy };
    }
  }
}
