// The big counter: how many years ago the visitor is standing.
import type { Exhibit } from './exhibits.ts';

const smooth = (t: number) => t * t * (3 - 2 * t);

/** Years ago at any point of the walk. Between rooms it runs down by factors, so billions pass as easily as decades. */
export function yearsAt(where: number, exhibits: Pick<Exhibit, 'years'>[], last = 0): number {
  const end = exhibits.length - 1;
  if (where <= 0) return exhibits[0]!.years;
  if (where >= end + 1) return last;
  const from = Math.floor(where);
  const t = smooth(Math.min(1, Math.max(0, (where - from - 0.12) / 0.76)));
  const a = exhibits[from]!.years;
  if (from === end) return Math.round(a + (last - a) * t);
  const b = exhibits[from + 1]!.years;
  if (t === 0) return a;
  if (t === 1) return b;
  return Math.round(Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t));
}

export const inWords = (years: number) => years.toLocaleString('en-US');

/** Archivo's letters go from narrow (62) to wide (125). Ten digits need narrow ones, two digits can stretch out. */
export const widthFor = (text: string) => Math.round(125 - ((Math.min(13, Math.max(2, text.length)) - 2) / 11) * 63);
