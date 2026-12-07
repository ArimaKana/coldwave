import { describe, expect, it } from 'vitest'
import { appearanceFor, characterScale, generateAppearance, HAIRSTYLES } from '../game/appearance'
import { createGame, occupied, rotateBuilding } from '../game/engine'
import { rotationState } from '../game/rotation'
import { parseSave } from '../game/persistence'
import { createResidents } from './residents'
import { characterPose } from './characterAnimation'
import { createCharacter, updateCharacter } from './characters'
import { disposeGroup } from './models'
import * as Model from './model'

function playing() { const s = createGame(); s.started = true; return s }
const tick = (cast: ReturnType<typeof createResidents>, seconds: number) => { for (let t = 0; t < seconds * 30; t++) cast.update(1 / 30) }
function until(cast: ReturnType<typeof createResidents>, ready: () => boolean, seconds = 180) {
  for (let i = 0; i < seconds * 30 && !ready(); i++) cast.update(1 / 30)
  return ready()
}

describe('articulated resident behaviour', () => {
  it.each(['ponytail', 'twintails'] as const)('renders a compatible style for a saved elder with %s', hairstyle => {
    const s = playing()
    const appearance = { ...generateAppearance('elder', { age: 'elder', gender: 'male' }), hairstyle }
    s.survivors.push({ id: 'elder', name: '陈爷爷', profession: 'farmer', joined: 1, appearance })
    const saved = parseSave(JSON.stringify(s))!
    expect(saved.survivors[0]!.appearance).toEqual(appearance)

    const cast = createResidents(saved, () => {})
    const youngAdult = createCharacter({ ...appearance, age: 'adult', beard: false })
    try {
      const resident = cast.root.children.find(model => model.userData.residentId === 'elder')!
      expect(resident.getObjectByName('beard')).toBeDefined()
      expect(resident.getObjectByName('hair-ties')).toBeUndefined()
      expect(youngAdult.getObjectByName('hair-ties')).toBeDefined()
    } finally {
      disposeGroup(cast.root)
      disposeGroup(youngAdult)
    }
  })

  it('keeps shared clothing materials alive until both preview and scene models release them', () => {
    const appearance = generateAppearance('shared'), first = createCharacter(appearance), second = createCharacter(appearance)
    let material: Model.Surface | undefined
    first.traverse(o => { if (o instanceof Model.Mesh && o.material instanceof Model.Surface && o.material.map) material = o.material })
    const maps = [material!.map!, material!.spec.bumpMap!, material!.spec.roughnessMap!]
    let disposed = 0, texturesDisposed = 0
    material!.addEventListener('dispose', () => disposed++)
    for (const map of maps) map.addEventListener('dispose', () => texturesDisposed++)
    disposeGroup(first); expect(disposed).toBe(0); expect(texturesDisposed).toBe(0)
    updateCharacter(second, .1, 'walk'); disposeGroup(second)
    expect(disposed).toBe(1); expect(texturesDisposed).toBe(3)
  })
  it.each(HAIRSTYLES)('animates all five actions with $name and returns cleanly from sleep to standing', ({ id }) => {
    const model = createCharacter({ ...generateAppearance('player', { age: 'adult' }), hairstyle: id })
    for (const mode of ['idle', 'walk', 'talk', 'operate', 'sleep'] as const) {
      updateCharacter(model, .1, mode, 1, true)
      expect(model.userData.animation).toBe(mode)
      model.updateWorldMatrix(true, true)
      model.traverse(o => expect(o.matrixWorld.elements.every(Number.isFinite)).toBe(true))
    }
    expect(model.getObjectByName('motion')!.rotation.x).toBeCloseTo(-Math.PI / 2)
    expect(model.getObjectByName('eye-left')!.scale.y).toBeLessThan(.1)
    for (let i = 0; i < 60; i++) updateCharacter(model, 1 / 30, 'idle', 0)
    expect(model.getObjectByName('motion')!.rotation.x).toBeCloseTo(0, 4)
    expect(model.getObjectByName('eye-left')!.scale.y).toBeCloseTo(1, 4)
    for (const mode of ['walk', 'talk', 'operate'] as const) expect(characterPose(mode, .3)).not.toEqual(characterPose(mode, .8))
    disposeGroup(model)
  })
  it('walks through valid floor tiles and preserves the animated model across ordinary game updates', () => {
    const s = playing(), visited: { x: number; z: number }[] = []
    const cast = createResidents(s, p => { s.player = p; visited.push(p); cast.sync(s) })
    const original = cast.player
    expect(until(cast, () => cast.player.userData.animation === 'walk')).toBe(true)
    s.credits += 100; cast.sync(s); expect(cast.player).toBe(original)
    expect(until(cast, () => visited.length > 1)).toBe(true)
    expect(visited.every(p => !occupied(s, p.x, p.z))).toBe(true)
    expect(parseSave(JSON.stringify(s))?.player).toEqual(s.player)
    disposeGroup(cast.root)
  })
  it('chooses a real bed autonomously, then safely leaves it if the bed is removed', () => {
    const s = playing(), cast = createResidents(s, p => { s.player = p })
    expect(until(cast, () => cast.player.userData.animation === 'sleep')).toBe(true)
    expect(cast.player.position.y).toBeCloseTo(.49 + .68)
    expect(cast.player.getObjectByName('motion')!.rotation.x).toBeCloseTo(-Math.PI / 2)
    s.buildings = s.buildings.filter(b => b.kind !== 'bunk'); cast.sync(s)
    expect(cast.player.position.y).toBeCloseTo(.49)
    expect(cast.player.userData.animation).toBe('idle')
    disposeGroup(cast.root)
  })
  it('keeps walking, saved positions and pause/resume correct through lightweight state updates', () => {
    const s = playing(), visited: { x: number; z: number }[] = []
    const cast = createResidents(s, p => { s.player = p; visited.push(p); cast.updateState(s) })
    const model = cast.player
    expect(until(cast, () => visited.length >= 2 && model.userData.animation === 'walk')).toBe(true)
    const paused = { ...s, gameOver: 'paused' }, position = model.position.clone()
    cast.updateState(paused); tick(cast, 3)
    expect(Model.Vector3.distance(model.position, position)).toBeLessThan(.001)
    cast.updateState(s)
    const count = visited.length
    expect(until(cast, () => visited.length > count)).toBe(true)
    expect(cast.player).toBe(model)
    expect(visited.every(p => !occupied(s, p.x, p.z))).toBe(true)
    expect(parseSave(JSON.stringify(s))?.player).toEqual(s.player)
    disposeGroup(cast.root)
  })
  it('stops operating an appliance when its power is lost without replacing the character', () => {
    const s = playing()
    s.buildings = s.buildings.filter(b => b.kind === 'bunk' || b.kind === 'radio')
    const cast = createResidents(s, p => { s.player = p }), original = cast.player
    expect(until(cast, () => cast.player.userData.animation === 'operate')).toBe(true)
    s.day = 8; cast.sync(s)
    expect(cast.player).toBe(original); expect(cast.player.userData.animation).toBe('idle')
    for (let i = 0; i < 1800; i++) { cast.update(1 / 30); expect(cast.player.userData.animation).not.toBe('operate') }
    disposeGroup(cast.root)
  })
  it.each([1, 2, 3] as const)('aligns sleeping residents with rotation %i and releases them after a half-turn', rotation => {
    const s = playing(), bed = s.buildings.find(b => b.kind === 'bunk')!
    Object.assign(bed, rotationState(rotation))
    const cast = createResidents(s, p => { s.player = p })
    expect(until(cast, () => cast.player.userData.animation === 'sleep')).toBe(true)
    const angle = rotation * Math.PI / 2, offset = .78 * characterScale(appearanceFor(s, 'player'))
    expect(cast.player.rotation.y).toBeCloseTo(angle)
    expect(cast.player.position.x).toBeCloseTo(bed.x - 3 + Math.sin(angle) * offset)
    expect(cast.player.position.z).toBeCloseTo(bed.z - 3 + Math.cos(angle) * offset)
    expect(rotateBuilding(s, bed.uid).ok).toBe(true)
    expect(rotateBuilding(s, bed.uid).ok).toBe(true)
    cast.sync(s)
    expect(cast.player.userData.animation).toBe('idle')
    expect(cast.player.position.y).toBeCloseTo(.49)
    disposeGroup(cast.root)
  })
  it('pairs conversations and does not reset unrelated residents when an outfit changes', () => {
    const s = playing()
    s.survivors.push({ id: 'elder', name: '居民', profession: 'farmer', joined: 1, appearance: generateAppearance('elder', { age: 'elder' }) })
    const cast = createResidents(s, p => { s.player = p }), other = cast.root.children.find(o => o.userData.residentId === 'elder')!
    expect(other.getObjectByName('beard')).toBeDefined()
    expect(until(cast, () => cast.player.userData.animation === 'talk' && other.userData.animation === 'talk')).toBe(true)
    s.playerAppearance!.color = '#38aabb'; cast.sync(s)
    expect(cast.root.children.find(o => o.userData.residentId === 'elder')).toBe(other)
    expect(cast.player.userData.appearance.color).toBe('#38aabb')
    expect(cast.player.userData.animation).toBe('talk')
    expect(rotateBuilding(s, 'initial-bunk').ok).toBe(true)
    cast.sync(s)
    expect(other.userData.animation).not.toBe('talk')
    disposeGroup(cast.root)
  })
  it('lets the main character choose daily activities without spending resources or advancing the day', () => {
    const s = playing(), before = structuredClone(s)
    const cast = createResidents(s, p => { s.player = p }), seen = new Set<string>()
    for (let i = 0; i < 4500; i++) { cast.update(1 / 30); seen.add(cast.player.userData.animation) }
    expect([...seen].sort()).toEqual(['idle', 'operate', 'sleep', 'walk'])
    expect({ ...s, player: before.player }).toEqual(before)
    expect(parseSave(JSON.stringify(s))?.player).toEqual(s.player)
    s.gameOver = '测试结束'; cast.sync(s)
    const position = cast.player.position.clone()
    tick(cast, 10)
    expect(Model.Vector3.distance(cast.player.position, position)).toBeLessThan(.001)
    disposeGroup(cast.root)
  })
  it('lets residents cycle through all five actions without entering blocked floor tiles', () => {
    const s = playing()
    s.survivors.push(...['first', 'second'].map(id => ({ id, name: id, profession: 'farmer' as const, joined: 1 })))
    const cast = createResidents(s, p => { s.player = p }), seen = new Set<string>()
    for (let i = 0; i < 4500; i++) {
      cast.update(1 / 30)
      for (const actor of cast.root.children) {
        seen.add(actor.userData.animation)
        if (actor.userData.animation !== 'sleep') expect(occupied(s, Math.floor(actor.position.x + 4), Math.floor(actor.position.z + 4))).toBe(false)
      }
    }
    expect([...seen].sort()).toEqual(['idle', 'operate', 'sleep', 'talk', 'walk'])
    disposeGroup(cast.root)
  })
})
