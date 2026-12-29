import react from '@vitejs/plugin-react'

// `npm run dev` shows changes at once, with data from a running Afterimage. `npm run build` writes them to public/.
export default {
  root: import.meta.dirname,
  plugins: [react()],
  build: { outDir: '../public', emptyOutDir: true, chunkSizeWarningLimit: 1200, license: { fileName: 'licenses/packages.md' } },
  server: { proxy: Object.fromEntries(['/api', '/media', '/face'].map(path => [path, { target: process.env.AFTERIMAGE ?? 'http://127.0.0.1:4870', changeOrigin: true }])) }
}
