import { defineConfig } from 'vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '127.0.0.1',
  },
  preview: {
    port: 4173,
    strictPort: true,
    host: '127.0.0.1',
  },
  assetsInclude: ['**/*.glsl', '**/*.vert', '**/*.frag', '**/*.glb', '**/*.gltf', '**/*.ktx2'],
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) return 'three-vendor';
          if (id.includes('node_modules/@dimforge/rapier3d-compat')) return 'rapier-vendor';
          if (id.includes('node_modules/meshoptimizer')) return 'meshopt-vendor';
          return undefined;
        },
      },
    },
  },
});
