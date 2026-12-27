import '@fontsource-variable/archivo/wdth.css';
import './style.css';
import type { Piece } from '../server/catalog.ts';
import type { Find } from '../server/years.ts';
import { EXHIBITS, HALL_WALL, LAST_WALL } from './exhibits.ts';
import { Gallery } from './gallery.ts';
import { buildRelief, loadPhoto } from './relief.ts';
import { FIRST_YEAR, LAST_YEAR } from './span.ts';
import { inWords, widthFor, yearsAt } from './time.ts';

const $ = <T extends HTMLElement>(selector: string) => document.querySelector<T>(selector)!;
const make = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
};
const dollars = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: cents % 100 ? 2 : 0 });

/** Shopify asks for both: say that we may earn, and mark what pays. */
const DISCLOSURE = 'We may earn a commission if you buy.';
/** Prices may be shown for ten minutes. After that, ask again. */
const TEN_MINUTES = 10 * 60 * 1000;

const LAST = EXHIBITS.length;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const rooms = $('#rooms');
const plan = $('#plan');
const number = $('#number');
const unit = $('#unit');
const counter = $('#counter');
const upright = matchMedia('(max-aspect-ratio: 9/10)');

// ---- The labels ----

const sections = [$('#entrance')];
const offers: HTMLElement[] = [];
const paid: HTMLElement[] = [];
EXHIBITS.forEach((exhibit, i) => {
  const section = make('section');
  section.id = exhibit.key;
  section.dataset.room = String(i);
  const label = make('article', `label ${i % 2 ? 'exhibit-left' : 'exhibit-right'}`);
  const offer = make('p', 'offer', 'Asking the shop for the price…');
  const disclosure = make('p', 'paid');
  label.append(make('h2', '', exhibit.name), make('p', 'age', exhibit.age), make('p', 'text', exhibit.text), offer, disclosure, make('p', 'source', 'Age and origin come from the seller.'));
  offers.push(offer);
  paid.push(disclosure);
  section.append(label);
  rooms.append(section);
  sections.push(section);
});

const lastRoom = make('section');
lastRoom.id = 'your-year';
lastRoom.dataset.room = String(LAST);
lastRoom.innerHTML = `
  <div class="label year">
    <form id="year-form">
      <label for="year">What year were you born?</label>
      <div class="row"><input id="year" name="year" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" autocomplete="off" placeholder="1977" required><button>Show me</button></div>
    </form>
    <p id="year-note" role="status">We'll hang three things that year gave the world.</p>
    <p id="year-paid" class="paid"></p>
    <ol id="year-list"></ol>
  </div>`;
rooms.append(lastRoom);
sections.push(lastRoom);

// ---- The floor plan ----

const doors = sections.map((_, i) => {
  const room = i - 1;
  const button = make('button');
  button.type = 'button';
  button.style.setProperty('--wall', room < 0 ? HALL_WALL : room === LAST ? LAST_WALL : EXHIBITS[room]!.wall);
  button.setAttribute('aria-label', room < 0 ? 'Entrance' : room === LAST ? 'Your year' : EXHIBITS[room]!.name);
  button.title = button.getAttribute('aria-label')!;
  button.addEventListener('click', () => goTo(room));
  plan.append(button);
  return button;
});

const sectionHeight = () => sections[1]!.offsetTop - sections[0]!.offsetTop;
function goTo(room: number): void {
  scrollTo({ top: (room + 1) * sectionHeight(), behavior: 'instant' });
}
$('#home').addEventListener('click', (event) => {
  event.preventDefault();
  goTo(-1);
});
addEventListener('keydown', (event) => {
  if (event.target instanceof HTMLInputElement || $<HTMLDialogElement>('#about').open) return;
  const step = { ArrowRight: 1, ArrowDown: 1, PageDown: 1, ' ': 1, ArrowLeft: -1, ArrowUp: -1, PageUp: -1 }[event.key];
  if (!step || (event.key === ' ' && event.target instanceof HTMLButtonElement)) return;
  event.preventDefault();
  goTo(Math.min(LAST, Math.max(-1, Math.round(wanted) + step)));
});
$('#about-open').addEventListener('click', () => $<HTMLDialogElement>('#about').showModal());

// ---- The building ----

let gallery: Gallery | null = null;
try {
  gallery = new Gallery($<HTMLCanvasElement>('#view'), EXHIBITS, calm);
} catch {
  // No 3D here, so the labels carry the museum with plain photos.
  document.documentElement.classList.add('flat');
}
if (gallery) {
  const building = gallery;
  new ResizeObserver(() => building.resize()).observe($('#stage'));
}

let pieces: Record<string, Piece | null> | null = null;
let askedAt = 0;
let own = false;
let asking = false;
let working = false;
/** The piece on each plinth, or the one whose photo didn't load. */
const tried = new Map<number, string>();

