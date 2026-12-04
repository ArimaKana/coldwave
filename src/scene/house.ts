import * as Model from './model'
import { roomsOnFloor } from '../game/layout'
import type { GameState } from '../game/types'
export { buildCabin as buildHouse, buildCabinSteps as buildHouseSteps } from './cabin'

export function buildFloorGrid(state: GameState, floor = 1) {
  const positions:number[]=[]
  for (const room of roomsOnFloor(state, floor)) {
    const x=room.x*8-4,z=room.z*8-4
    for(let i=0;i<=8;i++)positions.push(x+i,0.505,z,x+i,0.505,z+8,x,0.505,z+i,x+8,0.505,z+i)
  }
  return new Model.Lines(new Model.Geometry().setAttribute('position',Model.floats(positions,3)),new Model.Unlit({color:'#91c8ed',transparent:true,opacity:0.32}))
}

export function plotLabel(title: string, subtitle: string, winter: boolean) {
  const canvas=document.createElement('canvas');canvas.width=640;canvas.height=160
  const ctx=canvas.getContext('2d')!
  if (!subtitle) { canvas.width=128;canvas.height=128 }
  ctx.fillStyle=winter?'#0b1d32cf':'#fffffff0';ctx.beginPath();ctx.roundRect(3,3,canvas.width-6,canvas.height-6,subtitle?15:60);ctx.fill()
  ctx.strokeStyle=winter?'#88c8ef70':'#91b8d299';ctx.lineWidth=3;ctx.stroke()
  ctx.fillStyle=winter?'#c6e6ff':'#416986';ctx.textAlign='center';ctx.font=`500 ${subtitle?37:66}px -apple-system,"PingFang SC",sans-serif`;ctx.fillText(title,canvas.width/2,subtitle?65:86)
  if (subtitle) { ctx.fillStyle=winter?'#8eafce':'#6b8da6';ctx.font='25px -apple-system,"PingFang SC",sans-serif';ctx.fillText(subtitle,320,114) }
  const texture=Model.canvasTexture(canvas)
  const sprite=new Model.Billboard(new Model.Unlit({map:texture,transparent:true,depthTest:false,depthWrite:false}))
  sprite.scale.set(3.5,0.875,1);sprite.renderOrder=10
  return sprite
}
