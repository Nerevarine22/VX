const params=new URLSearchParams(location.search)
if (import.meta.env.VITE_WORLD_URL && (params.has('raids') || params.has('season') || (import.meta.env.VITE_TEST_SEASON && !params.has('world') && !params.has('practice')))) {
  void import('./season/client.ts')
} else if (import.meta.env.VITE_WORLD_URL && !params.has('practice')) {
  void import('./world/client.ts')
} else {
  void import('./main.ts')
}
