// World-space bases of the standards and the centerline of the river.
// The terrain bake and the live wind/water pass share these landmarks.
export const standards = [
  [[351,162],[1181,165],[204,419],[1327,669]],
  [[466,196],[1068,196],[371,476],[1166,476],[247,817],[1293,817]],
  [[490,178],[1046,178],[201,570],[1335,570]],
]
export function channel(stage:number,y:number) {
  if(stage===1) return 1154+.365*y+47*Math.sin(.0081*y+.74)
  if(stage===2) return 162-122*Math.sin((y-39)/311)+47*Math.sin(.008*y)
  return 58+65*Math.sin(y*.0062-1.57)+24*Math.sin(.015*y)
}

export const braziers = [-1,1].flatMap(s=>[.66,1.32,1.94,2.58].map(a=>({
  x:768+s*539*Math.sin(a),y:538+477*Math.cos(a),scale:Math.cos(a)>.5?.47:1,
})))
