import { bindings, defineConfig, exports, triggers } from 'cf/config';
import * as entrypoint from './server/index.ts' with { type: 'cf-worker' };

const ADDRESS = 'experiments.hosseinkarami.com/museum-for-sale';

export default defineConfig({
  worker: {
    name: 'museum-for-sale',
    entrypoint,
    compatibilityDate: '2026-12-22',
    // Only this part of the domain. The rest belongs to the experiments page, which has to be published first.
    triggers: [ADDRESS, `${ADDRESS}/*`].map((pattern) => triggers.fetch({ pattern, zone: 'hosseinkarami.com' })),
    workersDev: false,
    previewUrls: false,
    assets: { basePath: '/museum-for-sale', runWorkerFirst: ['/museum-for-sale/api/*'] },
    exports: { Storeroom: exports.durableObject({ storage: 'sqlite' }) },
    env: {
      SHOPIFY_CLIENT_ID: bindings.secret(),
      SHOPIFY_CLIENT_SECRET: bindings.secret(),
      SHOPIFY_CATALOG_ID: bindings.secret(),
      VISITOR_LIMIT: bindings.rateLimit({ namespace: '5182', simple: { limit: 120, period: 60 } }),
    },
  },
});
