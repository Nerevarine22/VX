// Only the shared collector is imported by the Worker.
export function refreshPostgres(db:unknown,home:string,options:{key:()=>string;clock:()=>number;send:typeof fetch},
  config:{initialize:boolean;avatars:boolean}):Promise<{status:number}>
