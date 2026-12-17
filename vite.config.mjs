import { defineConfig } from 'vite'
import { localDefense } from './server/local.mjs'

export default defineConfig({
  // Keep .env.local entirely outside the frontend env loader.
  envDir:'./config/client',
  plugins:[localDefense()],
  // Cache Three independently of the game. Practice loads neither module.
  build:{
    rollupOptions:{
      output:{
        manualChunks(id){
          if(process.env.VITE_WORLD_URL && id.includes('/node_modules/three/build/'))return id.endsWith('/three.core.js')?'three-core':'three-webgl'
        },
      },
    },
  },
  server:{
    host:'127.0.0.1',
    cors:false,
    fs:{ deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/data/**','**/*.sqlite*','**/server/**','**/.dev.vars*','**/.wrangler/**','**/world-server/**'] },
    watch:{ ignored:['**/data/**','**/.wrangler/**','**/.dev.vars*','**/.env*','**/screenshots/**','**/test-results/**'] },
  },
  preview:{ host:'127.0.0.1',cors:false },
})
