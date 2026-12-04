import { describe, expect, it, vi } from 'vitest'
import { Bounds, Mesh } from './model'
import { createCommunity, ROAD_BANDS, type CommunityController } from './community'
import { disposeGroup } from './models'

vi.mock('@galacean/engine-core', () => ({ FogMode: {}, ShadowResolution: {}, ShadowType: {} }))
vi.mock('./galacean/viewport', () => ({ createViewport: vi.fn() }))
vi.mock('./tiltShift', () => ({ TiltShift: vi.fn() }))

import { sceneBackdrop, surfacePrecipitation } from './shelter'

const DISTRICTS = [
  'district-power-plant',
  'district-north-residential',
  'district-hospital',
  'district-park',
  'district-town-square',
  'district-mall',
  'district-south-residential',
  'district-school',
  'district-civic-utility',
] as const

const onRoadBand = (coord: number) => ROAD_BANDS.some(b => coord > b.min && coord < b.max)

describe('surface county town', () => {
  it.each([false, true])('builds all 9 county-town districts cleanly (winter=%s)', winter => {
    const town = createCommunity(winter)
    for (const name of DISTRICTS) {
      expect(town.getObjectByName(name), `missing ${name}`).toBeDefined()
    }
    disposeGroup(town)
  })

  it('uses original broadleaf trees, clean turf lawns, and clear pond water with winter contrast', () => {
    const warm = createCommunity(false)
    const frozen = createCommunity(true)

    let warmTrees = 0, frozenTrees = 0
    let warmGrass = 0, warmPond = 0, warmPondBed = 0
    let frozenGrass = 0, frozenIce = 0

    warm.traverse(node => {
      if (node.userData.crown) warmTrees++
      if (node instanceof Mesh) {
        if (node.material.spec.effect === 'grass') warmGrass++
        if (node.material.spec.effect === 'pond') warmPond++
        if (node.material.spec.effect === 'pondbed') warmPondBed++
      }
    })
    frozen.traverse(node => {
      if (node.userData.crown) frozenTrees++
      if (node instanceof Mesh) {
        if (node.material.spec.effect === 'grass') frozenGrass++
        if (node.material.transparent && node.material.opacity < 1 && node.material.spec.clearcoat) frozenIce++
      }
    })

    expect(warmTrees).toBeGreaterThanOrEqual(20)
    expect(frozenTrees).toBe(warmTrees)
    expect(warmGrass).toBe(0) // clean green turf only, no individual grass blades
    expect(warmPond).toBeGreaterThanOrEqual(2) // batched park pond + town square fountain
    expect(warmPondBed).toBeGreaterThanOrEqual(2) // recessed sunlit caustic beds beneath clear water
    expect(frozenGrass).toBe(0)
    expect(frozenIce).toBeGreaterThanOrEqual(2)

    // Active steam plumes make the pre-coldwave power plant taller than the shut-down winter plant.
    const warmPlant = new Bounds().setFromObject(warm.getObjectByName('district-power-plant')!)
    const frozenPlant = new Bounds().setFromObject(frozen.getObjectByName('district-power-plant')!)
    expect(warmPlant.max.y).toBeGreaterThan(frozenPlant.max.y + 1)

    // Winter roads swap dark asphalt for bright snowpack so highways are buried in snow too.
    const roadLuminance = (root: ReturnType<typeof createCommunity>) => {
      const staticGroup = root.getObjectByName('surface-static')!
      let minRoad = 1, maxRoad = 0
      for (const child of staticGroup.children) {
        if (child instanceof Mesh && child.material.roughness >= .75 && child.material.roughness <= .93) {
          const c = child.material.color
          const lum = .299 * c.r + .587 * c.g + .114 * c.b
          minRoad = Math.min(minRoad, lum)
          maxRoad = Math.max(maxRoad, lum)
        }
      }
      return { minRoad, maxRoad }
    }
    const warmRoad = roadLuminance(warm)
    const frozenRoad = roadLuminance(frozen)
    expect(frozenRoad.minRoad).toBeGreaterThan(warmRoad.minRoad + .3)

    expect(sceneBackdrop('surface', false, 'sunny')).toBe('#b8ddf0')
    expect(sceneBackdrop('surface', true, 'blizzard')).toBe('#24374a')

    disposeGroup(warm)
    disposeGroup(frozen)
  })

  it('keeps streetlights and traffic lights on sidewalks, crosswalks on approaches, and trees clear of buildings', () => {
    const town = createCommunity(false)
    const { report } = town.userData.communityController as CommunityController

    expect(report.streetlights.length).toBeGreaterThan(0)
    for (const light of report.streetlights) {
      expect(onRoadBand(light.x) && onRoadBand(light.z), `streetlight inside junction at (${light.x},${light.z})`).toBe(false)
      // At least one coordinate lies outside road asphalt bands, and neither pole sits inside the road it lines.
      const onVerticalAsphalt = onRoadBand(light.x) && !onRoadBand(light.z)
      const onHorizontalAsphalt = !onRoadBand(light.x) && onRoadBand(light.z)
      // Sidewalk pole must not sit inside ANY road asphalt strip (neither vertical nor horizontal road!).
      expect(onVerticalAsphalt || onHorizontalAsphalt, `streetlight on road at (${light.x},${light.z})`).toBe(false)
    }

    expect(report.trafficLights.length).toBe(8)
    for (const signal of report.trafficLights) {
      expect(onRoadBand(signal.x), `traffic light x on road: ${signal.x}`).toBe(false)
      expect(onRoadBand(signal.z), `traffic light z on road: ${signal.z}`).toBe(false)
    }

    // 4 intersections * 4 approaches = 16 crosswalks, none inside an intersection box.
    expect(report.crosswalks.length).toBe(16)
    for (const cw of report.crosswalks) {
      expect(onRoadBand(cw.x) && onRoadBand(cw.z), `crosswalk inside junction at (${cw.x},${cw.z})`).toBe(false)
    }

    // Every tree trunk & canopy margin stays outside every recorded building footprint.
    expect(report.trees.length).toBeGreaterThanOrEqual(20)
    for (const tree of report.trees) {
      for (const b of report.buildings) {
        const inside = tree.x > b.minX - .45 && tree.x < b.maxX + .45 && tree.z > b.minZ - .45 && tree.z < b.maxZ + .45
        expect(inside, `tree at (${tree.x},${tree.z}) overlaps ${b.name}`).toBe(false)
      }
    }

    // Square uses the park pergola rest corner instead of an abstract shelter hatch,
    // and the residential building's 1st floor keeps the single glowing shelter light in winter.
    expect(report.buildings.some(b => b.name === 'square-pergola')).toBe(true)
    expect(report.buildings.some(b => b.name === 'shelter-hatch')).toBe(false)
    const frozen = createCommunity(true)
    const northDistrict = frozen.getObjectByName('district-north-residential')!
    let glowingInWinter = 0
    northDistrict.traverse(node => {
      if (node instanceof Mesh && node.material.emissiveIntensity > 1) glowingInWinter++
    })
    expect(glowingInWinter).toBeGreaterThan(0)
    disposeGroup(frozen)

    disposeGroup(town)
  })

  it('animates street vehicles smoothly before coldwave and freezes them in winter', () => {
    const warm = createCommunity(false)
    const warmCtrl = warm.userData.communityController as CommunityController
    const before = warmCtrl.report.vehicles.map(v => ({ x: v.position.x, z: v.position.z }))
    warmCtrl.update(1.5, 1.5)
    warmCtrl.report.vehicles.forEach((v, i) => {
      const moved = Math.hypot(v.position.x - before[i]!.x, v.position.z - before[i]!.z)
      expect(moved).toBeGreaterThan(2)
    })

    const frozen = createCommunity(true)
    const frozenCtrl = frozen.userData.communityController as CommunityController
    const frozenBefore = frozenCtrl.report.vehicles.map(v => ({ x: v.position.x, z: v.position.z }))
    frozenCtrl.update(1.5, 1.5)
    frozenCtrl.report.vehicles.forEach((v, i) => {
      expect(v.position.x).toBe(frozenBefore[i]!.x)
      expect(v.position.z).toBe(frozenBefore[i]!.z)
    })

    disposeGroup(warm)
    disposeGroup(frozen)
  })

  it('shows rain and snow weather effects only on the surface, never in the basement', () => {
    for (const weather of ['sunny', 'overcast', 'blizzard', 'typhoon'] as const) {
      expect(surfacePrecipitation('basement', false, false, weather)).toBeNull()
      expect(surfacePrecipitation('basement', true, true, weather)).toBeNull()
    }
    expect(surfacePrecipitation('surface', false, false, 'sunny')).toBeNull()
    expect(surfacePrecipitation('surface', false, true, 'blizzard')).toBeNull()
    expect(surfacePrecipitation('surface', true, false, 'sunny')).toBe('blizzard')
    expect(surfacePrecipitation('surface', true, true, 'blizzard')).toBe('blizzard')
    expect(surfacePrecipitation('surface', true, true, 'typhoon')).toBe('typhoon')
    expect(surfacePrecipitation('surface', true, true, 'overcast')).toBeNull()
  })
})
