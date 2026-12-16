import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => ({
  base: mode === 'persistent' ? '/' : '/leetcode-workspace/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: mode === 'persistent' ? 'dist-persistent' : 'dist',
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            { name: 'react', test: /node_modules\/(react|react-dom|scheduler)\// },
            { name: 'charts', test: /node_modules\/(recharts|d3-[^/]+|victory-vendor|decimal\.js-light|es-toolkit)\// },
          ],
        },
      },
    },
  },
}))
