import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const nodeEnv = (
  globalThis as { process?: { env?: Record<string, string | undefined> } }
).process?.env;

export default defineConfig({
  base: nodeEnv?.VITE_BASE_PATH ?? (nodeEnv?.GITHUB_ACTIONS ? '/plasticine-games/' : '/'),
  plugins: [react(), tailwindcss()],
  optimizeDeps: {
    esbuildOptions: {
      target: 'esnext',
    },
  },
  build: {
    target: 'esnext',
    rollupOptions: {
      output: {
        manualChunks: {
          'three-vendor': ['three', 'three/webgpu', 'three/tsl'],
          'rapier-vendor': ['@dimforge/rapier3d-compat'],
        },
      },
    },
  },
});
