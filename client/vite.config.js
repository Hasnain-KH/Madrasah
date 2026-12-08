import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

function validateApiUrl(value, required) {
  if (!value) {
    if (required) throw new Error('VITE_API_URL is required for production builds');
    return '';
  }

  let url;
  try {
    url = new URL(value);
  } catch {
    throw new Error('VITE_API_URL must be an absolute API URL ending in /api');
  }

  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== '/api' ||
    url.search ||
    url.hash ||
    (required && url.protocol !== 'https:')
  ) {
    throw new Error('VITE_API_URL must be an HTTPS origin ending in /api without credentials, query, or fragment');
  }
  return url;
}

export default defineConfig(({ command, mode }) => {
  const fileEnv = loadEnv(mode, process.cwd(), 'VITE_');
  const apiUrl = fileEnv.VITE_API_URL || process.env.VITE_API_URL || '';
  const validatedUrl = validateApiUrl(apiUrl, command === 'build' && mode === 'production');

  return {
    plugins: [react()],
    server: {
      port: 5173,
      proxy: {
        '/api': {
          target: validatedUrl ? validatedUrl.origin : 'http://localhost:5000',
          changeOrigin: true,
        },
      },
    },
    build: {
      outDir: 'dist',
      sourcemap: false,
    },
  };
});
