import { parseEnv } from 'node:util'
import { existsSync, readFileSync } from 'node:fs'

export function localSettings() {
  return existsSync('.env.local') ? parseEnv(readFileSync('.env.local','utf8')) : {}
}
export const localKey=()=>localSettings().TWITTERAPI_IO_KEY?.trim() ?? ''
export const databaseUrl=()=>process.env.DATABASE_URL?.trim() || localSettings().DATABASE_URL?.trim()
