import { build } from 'vite'

// Test distribution on the Worker itself. The regular Vercel build remains
// opt-in via VITE_WORLD_URL and otherwise keeps the current practice game.
process.env.VITE_WORLD_URL='self'
process.env.VITE_WORLD_REGION='frontier'
await build({build:{outDir:'.wrangler/world-site',emptyOutDir:true}})
