
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { verifyMiddleware } from './server/verifyMiddleware';

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [
    react(),
    {
      name: 'email-verification-server',
      configureServer(server) {
        // Register the middleware to handle API requests directly inside Vite
        server.middlewares.use('/api/verify', verifyMiddleware);
      },
    },
  ],
  // No proxy needed as middleware handles the route
});
