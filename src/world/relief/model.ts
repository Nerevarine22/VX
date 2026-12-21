import { BoxGeometry, BufferGeometry, Color, CylinderGeometry, Euler, Matrix3, Matrix4,
  Quaternion, SphereGeometry, Vector3 } from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'

// A number multiplies the instance livery. Strings are permanent materials.
// Store light on the vertices in display space: rotating the camera does not
// require any shadow passes, normal transforms or per-pixel lighting on props.
export type Paint=string|number
type Triple=[number,number,number]
export type Design={positions:number[];colors:number[];indices:number[];joint?:number[];foliage?:number[];lamps?:number[];chimney?:Triple;corners?:Uint8Array}
const cube=new BoxGeometry()
const sphere=new SphereGeometry(1,8,5)
const cylinders=new Map<string,CylinderGeometry>()
const sun=new Vector3(-.84,1,.39).normalize()

export function model(yaw=0){
  const positions:number[]=[],colors:number[]=[],indices:number[]=[]
  const root=new Matrix4().makeRotationY(yaw)
  const matrix=new Matrix4(),normal=new Matrix3(),rotation=new Quaternion()
  const point=new Vector3(),n=new Vector3(),dimensions=new Vector3(),rgb=new Color()
  function add(shape:BufferGeometry,x:number,y:number,z:number,size:Triple,paint:Paint,angles:Triple=[0,0,0],ao=.1){
    const base=positions.length/3
    rotation.setFromEuler(new Euler(...angles))
    matrix.compose(point.set(x,y,z),rotation,dimensions.fromArray(size)).premultiply(root)
    normal.getNormalMatrix(matrix)
    const accent=typeof paint==='number'
    if(accent)rgb.setRGB(paint,paint,paint)
    else rgb.set(paint).convertLinearToSRGB()
    const pos=shape.attributes.position
    for(let j=0;j<pos.count;j++){
      point.fromBufferAttribute(pos,j).applyMatrix4(matrix)
      n.fromBufferAttribute(shape.attributes.normal,j).applyMatrix3(normal).normalize()
      const d=Math.max(0,Math.min(1,(sun.dot(n)+.38)/1.34))
      const lit=d*d*(3-2*d),shade=1-lit
      const bounce=.54+n.y*.16
      const exposure=1-ao*Math.min(1,Math.max(0,.5-pos.getY(j)))
      const ambient=shade*bounce
      colors.push(
        (rgb.r*(ambient*.95+lit*1.12)+.046)*exposure,
        (rgb.g*(ambient+lit*1.067)+.055-.02*lit)*exposure,
        (rgb.b*(ambient*1.09+lit*.981)+.08-.064*lit)*exposure,
        Number(accent))
      positions.push(point.x,point.y,point.z)
    }
    if(shape.index)for(const k of shape.index.array)indices.push(base+k)
    else for(let k=0;k<pos.count;k++)indices.push(base+k)
  }
  function box(x:number,y:number,z:number,w:number,h:number,d:number,c:Paint,r=0,ang=0,lean=0) {
    if(r && w*h*d>.026)add(new RoundedBoxGeometry(w,h,d,1,r),x,y,z,[1,1,1],c,[0,ang,lean])
    else add(cube,x,y,z,[w,h,d],c,[0,ang,lean])
  }
  function cyl(x:number,y:number,z:number,top:number,bottom:number,h:number,c:Paint,sides=12,ang=0) {
    const key=sides+':'+top/bottom
    let cylinder=cylinders.get(key)
    if(!cylinder){
      cylinder=new CylinderGeometry(top/bottom,1,1,sides)
      cylinders.set(key,cylinder)
    }
    add(cylinder,x,y,z,[bottom,h,bottom],c,[0,ang,0])
  }
  function ball(x:number,y:number,z:number,a:number,b:number,d:number,c:Paint){
    add(sphere,x,y,z,[a,b,d],c)
  }
  function gate(x:number,y:number,z:number,w:number,h:number,c:Paint,depth:number){
    const r=w/2
    box(x,y+(h-r)/2,z+depth*.5,w,h-r,depth,c)
    // A thin round tympanum flush with the lintel.
    add(new CylinderGeometry(r,r,depth,16),x,y+h-r,z+depth*.5,[1,1,1],c,[Math.PI/2,0,0])
  }
  const design:Design={positions,colors,indices}
  function lamp(x:number,y:number,z:number,radius:number){
    point.set(x,y,z).applyMatrix4(root)
    const lamps=design.lamps??=[]
    lamps.push(point.x,point.y,point.z,radius)
  }
  function chimney(x:number,y:number,z:number){
    point.set(x,y,z).applyMatrix4(root)
    design.chimney=[point.x,point.y,point.z]
  }
  return {box,add,ball,cyl,gate,lamp,chimney,design}
}
