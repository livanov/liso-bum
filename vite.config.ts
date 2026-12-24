import { defineConfig } from 'vite';

export default defineConfig({
  // Relative asset paths let the build be hosted under any sub-path.
  base: './',
  // Vite rejects unknown host names; Tailscale proxies arrive under *.ts.net.
  server: { allowedHosts: ['.ts.net'] },
  build: { chunkSizeWarningLimit: 2000, rolldownOptions: { input: ['index.html', 'connect.html'] } },
});