async function fetchPieces(): Promise<void> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}api/exhibits`);
    const answer = (await response.json()) as { pieces?: Record<string, Piece | null>; error?: string };
    if (!answer.pieces) throw new Error(answer.error);
    show(answer.pieces);
    if (active >= 0) void freshen();
  } catch {
    offers.forEach((offer) => (offer.textContent = 'The shop didn’t answer. Reload the page to try again.'));
  }
}

function show(answer: Record<string, Piece | null>): void {
  pieces = answer;
  askedAt = Date.now();
  EXHIBITS.forEach((exhibit, i) => fillOffer(i, answer[exhibit.key] ?? null));
}

/**
 * The first answer is shared by everyone, so it's quick. Whoever walks in gets links of their own,
 * and new prices when the old ones are ten minutes old.
 */
async function freshen(): Promise<void> {
  if (!pieces || asking) return;
  const shared = !own && Object.values(pieces).some((piece) => piece?.earns);
  if (!shared && Date.now() - askedAt < TEN_MINUTES) return;
  asking = true;
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}api/exhibits?own`);
    const answer = (await response.json()) as { pieces?: Record<string, Piece | null> };
    if (answer.pieces) show(answer.pieces);
  } catch {
    // The links and prices that are already there still work.
  }
  own = true;
  asking = false;
}

/** The link stays exactly as Shopify made it. */
function sell(link: HTMLAnchorElement, piece: Piece): void {
  link.href = piece.url;
  link.target = '_blank';
  link.rel = piece.promoted ? 'sponsored noopener' : 'noopener';
}
/** Some paid products are sold on Shop's own page, so say where the link goes. */
/** What to say about money. "Promoted" covers the whole group, so with a mix the pieces are marked one by one. */
const disclose = (group: Piece[]): (string | Node)[] => [
  ...(group.length && group.every((piece) => piece.promoted) ? [make('strong', '', 'Promoted'), ' '] : []),
  ...(group.some((piece) => piece.earns) ? [DISCLOSURE] : []),
];
const seller = (piece: Piece) => `from ${piece.store}${new URL(piece.url).hostname === 'shop.com' ? ', on Shop' : ''}`;

function fillOffer(room: number, piece: Piece | null): void {
  const offer = offers[room]!;
  paid[room]!.replaceChildren(...disclose(piece ? [piece] : []));
  if (!piece) {
    offer.textContent = 'Sold, or off sale for now.';
    return;
  }
  // Kept in place when it changes, so a keyboard visitor doesn't lose it.
  let link = offer.querySelector<HTMLAnchorElement>('.buy');
  if (!link) offer.replaceChildren((link = make('a', 'buy')), make('span', 'store'));
  sell(link, piece);
  link.textContent = `Buy it for ${dollars(piece.price)}`;
  offer.querySelector('.store')!.textContent = seller(piece);
  if (!gallery) {
    const label = offer.closest('article')!;
    const photo = label.querySelector('img') ?? make('img');
    photo.loading = 'lazy';
    photo.src = piece.image;
    photo.alt = piece.title;
    label.prepend(photo);
  }
}

/** Builds the nearest missing exhibit, one at a time, so walking stays smooth. */
async function prepare(): Promise<void> {
  if (!gallery || !pieces || working) return;
  const next = EXHIBITS.map((_, i) => i)
    .filter((i) => pieces![EXHIBITS[i]!.key] && tried.get(i) !== pieces![EXHIBITS[i]!.key]!.id && i > where - 2 && i < where + 4)
    .sort((a, b) => Math.abs(a - where - 0.3) - Math.abs(b - where - 0.3))[0];
  if (next === undefined) return;
  working = true;
  const exhibit = EXHIBITS[next]!;
  const piece = pieces[exhibit.key]!;
  tried.set(next, piece.id);
  try {
    const photo = await loadPhoto(piece.image, 1200);
    await photo.decode().catch(() => {});
    gallery.place(next, exhibit, buildRelief(photo, piece.image, exhibit));
    sections[next + 1]!.dataset.placed = '';
  } catch {
    // The label still says what it is and where to buy it.
  }
  working = false;
}

// ---- The last room ----

let bornAgo = 0;
let shownAgo = 0;
let asked = 0;
const thisYear = new Date().getFullYear();

