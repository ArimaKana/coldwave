<script setup lang="ts">
import { computed } from 'vue'
import { isFirearm, type FirearmId } from '../game/firearms'
import shotgun from '../assets/weapons/shotgun.webp'
import pistol from '../assets/weapons/pistol.webp'
import rifle from '../assets/weapons/rifle.webp'
import axe from '../assets/weapons/axe.webp'
import drone from '../assets/weapons/drone.webp'
import wheelbot from '../assets/weapons/wheelbot.webp'
import { Snowflake, House, ShoppingBag, Hammer, Package, Users, BookOpen, Flame, Droplets, Wheat, Layers3, Cross, Sprout, BedDouble, Compass, ArrowUpRight, ArrowRight, ChevronRight, ChevronLeft, Plus, Minus, X, Check, Settings2, Sun, Moon, Cloud, Wind, Thermometer, Heart, ShieldCheck, Zap, Coins, Grid2X2, RotateCw, Volume2, VolumeX, RefreshCw, MapPin, LocateFixed, Radio, Bell, Clock3, HandHeart, HandFist, CircleCheck, Leaf, Move, Pause, Play, Ellipsis, TriangleAlert, Gift, Crosshair, BriefcaseMedical, HeartPulse, Search, LogOut, Pickaxe } from '@lucide/vue'

const props = withDefaults(defineProps<{ name: string; size?: number; stroke?: number }>(), { size: 20, stroke: 1.6 })
const equipmentImages: Record<FirearmId | 'axe' | 'drone' | 'wheelbot', string> = { shotgun, pistol, rifle, axe, drone, wheelbot }
const equipmentImage = computed(() => props.name === 'axe' || props.name === 'drone' || props.name === 'wheelbot' || isFirearm(props.name) ? equipmentImages[props.name] : undefined)
const icons: Record<string, typeof Snowflake> = {
  snow: Snowflake, shelter: House, shop: ShoppingBag, build: Hammer, stock: Package, people: Users, journal: BookOpen,
  fuel: Flame, water: Droplets, food: Wheat, materials: Layers3, medicine: Cross, leaf: Sprout, bed: BedDouble,
  weapon: Crosshair, unarmed: HandFist, firstAid: BriefcaseMedical, defibrillator: HeartPulse, search: Search, extract: LogOut,
  compass: Compass, arrow: ArrowUpRight, right: ArrowRight, chevron: ChevronRight, back: ChevronLeft,
  plus: Plus, minus: Minus, close: X, check: Check, settings: Settings2, gift: Gift,
  sun: Sun, moon: Moon, cloud: Cloud, wind: Wind, temperature: Thermometer, health: Heart, shield: ShieldCheck,
  action: Zap, credits: Coins, grid: Grid2X2, rotate: RotateCw, sound: Volume2, mute: VolumeX,
  restart: RefreshCw, pin: MapPin, focus: LocateFixed, radio: Radio, bell: Bell,
  clock: Clock3, care: HandHeart, complete: CircleCheck, tree: Leaf, move: Move, pause: Pause, play: Play, more: Ellipsis, warning: TriangleAlert, dig: Pickaxe,
}
const icon = computed(() => icons[props.name] ?? Snowflake)
</script>

<template>
  <img v-if="equipmentImage" class="weapon-preview" :src="equipmentImage" :width="size" :height="size" alt="" draggable="false" />
  <svg v-else-if="name === 'shotgunAmmo'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <rect x="3" y="4" width="5" height="16" rx="1" />
    <rect x="9.5" y="4" width="5" height="16" rx="1" />
    <rect x="16" y="4" width="5" height="16" rx="1" />
    <path d="M3 16h5M9.5 16h5M16 16h5M2 20h20" />
  </svg>
  <svg v-else-if="name === 'pistolAmmo'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M9 5h6l1.5 14H7.5L9 5Z" />
    <path d="M10.5 5c0-1.6 1.5-2.6 1.5-2.6S13.5 3.4 13.5 5" />
    <path d="M6.5 19h11v2h-11Z" />
    <path d="M11 9.5h2M11 13h2M11 16h2" />
  </svg>
  <svg v-else-if="name === 'rifleAmmo'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M8.5 5h6.5c.3 4.8 1.2 9.4 3 14.5l-6.2 1.8c-1.8-4.7-2.9-9.5-3.3-16.3Z" />
    <path d="M10.2 5l1.5-3 1.6 3" />
    <path d="M9.6 10.5l5.4-.8M10.8 15l5.4-1" />
  </svg>
  <svg v-else-if="name === 'paw'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <circle cx="11" cy="4" r="2" />
    <circle cx="18" cy="8" r="2" />
    <circle cx="20" cy="16" r="2" />
    <path d="M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045Q6.52 17.48 4.46 16.84A3.5 3.5 0 0 1 5.5 10Z" />
  </svg>
  <svg v-else-if="name === 'ammo'" :width="size" :height="size" viewBox="0 0 24 24" fill="none" stroke="currentColor" :stroke-width="stroke" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 19V9c0-4 4-7 4-7s4 3 4 7v10M8 9h8M8 16h8M7 19h10v3H7z" /></svg>
  <component v-else :is="icon" :size="size" :stroke-width="stroke" aria-hidden="true" />
</template>
