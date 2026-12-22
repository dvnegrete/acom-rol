import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
export default defineConfig({
  // Rutas relativas: GitHub Pages sirve la app en /acom-rol/, no en la raíz
  base: './',
  plugins: [react()],
  server: {
    host: '0.0.0.0',
  },
})
