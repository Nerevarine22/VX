// Explicit operator command only. There are no timers or retries.
import { castles } from './provider.mjs'
import { localStore } from './store.mjs'
const store=localStore()
try {
  if (!(await store.read()).enabled) {
    console.log('No key in .env.local. Using cached or mock data.')
  } else {
    for (const [castle,handle] of Object.entries(castles)) {
      const {status,error}=await store.refresh(castle)
      const s=(await store.read()).accounts[castle].snapshot
      console.log(castle, '@'+handle, status, error ?? 'Saved', s ? s.posts+' originals · '+new Date(s.at).toISOString() : 'No snapshot')
      if (![200,429].includes(status)) process.exitCode=1
    }
  }
} catch {
  console.error('Unable to access the configured metrics store. Check the database connection.')
  process.exitCode=1
} finally { store.close() }
