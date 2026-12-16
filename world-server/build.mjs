import { build } from 'vite'

// Serve the same map from workers.dev and keep existing private links valid.
process.env.VITE_WORLD_URL='self'
process.env.VITE_WORLD_REGION='frontier'
await build({build:{outDir:'.wrangler/world-site',emptyOutDir:true}})
