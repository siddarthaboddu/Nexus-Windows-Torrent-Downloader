import { defineConfig } from 'vite'
import path from 'node:path'
import electron from 'vite-plugin-electron/simple'
import react from '@vitejs/plugin-react'

// https://vitejs.dev/config/
export default defineConfig({
  build: {
    // React and friends change far less often than app code, so keeping them in
    // their own chunk means a UI change does not invalidate the whole bundle.
    rollupOptions: {
      output: {
        manualChunks: {
          react: ['react', 'react-dom']
        }
      }
    }
  },
  plugins: [
    react(),
    electron({
      main: {
        entry: 'electron/main.js',
        vite: {
          build: {
            rollupOptions: {
              external: ['webtorrent'],
            },
          },
        },
      },
      preload: {
        input: path.resolve('electron/preload.js'),
      },
      // renderer: {}, // Disabled to prevent renderer_init iterator error
    }),
  ],
})
