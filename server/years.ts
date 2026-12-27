// The last room: a real magazine from the year someone was born, and things the world met that year.
import type { Piece } from './catalog.ts';
import { DEBUTS, SAID, type Debut } from './debuts.ts';

/** A piece on the last wall, with a plain name and why it belongs to that year. */
export interface Find extends Piece {
  name: string;
  said: string;
}

type Search = (query: string) => Promise<Piece[]>;

export async function finds(year: number, search: Search): Promise<Find[]> {
  const [first, second] = DEBUTS[year] ?? [];
  const wall = await Promise.all([
    first ? debut(first, year, search) : null,
    magazine(year, search),
    // Before 1950 the third frame is a postcard somebody really sent.
    second ? debut(second, year, search) : postcard(year, search),
  ]);
  return wall.filter((find) => find !== null);
}

async function debut(entry: Debut, year: number, search: Search): Promise<Find | null> {
  const piece = matching(await search(entry[2]), entry);
  return piece ? { ...piece, name: entry[1], said: `${SAID[entry[0]]} ${year}` } : null;
}

const FAMOUS =
  /\b(vogue|life|look|time|national geographic|new yorker|vanity fair|rolling stone|the face|i-?d|gq|elle|harper'?s|saturday evening post|esquire|popular (mechanics|science)|fortune|tatler|punch|interview|newsweek|people|details|mojo|sports illustrated|ebony|jet|mad)\b/i;

/** A magazine people know, or any other from that year. */
async function magazine(year: number, search: Search): Promise<Find | null> {
  let spare: Piece | undefined;
  for (const words of [`vintage ${year} magazine issue`, `Vogue magazine ${year}`, `${year} magazine back issue`]) {
    const pieces = fromYear(await search(words), year).filter(({ title }) => !/postcard|\bcards?\b/i.test(title));
    const famous = pieces.find(({ title }) => FAMOUS.test(title));
    spare ??= pieces[0];
    if (famous) return { ...famous, name: famous.title, said: `Magazine from ${year}` };
  }
  return spare ? { ...spare, name: spare.title, said: `Magazine from ${year}` } : null;
}

async function postcard(year: number, search: Search): Promise<Find | null> {
  for (const words of [`${year} vintage postcard`, `postcard posted ${year}`]) {
    const piece = fromYear(await search(words), year).find(({ title }) => /postcard/i.test(title));
    if (piece) return { ...piece, name: piece.title, said: `Postcard from ${year}` };
  }
  return null;
}

// Things that only carry the name of what we want.
const MERCH = new RegExp(
  [
    'shirt|\\btees?\\b|hoodie|sweat|costume|cosplay|pajama|\\bsocks?\\b|\\bhat\\b|\\bcap\\b|\\bbags?\\b|backpack|\\btote\\b|wallet',
    '\\bmugs?\\b|tumbler|lunch ?box|coaster|clock|lamp|night ?light|blanket|towel|pillow|bedding|curtain|fabric|candle|ornament|magnet|slipmat',
    'poster|\\bprints?\\b|wall art|canvas|sticker|decal|patch|\\bpin\\b|key ?(chain|ring)|necklace|earring|bracelet|pendant',
    'svg|digital|download|pattern|cake|balloon|bookmark|notebook|journal|colou?ring|sheet music|songbook|study guide|summary|sparknotes',
    '\\bcase\\b|\\bskins?\\b|sleeve|charger|cable|adapter|battery|replacement|repair|\\bparts?\\b|empty|manual only|box only',
    'inspired|dupe|tribute|karaoke',
  ].join('|'),
  'i',
);

/** The first result that really is the thing: its words are in the title, and it isn't just printed on something. */
export function matching(pieces: Piece[], [kind, , , must]: Debut): Piece | null {
  const banned = must.split(' ').filter((word) => word.startsWith('-')).map((word) => word.slice(1));
  const choices = must.replace(/ -\S+/g, '').split('/').map((choice) => choice.split(' '));
  const right = ({ title, price, image }: Piece) => {
    const plain = ` ${title.toLowerCase().replaceAll('’', "'").replace(/[^a-z0-9&'.]+/g, ' ')} `;
    const has = (word: string) => ['', "'s", 's'].some((end) => plain.includes(` ${word}${end} `));
    const named = choices.find((choice) => choice.every(has));
    if (!named || banned.some(has) || NO_PHOTO.test(image)) return false;
    // "The Cat in the Hat" is no hat, so the thing's own name doesn't count.
    const rest = named.reduce((text, word) => text.replace(` ${word}`, ' '), plain);
    return !MERCH.test(rest) && price >= 300 && (kind !== 'album' || /vinyl|\d? ?lps?\b|\bcd\b|cassette|record/i.test(title));
  };
  return pieces.find(right) ?? null;
}

// Some shops use a drawing that says "no image" as the photo.
const NO_PHOTO = /no[-_ ]?(image|photo|pic)|placeholder|coming[-_ ]?soon|not[-_ ]?available|\.gif(\?|$)/i;

// Old magazines and postcards also carry the worst of their time. That doesn't go on this wall.
const UNWELCOME = /hitler|nazi|swastika|mussolini|third reich|\bkkk\b|klan|confederate|lynch|negro|coloured|\bcolored (people|boy|girl|man|woman)|minstrel|mammy|sambo|\bcoons?\b|golliwog|black ?face|dark(y|ie)|pickaninny|black americana|\brac(ist|ial)\b|squaw|massacre|execution|corpse|\briots?\b|insurrection|assassinat/i;

// New things that only print a year on themselves, copies, and magazines nobody expects in a museum.
const NOT_FROM_THEN =
  /shirt|\btees?\b|hoodie|sweat|birthday|anniversary|\bmugs?\b|tumbler|greeting|svg|digital|download|reprint|reproduction|replica|repro\b|retro|inspired|jersey|\bkit\b|personali[sz]ed|custom|sticker|born in|poster|\bprints?\b|necklace|pendant|bracelet|keychain|\bring\b|reissue|notebook|\bcirca\b|playboy|penthouse|hustler|nude|pin-?up/i;

export function fromYear(pieces: Piece[], year: number): Piece[] {
  // "1977" on its own: not part of a number like 19775, not "c1977", not "1977's" or "1977-1980".
  const named = new RegExp(`(^|[^\\da-z])${year}(?!\\d|['’]?s\\b|\\s?[-–/]\\s?\\d)`, 'i');
  return pieces.filter(({ title, price, image }) => {
    const others = (title.match(/(?<!\d)(1[89]\d\d|20[0-2]\d)(?!\d)/g) ?? []).filter((other) => Number(other) !== year);
    return named.test(title) && !others.length && !NOT_FROM_THEN.test(title) && !NO_PHOTO.test(image) && !UNWELCOME.test(title) && price >= 200;
  });
}
