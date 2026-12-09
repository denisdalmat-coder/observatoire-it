import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Chemins relatifs : le site fonctionne dans un sous-dossier (https://compte.github.io/depot/)
  base: './',
  server: { port: 5173 },
  build: { chunkSizeWarningLimit: 1200 },
});
