import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// https://vitejs.dev/config/
export default defineConfig({
  define: {
    'import.meta.env.VITE_ISOLATED_PREVIEW': JSON.stringify(
      process.env.VERCEL_ENV === 'preview' ||
        process.env.VERCEL_GIT_COMMIT_REF === 'feat/clientes-cep'
        ? 'true'
        : 'false',
    ),
  },
  plugins: [react()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  optimizeDeps: {
    exclude: ['lucide-react'],
  },
});
