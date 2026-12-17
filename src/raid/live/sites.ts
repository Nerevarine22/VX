// This seed controls only prop placement, independently of ground paint.
export const seedForField = [230266421,753675085,558092793]
export function generator(seed:number) {
  return ()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)
}
