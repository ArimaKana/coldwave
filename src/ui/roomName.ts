import { floorOf } from '../game/layout'
import type { Room } from '../game/types'

export function roomName(room: Room, floors: number) {
  const label = !room.x && !room.z
    ? (floors > 1 ? '主室' : '地下主室')
    : [room.z && `${room.z < 0 ? '北' : '南'} ${Math.abs(room.z)}`, room.x && `${room.x < 0 ? '西' : '东'} ${Math.abs(room.x)}`].filter(Boolean).join(' · ')
  return floors > 1 ? `地下${floorOf(room)}层 · ${label}` : label
}
