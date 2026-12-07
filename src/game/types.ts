import type { FinishesByRoom } from './roomFinishes'
import type { AmmoId, FirearmId } from './firearms'

export type Resource = 'food' | 'water' | 'fuel' | 'materials' | 'medicine'
export type ExpeditionItem = FirearmId | AmmoId | 'axe' | 'drone' | 'wheelbot' | 'firstAid' | 'bodyArmor' | 'defibrillator'
export type InventoryItem = Resource | ExpeditionItem
export type BuildingKind = 'stove' | 'heater' | 'aircon' | 'bunk' | 'locker' | 'purifier' | 'growbed' | 'generator'
  | 'kitchen' | 'sofa' | 'table' | 'rug' | 'floorlamp' | 'walllamp' | 'chandelier' | 'neonlamp' | 'radio'
  | 'armchair' | 'bookshelf' | 'desk' | 'catcondo' | 'plantstand' | 'doublebed' | 'piano' | 'aquarium' | 'recordplayer' | 'painting'
  | 'chess' | 'guitar' | 'television' | 'coffee' | 'arcade' | 'clawmachine' | 'gamingdesk' | 'figurecabinet' | 'barcounter'
  | 'billiards' | 'treadmill' | 'massagechair' | 'cinema' | 'spa'
  | 'catbed' | 'doghouse' | 'snaketerrarium' | 'geckoterrarium' | 'hedgehoghabitat' | 'pandaperch' | 'hamsterhabitat'
export type FurnitureCategory = 'survival' | 'lighting' | 'living' | 'pets' | 'entertainment' | 'collection'
export type SurfaceLocationId = 'powerPlant' | 'supermarket' | 'residential' | 'hospital' | 'park' | 'fireStation' | 'school'
export type PetSpecies = 'cat' | 'dog' | 'snake' | 'gecko' | 'hedgehog' | 'redpanda' | 'hamster'
export type PetInteraction = 'pet' | 'feed'
export interface Pet {
  id: string
  species: PetSpecies
  name: string
  foundDay: number
  foundAt: SurfaceLocationId
  bond: number
  lastInteractedDay?: number
  lastFedDay?: number
}
export type Profession = 'engineer' | 'doctor' | 'farmer' | 'scout'
export type Heating = 'eco' | 'normal' | 'boost' | 'off'
export type Tab = 'shelter' | 'shop' | 'build' | 'stock' | 'people' | 'journal'
export type Direction = 'north' | 'east' | 'south' | 'west'
export interface Room { x: number; z: number; floor?: number }
export interface Position { x: number; z: number; floor?: number }
export type CharacterGender = 'male' | 'female'
export type CharacterAge = 'child' | 'adult' | 'elder'
export type Outfit = 'puffer' | 'knit' | 'workshirt' | 'duffle' | 'dress' | 'cape'
export type Hairstyle = 'swept' | 'crop' | 'bob' | 'ponytail' | 'bun' | 'curly' | 'long' | 'twintails'
export type CharacterAnimation = 'idle' | 'sleep' | 'talk' | 'walk' | 'operate'
export interface CharacterAppearance { gender: CharacterGender; age: CharacterAge; outfit: Outfit; color: string; skin: string; hair: string; hairstyle?: Hairstyle; beard: boolean }
export type FurnitureRotation = 0 | 1 | 2 | 3
export interface Building extends Position { uid: string; kind: BuildingKind; rotated: boolean; rotation?: FurnitureRotation; paid?: { credits: number; materials: number }; enabled?: boolean; material?: string }
export interface Survivor { id: string; name: string; profession: Profession; joined: number; appearance?: CharacterAppearance }
export interface LogEntry { id: number; day: number; text: string; type: 'info' | 'good' | 'warning' }
export interface Effect {
  resources?: Partial<Record<Resource, number>>
  credits?: number
  health?: number
  helpedSurvivor?: boolean
  survivor?: Omit<Survivor, 'joined'>
}
export interface Choice { label: string; description: string; effect: Effect }
export interface GameEvent { id: string; eyebrow: string; title: string; body: string; choices: Choice[] }
export interface DailyReport { day: number; temperature: number; food: number; water: number; fuel: number; health: number; income: number; production: string[] }
export interface GameState extends GameProgress {
  previousDay: GameProgress | null
}
export interface GameProgress {
  version: 1
  worldVersion: 2
  furnitureVersion: 1
  day: number
  started: boolean
  cheatMode: boolean
  credits: number
  followRewardClaimed: boolean
  readAnnouncementVersions: string[]
  resources: Record<Resource, number>
  equipment: Record<ExpeditionItem, number>
  health: number
  actions: number
  insulation: number
  floorHeating: boolean
  powerPlantVisits: number
  powerPlantOnline: boolean
  expansion: number
  floors: number
  rooms: Room[]
  removedWalls: string[]
  roomFinishes: FinishesByRoom
  heating: Heating
  ration: 'normal' | 'reduced'
  buildings: Building[]
  survivors: Survivor[]
  pets: Pet[]
  rescued: number
  player: Position
  playerAppearance?: CharacterAppearance
  event: GameEvent | null
  logs: LogEntry[]
  lastReport: DailyReport | null
  gameOver: string | null
  totalSpent: number
  seed: number
}
export interface BuildingDefinition {
  id: BuildingKind
  name: string
  description: string
  effect: string
  price: number
  materials: number
  width: number
  depth: number
  icon: string
  category?: FurnitureCategory
  layer?: 'floor' | 'wall' | 'ceiling'
  comfort?: number
  watts?: number
  heat?: number
  light?: boolean
  unlockAfterDays?: number
}
export interface ResourceDefinition { id: Resource; name: string; unit: string; pack: number; price: number; description: string; icon: string; color: string }
export interface EquipmentDefinition { id: ExpeditionItem; name: string; unit: string; pack: number; price: number; description: string; icon: string; color: string; limit?: number }
export interface ActionResult { ok: boolean; message: string }
