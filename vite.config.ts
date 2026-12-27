import { cloudflare } from '@cloudflare/vite-plugin';
import { defineConfig } from 'vite';

export default defineConfig({
  // Shares its domain with other experiments, so everything it needs sits under this address.
  base: '/museum-for-sale/',
  plugins: [cloudflare({ inspectorPort: false })],
  server: { port: 5182, strictPort: true },
  preview: { port: 5182, strictPort: true },
});
