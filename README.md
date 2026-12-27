# Museum for Sale

A museum where everything is for sale. You walk from a 4.5-billion-year-old meteorite to a Game Boy, one painted room at a time, and every exhibit is a real product from a real shop. In the last room you type the year you were born and see what that year gave the world.

![A red museum room with an iron meteorite on a plinth, its price on a card, and rooms of every colour behind it](public/share.jpg)

**Try it: https://experiments.hosseinkarami.com/museum-for-sale/**

One of [Hossein Karami's experiments](https://experiments.hosseinkarami.com). An independent project, built with [Shopify's Catalog](https://shopify.dev/docs/agents/catalog). It runs on three.js and Cloudflare Workers, with no AI.

## Start

```sh
npm ci       # first time only
npm start    # builds it and runs it like Cloudflare does
```

Then open http://127.0.0.1:5182/museum-for-sale/. It needs Node 24. It works without any key. While changing code, `npm run dev` is quicker: it updates as you save.

## Change an exhibit

Everything about the rooms is in `src/exhibits.ts`: name, age, text, wall colour and `picks`. `picks` are product variant numbers in Shopify's Catalog. The first one that is still for sale gets the plinth, the others wait.

An exhibit looks solid because its photo is cut along an outline in `src/outlines.ts`, found by the photo's file name. A photo without an outline is shown whole, as a flat card.

Only prices in US dollars are shown. A shop that answers in another currency counts as sold out.

## Change a year

`server/debuts.ts` has a line for every year from 1900 to 2026: what first came out then, what to search for, and the words a shop's title must contain. The magazine in the middle is searched by its date.

When a new year starts, add its line and raise `LAST_YEAR` in `src/span.ts`. Then look at the result with your own eyes:

```sh
node tools/years.ts <folder> 1977,2026   # pictures of those years, or of all of them without the list
```

## Turn on earning

The museum can earn a commission when someone buys. Without a key it works the same and earns nothing.

1. Open Shopify's [Dev Dashboard](https://dev.shopify.com/dashboard), choose **Agents**, then **New identity**. Any name works.
2. Copy `.env.example` to `.env` and add the client ID, the client secret and your catalog's ID. Never share that file.
3. Run `npm run earning`. It says whether every link earns.

With a key, every label says "We may earn a commission if you buy" and paid pieces are marked as promoted, which Shopify requires. The first answer is shared by everyone. Whoever walks into a room gets links of their own, which takes one request per visitor.

- **Never change a store link** or send it through your own domain. That cancels the commission.
- **Your own purchases don't count**, and neither do purchases by people connected to you.
- Looking things up by ID earns only in Shopify's `draft` version, which can change. If it breaks, the museum carries on without earning and says so in the server's log. Run `npm run earning` now and then.

## How it works

- `server/` asks Shopify, at most five times a second for all visitors together, and keeps answers for ten minutes.
- `src/relief.ts` turns a flat photo into a solid object.
- `src/gallery.ts` builds the rooms and moves the camera.
- `src/main.ts` holds the labels, the counter and the scrolling.

## Test it

```sh
npm run typecheck
npm test
npm run visit   # walks through the running museum in Chrome
```

`node tools/shots.ts <folder> --at=0,5,13` takes screenshots, and `--phone` or `--year=1977` change the view. `node tools/share.ts` takes the picture people see when they share the museum.

## Publish

`npm run deploy` publishes to Cloudflare and stores the key there as secrets. The address is in `cloudflare.config.ts`, so change it first if this isn't your domain. The address has to exist in Cloudflare before the first time. For this one, the [experiments page](https://experiments.hosseinkarami.com) created it.

## Good to know

- Search engines may show the page, but not Shopify's product data. That's why the domain's `robots.txt` keeps them out of `/museum-for-sale/api/`.
- Dates and origins come from the sellers. Nobody here has checked them.
- Many pieces are one of a kind, so a room can end up empty. Check now and then that every room still has something.
- The last room searches live, so what hangs there changes when shops do.
- Paid products can change what the last room finds. After changing a year, look at the pictures with the key in place.
