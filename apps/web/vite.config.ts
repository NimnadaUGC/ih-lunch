import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    headers: {
      // Fix for Firebase Auth popup sign-in COOP warnings
      // 'unsafe-none' allows popups to communicate with parent window
      'Cross-Origin-Opener-Policy': 'unsafe-none',
      // Remove COEP header to avoid blocking Firebase Auth
    },
  },
});
