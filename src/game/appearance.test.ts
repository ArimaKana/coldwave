import { describe, expect, it } from 'vitest'
import { appearanceFor, characterScale, generateAppearance, HAIRSTYLES, OUTFITS, PLAYER_SKIN } from './appearance'
import { createGame, endDay, resolveEvent } from './engine'
import { parseSave } from './persistence'
import { buildWinterEvent } from './winterEvents'

describe('system-assigned resident appearances', () => {
  it('starts the main character with warm light skin, including saves without an appearance', () => {
    const s = createGame()
    expect(s.playerAppearance?.skin).toBe(PLAYER_SKIN)
    delete s.playerAppearance
    expect(appearanceFor(parseSave(JSON.stringify(s))!, 'player').skin).toBe(PLAYER_SKIN)
  })
  it('updates the former default skin without changing clothes, residents or progress', () => {
    const s = createGame(); s.started = true; s.day = 5; s.credits = 1700
    s.playerAppearance = { ...generateAppearance('player', { gender: 'male', age: 'adult' }), outfit: 'knit', color: '#38aabb' }
    s.survivors.push({ id: 'neighbor', name: '邻居', profession: 'farmer', joined: 1, appearance: generateAppearance('neighbor') })
    expect(parseSave(JSON.stringify(s))).toEqual({ ...s, playerAppearance: { ...s.playerAppearance, skin: PLAYER_SKIN } })
    s.playerAppearance.skin = '#f3e9ee'
    expect(parseSave(JSON.stringify(s))).toEqual({ ...s, playerAppearance: { ...s.playerAppearance, skin: PLAYER_SKIN } })
    s.playerAppearance.skin = '#d8b5a0'
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
  it('generates repeatable residents with six outfits, varied skin tones and age traits', () => {
    const people = Array.from({ length: 100 }, (_, i) => generateAppearance(`resident-${i}`))
    expect(people).toEqual(Array.from({ length: 100 }, (_, i) => generateAppearance(`resident-${i}`)))
    expect(new Set(people.map(p => p.outfit)).size).toBe(6)
    expect(new Set(people.map(p => p.skin)).size).toBeGreaterThan(3)
    expect(new Set(people.map(p => p.hairstyle)).size).toBe(HAIRSTYLES.length)
    expect(new Set(people.map(p => p.hair)).size).toBeGreaterThan(5)
    for (const gender of ['male', 'female']) expect(OUTFITS.filter(o => o.gender === gender)).toHaveLength(3)
    for (const p of people) {
      expect(OUTFITS.find(o => o.id === p.outfit)?.gender).toBe(p.gender)
      if (p.age === 'elder') {
        expect(p.beard).toBe(true)
        expect(['ponytail', 'twintails']).not.toContain(p.hairstyle)
      }
      expect(characterScale(p)).toBe(p.age === 'child' ? .72 : p.age === 'elder' ? .96 : 1)
    }
  })
  it('persists every hairstyle and custom hair color while accepting older appearances', () => {
    const s = createGame()
    for (const { id } of HAIRSTYLES) {
      s.playerAppearance = { ...s.playerAppearance!, hairstyle: id, hair: '#3e4e61' }
      expect(parseSave(JSON.stringify(s))).toEqual(s)
    }
    delete s.playerAppearance!.hairstyle
    expect(parseSave(JSON.stringify(s))).toEqual(s)
    expect(parseSave(JSON.stringify({ ...s, playerAppearance: { ...s.playerAppearance, hairstyle: 'unknown' } }))).toBeNull()
    expect(parseSave(JSON.stringify({ ...s, playerAppearance: { ...s.playerAppearance, hair: 'invalid' } }))).toBeNull()
  })
  it('keeps old saves and pending survivors stable without resetting progress', () => {
    const s = createGame(); s.started = true; s.day = 8
    endDay(s)
    s.event = buildWinterEvent(s, 'knock', () => 0)
    delete s.playerAppearance
    delete s.event!.choices[0]!.effect.survivor!.appearance
    const loaded = parseSave(JSON.stringify(s))!
    expect(loaded.day).toBe(s.day); expect(loaded.credits).toBe(s.credits)
    expect(appearanceFor(loaded, 'player')).toEqual(appearanceFor(s, 'player'))
    expect(resolveEvent(loaded, 0).ok).toBe(true)
    const id = loaded.survivors[0]!.id, first = appearanceFor(loaded, id)
    expect(appearanceFor(parseSave(JSON.stringify(loaded))!, id)).toEqual(first)
  })
  it('preserves existing outfits and all other character and game data when loading', () => {
    const s = createGame(); s.started = true
    s.playerAppearance = { ...appearanceFor(s, 'player'), outfit: 'cape', color: '#38aabb' }
    const loaded = parseSave(JSON.stringify(s))!
    expect(appearanceFor(loaded, 'player')).toEqual(s.playerAppearance)
    const malformed = structuredClone(s); malformed.playerAppearance!.color = 'url(bad)'
    expect(parseSave(JSON.stringify(malformed))).toBeNull()
    expect(s).toEqual(loaded)
  })
  it('carries a system-generated appearance through joining and reloading a survivor', () => {
    const s = createGame(); s.started = true; s.day = 8; endDay(s)
    s.event = buildWinterEvent(s, 'knock', () => 0)
    const offered = s.event!.choices[0]!.effect.survivor!
    expect(offered.appearance).toBeDefined()
    resolveEvent(s, 0)
    expect(appearanceFor(s, offered.id)).toEqual(offered.appearance)
    expect(appearanceFor(parseSave(JSON.stringify(s))!, offered.id)).toEqual(offered.appearance)
  })
})
