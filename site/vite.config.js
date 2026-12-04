import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

// Configuration du site : React pour les pages, Tailwind pour le style,
// et VitePWA pour que RecrutSmart s'installe comme une application (téléphone et ordinateur)
export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',   // une nouvelle version se met en place toute seule
      devOptions: { enabled: true },   // installable aussi avec « npm run dev » (pour tester sur son ordinateur)
      includeAssets: ['favicon.svg', 'favicon-32.png', 'apple-touch-icon.png', 'images/*.jpg'],
      manifest: {
        name: 'RecrutSmart',
        short_name: 'RecrutSmart',
        description: 'Candidats et recruteurs mis en relation : l\'IA lit chaque CV et montre pourquoi un profil correspond.',
        theme_color: '#0b1f44',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        lang: 'fr',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
    }),
  ],
})
