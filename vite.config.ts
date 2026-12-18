import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: '/motoatlas-blackbox/',
  plugins: [react()],
  build: {
    target: ['es2020', 'safari15'],
    sourcemap: false,
    cssTarget: 'safari15',
    rollupOptions: {
      output: {
        manualChunks: {
          maplibre: ['maplibre-gl', 'pmtiles'],
          vendor: ['react', 'react-dom', 'idb']
        }
      }
    }
  },
  optimizeDeps: {
    include: ['maplibre-gl', 'pmtiles', 'idb', 'lucide-react']
  },
  server: {
    port: 5173,
    strictPort: false
  }
});
