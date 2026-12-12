import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// Firebase et GSAP dans des fichiers à part : mieux mis en cache, premier chargement plus léger.
export default defineConfig({
  plugins: [react()],
  build: { rollupOptions: { output: { manualChunks: { firebase: ['firebase/app', 'firebase/auth', 'firebase/firestore'], gsap: ['gsap'] } } } },
});
