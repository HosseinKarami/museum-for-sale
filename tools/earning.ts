// Checks that the key in .env works and that the museum's links earn. Never prints the key. Usage: npm run earning
import { Catalog, toPiece, type Piece, type RawAnswer } from '../server/catalog.ts';
import { EXHIBITS } from '../src/exhibits.ts';

try {
  process.loadEnvFile('.env');
} catch {
  // Reported below.
}
const catalog = new Catalog(process.env);
if (!catalog.canEarn) {
  console.log('Not set up yet: fill in .env as the README says, then run this again.');
  process.exit(1);
}

let good = true;
const report = (name: string, { products = [] }: RawAnswer) => {
  const pieces: Piece[] = products.flatMap(toPiece);
  const rates = products.flatMap((product) => product.variants?.[0]?.placement?.commission?.percentage?.value ?? []);
  const earning = pieces.filter((piece) => piece.earns).length;
  good &&= pieces.length > 0 && earning === pieces.length;
  console.log(`${name}: ${earning} of ${pieces.length} links earn, ${pieces.filter((piece) => piece.promoted).length} promoted${rates.length ? `, from ${Math.min(...rates)}% to ${Math.max(...rates)}%` : ''}.`);
};
const ids = EXHIBITS.flatMap((exhibit) => exhibit.picks).map((id) => `gid://shopify/ProductVariant/${id}`);
await Promise.all([
  catalog.ask('lookup_catalog', { ids }, true).then((answer) => report('The 14 rooms', answer)),
  catalog.ask('search_catalog', { query: 'Vogue magazine 1977', pagination: { limit: 10 } }, true).then((answer) => report('The last room', answer)),
]).catch((error: Error) => {
  good = false;
  console.log(error.message);
});
console.log(good ? 'Earning is on.' : 'Something doesn’t earn. The reason is above.');
process.exitCode = good ? 0 : 1;
