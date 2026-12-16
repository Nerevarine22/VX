const params=new URLSearchParams(location.search)
if (import.meta.env.VITE_WORLD_URL && (params.has('world') || (import.meta.env.VITE_WORLD_URL==='self' && !params.has('practice')))) {
  void import('./world/client.ts')
} else {
  void import('./main.ts')
}
