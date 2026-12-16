// Explicit operator command only. There are no timers or retries.
import { collector, castles } from './collector.mjs'
const store=collector()
try {
  if (!store.read().enabled) {
    console.log('No key in .env.local. Using cached or mock data.')
  } else {
    for (const [castle,handle] of Object.entries(castles)) {
      const {status,error}=await store.refresh(castle)
      const s=store.read().accounts[castle].snapshot
      console.log(castle, '@'+handle, status, error ?? 'Saved', s ? s.posts+' originals · '+new Date(s.at).toISOString() : 'No snapshot')
      if (![200,429].includes(status)) process.exitCode=1
    }
  }
} finally { store.close() }
