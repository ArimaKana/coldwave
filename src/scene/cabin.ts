import * as Model from './model'
import { hasRoom, isWallRemoved, neighbor, roomsOnFloor } from '../game/layout'
import type { Direction, GameState, Room } from '../game/types'
import { batchStaticMeshes } from './batch'
import { interiorMaterial, pipe, softBox } from './interior'
import { finishBuild } from './loading'
import { CabinFinishes, type WallPatch } from './cabinFinishes'
import { SURFACE_Y } from './community'

function ventilation(parent: Model.Group) {
  softBox(parent,'iron',0,2.12,.18,1.48,.66,.15,.035)
  softBox(parent,'stone',0,2.12,.265,1.25,.45,.035,.01,'#24272a')
  for(let i=0;i<5;i++) softBox(parent,'iron',0,1.95+i*.085,.295,1.18,.035,.055,.008)
  pipe(parent,'copper',[[-3.45,2.72,.25],[3.45,2.72,.25]],.045)
  for(const x of [-2.75,2.75]) {
    softBox(parent,'iron',x,1.78,.2,.13,2.55,.16,.015)
    softBox(parent,'brass',x,.63,.295,.22,.1,.035,.008)
    softBox(parent,'brass',x,2.9,.295,.22,.1,.035,.008)
  }
}

function earthwork(parent: Model.Group) {
  softBox(parent,'stone',0,(SURFACE_Y-.4)/2,-.35,8.65,SURFACE_Y+.4,.72,.025,'#302824')
  for(const [y,tint] of [[.12,'#493a30'],[1.35,'#3b302a'],[2.65,'#493a30']] as const)
    softBox(parent,'stone',0,y,-.725,8.68,.12,.035,.005,tint)
  softBox(parent,'stone',0,SURFACE_Y-.02,-.35,8.72,.16,.8,.025,'#211d1c')
}

const FULL_WALL_ROTATION: Record<Direction, number> = { north: 0, west: Math.PI / 2, south: Math.PI, east: -Math.PI / 2 }
const STUB_WALL_ROTATION: Record<Direction, number> = { south: 0, east: Math.PI / 2, north: Math.PI, west: -Math.PI / 2 }

export function outerWallVisible(side: Direction, form: 'full' | 'stub', offsetX: number, offsetZ: number) {
  const isBack = side === 'north' ? offsetZ >= 0 : side === 'south' ? offsetZ < 0 : side === 'west' ? offsetX >= 0 : offsetX < 0
  return form === 'full' ? isBack : !isBack
}

