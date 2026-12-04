import * as Model from './model'

export type CharacterSurface = 'nylon' | 'knit' | 'twill' | 'wool' | 'leather' | 'skin' | 'cheek' | 'hair' | 'eye' | 'metal' | 'rubber'
type TexturedSurface = 'nylon' | 'knit' | 'twill' | 'wool' | 'leather' | 'hair'
const fabrics = new Map<TexturedSurface, { map: Model.TextureSource; bumpMap: Model.TextureSource; roughnessMap: Model.TextureSource }>()

/** Soft, tactile woven fabric & silky combed hair maps inspired by Animal Crossing: New Horizons. */
function fabricTextures(fabric: TexturedSurface) {
  const cached = fabrics.get(fabric)
  if (cached) return cached
  const size = fabric === 'hair' ? 256 : 128
  const color = new Uint8Array(size * size * 4)
  const height = new Uint8Array(color.length)
  const rough = new Uint8Array(color.length)
  const tau = Math.PI * 2

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const index = (y * size + x) * 4
      if (fabric === 'hair') {
        // Silky combed hair strands running vertically along V with gentle organic waviness
        const wave = Math.sin(v * tau * 2 + Math.sin(u * tau * 6) * 0.7) * 0.012
        const uw = u + wave
        const clump = Math.sin(uw * tau * 14) * 0.45 + Math.sin(uw * tau * 28 + 1.3) * 0.30
        const fine = Math.sin(uw * tau * 64 + v * tau * 1) * 0.25 + Math.cos(uw * tau * 96 - 0.8) * 0.14
        const strand = clump * 0.62 + fine * 0.38
        // Soft Animal Crossing halo highlight band across upper-mid hair + cozy subtle root/tip richness
        const halo = Math.exp(-Math.pow((v - 0.66) / 0.16, 2)) * 12
        const rootTipShade = -Math.pow((v - 0.52) * 1.45, 2) * 8

        const colVal = Math.max(208, Math.min(255, Math.round(241 + strand * 8.5 + halo * 0.85 + rootTipShade * 0.75)))
        const hVal = Math.max(0, Math.min(255, Math.round(128 + clump * 46 + fine * 26)))
        // Slightly glossier along the soft halo band and raised strand ridges, softer matte in valleys
        const rVal = Math.max(162, Math.min(255, Math.round(226 - strand * 14 - halo * 1.2)))
        color[index] = color[index + 1] = color[index + 2] = colVal
        height[index] = height[index + 1] = height[index + 2] = hVal
        rough[index] = rough[index + 1] = rough[index + 2] = rVal
        color[index + 3] = height[index + 3] = rough[index + 3] = 255
        continue
      }
      const grain = ((Math.imul(x + 31, 374761393) ^ Math.imul(y + 17, 668265263)) >>> 0) % 101 / 100 - .5
      let fiber = Math.sin(x * tau / 8) * Math.cos(y * tau / 8)
      if (fabric === 'knit') fiber = Math.cos((x / 8 + Math.abs((y % 16) / 8 - 1) * .65) * tau) * .72 + Math.sin(y * tau / 16) * .28
      if (fabric === 'twill') fiber = Math.sin((x + y) * tau / 8) * .58 + fiber * .32
      if (fabric === 'wool') fiber = grain * .85 + Math.sin(x * tau / 24) * Math.cos(y * tau / 16) * .35
      if (fabric === 'leather') fiber = grain * .45 + Math.sin(x * tau / 16) * Math.cos(y * tau / 32) * .35
      for (let channel = 0; channel < 3; channel++) {
        color[index + channel] = Math.round(244 + fiber * (fabric === 'knit' ? 9 : 5) + grain * 3.5)
        height[index + channel] = Math.round(128 + fiber * 48 + grain * 8)
        rough[index + channel] = Math.round(234 + fiber * 12 + grain * 6)
      }
      color[index + 3] = height[index + 3] = rough[index + 3] = 255
    }
  }
  const texture = (data: Uint8Array) => {
    const map = new Model.TextureSource(data, size, size)
    map.repeatWrap = true
    map.mipmaps = true; map.anisotropy = 4
    map.repeat.set(fabric === 'hair' ? 1 : 2, fabric === 'hair' ? 1 : 2)
    return map
  }
  const maps = { map: texture(color), bumpMap: texture(height), roughnessMap: texture(rough) }
  fabrics.set(fabric, maps)
  return maps
}

const finishes: Record<CharacterSurface, { roughness: number; sheen?: number; bumpScale?: number; metalness?: number; clearcoat?: number; clearcoatRoughness?: number }> = {
  nylon: { roughness: .52, sheen: .32, bumpScale: .002 },
  knit: { roughness: .90, sheen: .78, bumpScale: .0048 },
  twill: { roughness: .80, sheen: .38, bumpScale: .0028 },
  wool: { roughness: .96, sheen: .86, bumpScale: .0038 },
  leather: { roughness: .42, bumpScale: .0018, clearcoat: .22, clearcoatRoughness: .35 },
  skin: { roughness: .68, sheen: .22, clearcoat: .02, clearcoatRoughness: .55 },
  cheek: { roughness: .82, sheen: .16 },
  // Soft satin combed ACNH hair: tactile strand grooves + velvety rim sheen, zero shiny plastic glare
  hair: { roughness: .60, sheen: .44, bumpScale: .0026, clearcoat: .05, clearcoatRoughness: .52 },
  eye: { roughness: .10, clearcoat: .92, clearcoatRoughness: .10 },
  metal: { roughness: .28, metalness: .68 },
  rubber: { roughness: .90 },
}

export function characterSurface(color: string, surface: CharacterSurface) {
  const spec = finishes[surface]
  const maps = spec.bumpScale ? fabricTextures(surface as TexturedSurface) : {}
  const sheenTarget = surface === 'skin' || surface === 'cheek' ? '#ffdfd4' : surface === 'hair' ? '#fff4e6' : '#f2ecea'
  return new Model.Surface({
    color, ...spec, ...maps, fog: false,
    sheenColor: new Model.Tint(color).lerp(new Model.Tint(sheenTarget), surface === 'skin' ? .45 : surface === 'hair' ? .42 : .38),
    sheenRoughness: surface === 'hair' ? .58 : .82,
    clearcoatRoughness: spec.clearcoatRoughness ?? .42,
    emissive: color,
    emissiveIntensity: surface === 'skin' ? .032 : surface === 'cheek' ? .025 : surface === 'hair' ? .015 : 0,
  })
}

export function disposeCharacterTextures() {
  for (const maps of fabrics.values()) for (const texture of Object.values(maps)) texture.dispose()
  fabrics.clear()
}
