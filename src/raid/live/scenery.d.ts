import type { Design } from '../../world/relief/model.ts'
export type Site = { kind:string; design:Design; x:number; y:number; k:number; z:number; height:number; yaw:number; tint:string; ao:number }
export function layout(stage:number,rand:()=>number): Site[]
