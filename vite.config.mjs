import { defineConfig } from 'vite'
import { localDefense } from './server/local.mjs'

export default defineConfig({
  // Keep .env.local entirely outside the frontend env loader.
  envDir:'./config/client',
  plugins:[localDefense()],
  server:{
    host:'127.0.0.1',
    cors:false,
    fs:{ deny:['.env','.env.*','*.{crt,pem}','**/.git/**','**/data/**','**/*.sqlite*','**/server/**','**/.dev.vars*','**/.wrangler/**','**/world-server/**'] },
    watch:{ ignored:['**/data/**','**/.wrangler/**','**/.dev.vars*','**/.env*','**/screenshots/**','**/test-results/**'] },
  },
  preview:{ host:'127.0.0.1',cors:false },
})