function wall(parent: Model.Group, room: Room, side: Direction, door: boolean, shared: boolean, finishes: CabinFinishes, form: 'full' | 'stub') {
  const root=new Model.Group(), cx=room.x*8,cz=room.z*8
  const front=form==='stub'
  root.position.set(cx+(side==='west'?-4:side==='east'?4:0),0,cz+(side==='north'?-4:side==='south'?4:0))
  root.rotation.y = front ? STUB_WALL_ROTATION[side] : FULL_WALL_ROTATION[side]
  root.userData.wallSide=side;root.userData.shared=shared;root.userData.wallForm=form
  if (!shared) root.visible = outerWallVisible(side, form, 1, 1)
  const height=front?(shared?.85:.45):2.6
  const segments=door?[{x:-2.5,width:3},{x:2.5,width:3}]:[{x:0,width:8}]
  const inside: WallPatch[] = [], adjoining: WallPatch[] = []
  for(const segment of segments) {
    const face = { x: segment.x, y: .49 + height / 2, width: segment.width, height }
    inside.push({ ...face, z: front ? -.093 : .093 })
    if (shared) adjoining.push({ ...face, z: .093 })
    softBox(root,'paint',segment.x,.49+height/2,0,segment.width,height,.18,0)
    softBox(root,'panel',segment.x,.51+Math.min(height,.94)/2,.108,segment.width,Math.min(height,.94),.065,.01)
    softBox(root,'walnut',segment.x,.55,.155,segment.width,.13,.1,.012)
    const panelCount=Math.round(segment.width)
    for(let i=0;i<panelCount;i++) {
      const x=segment.x-segment.width/2+(i+.5)*segment.width/panelCount
      const panelHeight=Math.min(height-.16,.68)
      softBox(root,'walnut',x,.67+panelHeight/2,.158,segment.width/panelCount-.12,panelHeight,.025,.012)
      softBox(root,'panel',x,.67+panelHeight/2,.175,segment.width/panelCount-.21,panelHeight-.09,.016,.007)
      // The other room sees this side of the cutaway partition through its panel insets.
      if (shared) adjoining.push({ x, y: .67 + panelHeight / 2, z: .185, width: segment.width / panelCount - .23, height: panelHeight - .11 })
    }
    if(height>1) {
      softBox(root,'walnut',segment.x,1.45,.13,segment.width,.07,.11,.012)
      softBox(root,'brass',segment.x,1.5,.18,segment.width,.014,.018,.003)
      for(const x of [segment.x-segment.width/2+.06,segment.x+segment.width/2-.06]) softBox(root,'walnut',x,1.79,.13,.1,2.55,.1,.012)
    }
    for(const [offset,depth] of [[0,.28],[.07,.23],[.12,.2]]) softBox(root,'walnut',segment.x,.49+height+offset,0,segment.width+.06,.08,depth,.014)
  }
  if(door) {
    for(const x of [-1.02,1.02]) {
      softBox(root,'walnut',x,1.66,0,.16,2.39,.29,.025)
      softBox(root,'brass',x,1.66,.159,.025,2.25,.012,.004)
    }
    softBox(root,'walnut',0,2.88,0,2.23,.18,.32,.025)
    softBox(root,'stone',0,.5,0,1.95,.05,.44,.012)
  } else if(!front) {
    ventilation(root)
    earthwork(root)
  }
  finishes.addWallpaper(root, room, inside, front)
  if (shared) finishes.addWallpaper(root, neighbor(room, side), adjoining, false)
  finishes.registerWall(root, room, side, shared)
  parent.add(root)
}

export function buildCabin(root: Model.Group, state: GameState, floor = 1) {
  finishBuild(buildCabinSteps(root, state, floor))
}

export function* buildCabinSteps(root: Model.Group, state: GameState, floorLevel = 1) {
  const rooms = roomsOnFloor(state, floorLevel)
  const finishes = new CabinFinishes()
  const floor=new Model.Instances(Model.box(1,.085,.317),interiorMaterial('floor'),Math.max(1,rooms.length)*108)
  root.add(floor)
  const matrix=new Model.Matrix(),color=new Model.Tint()
  let index=0
  for(const [roomIndex,room] of rooms.entries()) {
    finishes.addFloor(root, room)
    const cx=room.x*8,cz=room.z*8
    softBox(root,'iron',cx,-.06,cz,8.03,.75,8.03,.025)
    softBox(root,'panel',cx,.33,cz,8,.13,8,.012)
    // Narrow staggered planks, dark micro seams and subtle grain replace square floor tiles.
    for(let row=0;row<24;row++) {
      let edge=-4
      for(const [column,length] of (row%2?[1,2,2,2,1]:[2,2,2,2]).entries()) {
        const x=cx+edge+length/2,z=cz-4+(row+.5)/3
        matrix.set(length-.016,0,0,0, 0,1,0,0, 0,0,1,0, x,.432,z,1);floor.setMatrixAt(index,matrix)
        color.setHex(['#efd8c9','#e0bda6','#f4d9c5','#d7b4a0'][(row*3+column+roomIndex)%4]!);floor.setColorAt(index++,color)
        edge+=length
      }
    }
    for(const side of ['north','east','south','west'] as Direction[]) {
      const shared=hasRoom(state,neighbor(room,side))
      if(shared) {
        if(side==='north'||side==='west'||isWallRemoved(state,room,side)) continue
        wall(root,room,side,true,true,finishes,'stub')
      } else {
        wall(root,room,side,false,false,finishes,'full')
        wall(root,room,side,false,false,finishes,'stub')
      }
      yield
    }
  }
  floor.receiveShadow=true;floor.updateBounds()
  // Walls are independent batches; yield between rooms on a large saved layout.
  for (const child of root.children) if (child instanceof Model.Group) { batchStaticMeshes(child); yield }
  batchStaticMeshes(root, false)
  root.traverse(object=>{if(object instanceof Model.Mesh)object.renderOrder=2})
  finishes.apply(state.roomFinishes)
  return finishes
}
