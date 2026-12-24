import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths let the build be hosted under any sub-path.
  base: './',
  // Two devices can play together only on the same rules, so they compare this first.
  define: { __BUILD__: JSON.stringify(process.env.GITHUB_SHA ?? 'local') },
  // Vite rejects unknown host names; Tailscale proxies arrive under *.ts.net.
  server: { allowedHosts: ['.ts.net'] },
  build: { chunkSizeWarningLimit: 2000, rolldownOptions: { input: ['index.html', 'liso.html', 'mines.html', 'connect.html'] } },
});
