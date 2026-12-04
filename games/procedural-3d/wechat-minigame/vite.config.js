import { defineConfig } from 'vite';
import threePlatformAdapter from '@minisheep/three-platform-adapter/plugin';

export default defineConfig({
  plugins: [threePlatformAdapter()],
  build: {
    target: 'es2018',
    outDir: 'dist',
    emptyOutDir: true,
    rollupOptions: {
      input: 'src/game.js',
      output: {
        entryFileNames: 'game.js',
        format: 'iife',
        name: 'Game2Wechat',
        inlineDynamicImports: true
      }
    }
  }
});
