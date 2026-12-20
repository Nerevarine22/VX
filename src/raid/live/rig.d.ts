import type { Bone, Object3D } from 'three'
import type { Role } from '../poses.ts'
import type { BladePose } from '../combat.ts'
type Limb={s:number;leg:Bone;knee:Bone;boot:Bone;arm:Bone;elbow:Bone;grip:Bone}
export type Rig={root:Bone;body:Bone;head:Bone;hips:Bone;mantle:Bone;flap:Bone;limbs:Limb[];string?:Bone}
export function assemble(scene:Object3D, kind:Role, live?:boolean, blade?:boolean,gear?:BladePose['gear']): Rig
