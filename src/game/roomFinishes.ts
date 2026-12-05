import { roomKey } from './layout'
import type { Room } from './types'

export const ROOM_STYLES = [
  { surface: 'floor', id: 'cherry', name: '樱桃木板', defaultColor: '#985a43' },
  { surface: 'floor', id: 'oak', name: '蜂蜜橡木', defaultColor: '#c49861' },
  { surface: 'floor', id: 'slate', name: '青灰石砖', defaultColor: '#70828a' },
  { surface: 'floor', id: 'checker', name: '奶油棋格', defaultColor: '#e6d6af' },
  { surface: 'wallpaper', id: 'burgundy', name: '酒红素面', defaultColor: '#84333d' },
  { surface: 'wallpaper', id: 'sage', name: '鼠尾草叶纹', defaultColor: '#afc2a4' },
  { surface: 'wallpaper', id: 'stripe', name: '雾蓝条纹', defaultColor: '#7295a9' },
  { surface: 'wallpaper', id: 'linen', name: '暖白亚麻', defaultColor: '#e1d2b8' },
] as const

type RoomStyle = typeof ROOM_STYLES[number]
export type RoomSurface = RoomStyle['surface']
export type RoomStyleId = RoomStyle['id']
export type RoomDecorationMode = RoomSurface | 'partitions'
export interface RoomDecorationSelection {
  room: Room
  mode: RoomDecorationMode
}
export interface RoomFinishColorPreset {
  id: string
  name: string
  hex: string
}

export const ROOM_FINISH_COLORS: Record<RoomSurface, readonly RoomFinishColorPreset[]> = {
  floor: [
    { id: 'cherry', name: '樱桃棕', hex: '#9c5c44' },
    { id: 'honey', name: '蜂蜜木', hex: '#cf9f68' },
    { id: 'walnut', name: '胡桃深棕', hex: '#5f3b2e' },
    { id: 'birch', name: '浅桦原木', hex: '#d9c5a3' },
    { id: 'slate', name: '青灰石', hex: '#76878e' },
    { id: 'sage', name: '苔青灰', hex: '#6d8373' },
    { id: 'cream', name: '奶油米', hex: '#e3d5b8' },
    { id: 'charcoal', name: '炭黑岩', hex: '#3e4449' },
  ],
  wallpaper: [
    { id: 'burgundy', name: '复古酒红', hex: '#84333d' },
    { id: 'terracotta', name: '暖陶橘', hex: '#b86852' },
    { id: 'ochre', name: '暖姜黄', hex: '#c89e5a' },
    { id: 'sage', name: '鼠尾草绿', hex: '#8ea885' },
    { id: 'forest', name: '深林墨绿', hex: '#395b4e' },
    { id: 'mist', name: '雾霭蓝', hex: '#6c8ea4' },
    { id: 'navy', name: '午夜深蓝', hex: '#364d6b' },
    { id: 'lavender', name: '丁香灰紫', hex: '#887a9c' },
    { id: 'blush', name: '干枯玫瑰', hex: '#c78c93' },
    { id: 'linen', name: '暖白亚麻', hex: '#e1d2b8' },
  ],
}

export interface RoomFinishes {
  floor: Extract<RoomStyle, { surface: 'floor' }>['id']
  wallpaper: Extract<RoomStyle, { surface: 'wallpaper' }>['id']
  floorColor?: string
  wallpaperColor?: string
}
export type FinishesByRoom = Record<string, RoomFinishes>
export const DEFAULT_FINISHES: Readonly<RoomFinishes> = { floor: 'cherry', wallpaper: 'burgundy' }

const HEX_COLOR = /^#[0-9a-f]{6}$/i

export function finishColorKey(surface: RoomSurface): 'floorColor' | 'wallpaperColor' {
  return surface === 'floor' ? 'floorColor' : 'wallpaperColor'
}

export function normalizeFinishColor(raw: unknown): string | undefined {
  return typeof raw === 'string' && HEX_COLOR.test(raw) ? raw.toLowerCase() : undefined
}

export function styleDefaultColor(id: RoomStyleId): string {
  return ROOM_STYLES.find(item => item.id === id)!.defaultColor
}

export function isDefaultRoomFinishes(finishes: RoomFinishes): boolean {
  return finishes.floor === DEFAULT_FINISHES.floor
    && finishes.wallpaper === DEFAULT_FINISHES.wallpaper
    && !finishes.floorColor
    && !finishes.wallpaperColor
}

export function readRoomFinishes(raw: unknown, rooms: Room[]): FinishesByRoom {
  const finishes: FinishesByRoom = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return finishes
  for (const room of rooms) {
    const key = roomKey(room)
    const saved = (raw as Record<string, Partial<RoomFinishes> | null>)[key]
    if (!saved) continue
    const pair: RoomFinishes = { ...DEFAULT_FINISHES }
    for (const style of ROOM_STYLES) {
      if (style.surface === 'floor' && saved.floor === style.id) pair.floor = style.id
      if (style.surface === 'wallpaper' && saved.wallpaper === style.id) pair.wallpaper = style.id
    }
    const floorColor = normalizeFinishColor(saved.floorColor)
    const wallpaperColor = normalizeFinishColor(saved.wallpaperColor)
    if (floorColor) pair.floorColor = floorColor
    if (wallpaperColor) pair.wallpaperColor = wallpaperColor
    if (!isDefaultRoomFinishes(pair)) finishes[key] = pair
  }
  return finishes
}
