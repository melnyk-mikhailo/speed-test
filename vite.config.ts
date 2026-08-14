import { defineConfig } from 'vite';

// Deployed to https://melnyk-mikhailo.github.io/speed-test/
export default defineConfig({
  base: '/speed-test/',
  build: {
    target: 'es2020',
    sourcemap: false,
  },
});