async function showYear(year: number): Promise<void> {
  const mine = ++asked;
  const note = $('#year-note');
  const list = $('#year-list');
  const disclosure = $('#year-paid');
  if (!(year >= FIRST_YEAR && year <= LAST_YEAR)) {
    note.textContent = `Type a year from ${FIRST_YEAR} to ${LAST_YEAR}.`;
    return;
  }
  bornAgo = thisYear - year;
  document.documentElement.dataset.born = '';
  history.replaceState(null, '', `#${year}`);
  note.textContent = `Looking through ${year}…`;
  list.replaceChildren();
  disclosure.textContent = '';
  for (let i = 0; i < 3; i++) gallery?.hang(i, null);
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}api/year?y=${year}`);
    const answer = (await response.json()) as { pieces?: Find[]; error?: string };
    if (mine !== asked) return;
    if (!answer.pieces) throw new Error(answer.error);
    note.textContent = answer.pieces.length ? `${year} gave us these. All for sale today:` : `Nothing from ${year} is for sale right now. Try another year.`;
    disclosure.replaceChildren(...disclose(answer.pieces));
    const mixed = !answer.pieces.every((piece) => piece.promoted);
    answer.pieces.forEach((piece, i) => {
      const item = make('li');
      const link = make('a', '', piece.name);
      link.title = piece.title;
      sell(link, piece);
      item.append(link, make('span', 'said', piece.said), make('span', 'from', `${mixed && piece.promoted ? 'Promoted, ' : ''}${dollars(piece.price)} ${seller(piece)}`));
      list.append(item);
      // Hang them from the middle out when there are fewer than three.
      const spot = answer.pieces!.length === 1 ? 1 : i;
      void loadPhoto(piece.image, 900).then((photo) => mine === asked && gallery?.hang(spot, photo), () => {});
    });
  } catch {
    if (mine === asked) note.textContent = 'The shops didn’t answer. Try again in a minute.';
  }
}
$<HTMLFormElement>('#year-form').addEventListener('submit', (event) => {
  event.preventDefault();
  $('#year').blur();
  void showYear(Number($<HTMLInputElement>('#year').value));
});

// ---- Walking ----

let wanted = -1;
let where = -1;
let active = NaN;
let shownText = '';
let before = performance.now();

/** The number keeps to the side without the exhibit, and crosses over between rooms. */
function placeCounter(): void {
  const at = Math.min(LAST - 1, Math.max(0, where));
  const t = Math.min(1, Math.max(0, (at - Math.floor(at) - 0.25) / 0.5));
  const slide = t * t * (3 - 2 * t);
  const side = Math.floor(at) % 2 ? 1 - slide : slide;
  const room = innerWidth - counter.offsetWidth - counter.offsetLeft * 2;
  counter.style.transform = upright.matches || where > LAST - 0.5 ? '' : `translateX(${(side * Math.max(0, room)).toFixed(1)}px)`;
}

function showCounter(): void {
  const years = where > LAST - 0.02 ? Math.round(shownAgo) : yearsAt(where, EXHIBITS, Math.round(shownAgo));
  const text = years ? inWords(years) : 'Now';
  if (text === shownText) return;
  shownText = text;
  number.textContent = text;
  number.style.fontVariationSettings = `"wdth" ${widthFor(text)}`;
  unit.textContent = years === 0 ? '' : years === 1 ? 'year ago' : 'years ago';
}

function enter(room: number): void {
  active = room;
  sections.forEach((section, i) => section.toggleAttribute('data-active', i - 1 === room));
  doors.forEach((door, i) => (i - 1 === room ? door.setAttribute('aria-current', 'location') : door.removeAttribute('aria-current')));
  document.documentElement.dataset.place = room < 0 ? 'hall' : room === LAST ? 'last' : 'room';
  if (room >= 0 && room < LAST) void freshen();
}

function frame(now: number): void {
  const passed = Math.min(0.05, (now - before) / 1000);
  before = now;
  wanted = Math.min(LAST, Math.max(-1, scrollY / sectionHeight() - 1));
  if (calm) where = Math.round(wanted);
  else {
    const step = (wanted - where) * (1 - Math.exp(-passed * 2.6));
    // Long jumps on the floor plan become a fast walk, not a blur.
    where += Math.max(-passed * 4.5, Math.min(passed * 4.5, step));
    if (Math.abs(wanted - where) < 0.0004) where = wanted;
  }
  shownAgo += (bornAgo - shownAgo) * (1 - Math.exp(-passed * 4));
  const near = Math.round(where);
  const room = Math.abs(where - near) < 0.32 ? near : NaN;
  if (!Object.is(room, active)) enter(room);
  showCounter();
  placeCounter();
  gallery?.draw(where, now / 1000, passed);
  void prepare();
  requestAnimationFrame(frame);
}

/** A link like #1977 goes straight to that year, also when the museum is already open. */
function openYear(): boolean {
  const year = /^#(\d{4})$/.exec(location.hash)?.[1];
  if (!year) return false;
  goTo(LAST);
  $<HTMLInputElement>('#year').value = year;
  void showYear(Number(year));
  return true;
}
addEventListener('hashchange', openYear);
if (openYear()) where = LAST - 1;
else {
  const room = EXHIBITS.findIndex((exhibit) => `#${exhibit.key}` === location.hash);
  if (room >= 0) goTo(room);
  // Coming back to the middle of the museum starts one step away, not at the entrance.
  where = Math.max(-1, scrollY / sectionHeight() - 1.8);
}
void fetchPieces();
requestAnimationFrame(frame);
