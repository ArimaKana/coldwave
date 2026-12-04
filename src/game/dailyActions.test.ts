import { describe, expect, it } from 'vitest'
import { createGame, dailyActions, endDay, resolveEvent, rest } from './engine'
import { availableActions } from './cheats'
import { parseSave } from './persistence'
import { buildWinterEvent } from './winterEvents'
import type { GameState, Profession } from './types'

function shelter(count: number, cheatMode = false) {
  const s = createGame(cheatMode)
  Object.assign(s, { started: true, day: 4, insulation: 3, expansion: 1 })
  s.rooms.push({ x: 0, z: -1 })
  s.player = { x: 3, z: 3 }
  s.buildings = []
  for (const room of s.rooms) for (const x of [1, 5]) for (const z of [0, 2, 5]) {
    s.buildings.push({ uid: `bed-${room.z}-${x}-${z}`, kind: 'bunk', x, z: room.z * 8 + z, rotated: false })
  }
  const professions: Profession[] = ['doctor', 'engineer', 'farmer', 'scout']
  s.survivors = Array.from({ length: count }, (_, i) => ({
    id: `resident-${i}`, name: `居民 ${i}`, profession: professions[i % professions.length]!, joined: 1,
  }))
  s.rescued = count
  s.resources = { food: 40, water: 50, medicine: 10, fuel: 10, materials: 0 }
  return s
}

function awaitVisitor(s: GameState) {
  s.day = 8
  expect(endDay(s).ok).toBe(true)
  s.event = buildWinterEvent(s, 'knock', () => 0)
  expect(s.event?.id).toBe('knock-9')
}

describe('daily actions from sheltered survivors', () => {
  it('starts with five actions before anyone is sheltered', () => {
    const s = createGame()
    expect(s.actions).toBe(5)
    expect(dailyActions(s)).toBe(5)
  })

  it.each([[0, 5], [2, 5], [3, 6], [5, 6], [6, 7], [8, 7], [9, 8]])(
    'grants %i residents %i usable actions every day without carrying leftovers', (count, limit) => {
      const s = shelter(count)
      s.actions = 2
      expect(endDay(s).ok).toBe(true)
      expect(s.actions).toBe(limit)
      for (let i = 0; i < limit; i++) expect(rest(s).ok).toBe(true)
      expect(s.actions).toBe(0)
      expect(rest(s).ok).toBe(false)
      expect(endDay(s).ok).toBe(true)
      expect(s.actions).toBe(limit)
    },
  )

  it.each([[1, 1, 1], [2, 0, 1], [2, 2, 3], [5, 1, 2], [8, 0, 1]])(
    'with %i residents and %i actions, leaves %i after admitting one survivor', (count, before, after) => {
      const s = shelter(count)
      awaitVisitor(s)
      s.actions = before
      expect(resolveEvent(s, 0).ok).toBe(true)
      expect(s.survivors).toHaveLength(count + 1)
      expect(s.actions).toBe(after)
      if (after > before) expect(s.logs[0]?.text).toContain(`今日行动 +${after - before}`)
      expect(resolveEvent(s, 0).ok).toBe(false)
      expect(s.actions).toBe(after)
    },
  )

  it('does not count the player or supply-only rescues toward the threshold', () => {
    const s = shelter(2)
    awaitVisitor(s)
    s.actions = 0
    expect(resolveEvent(s, 1).ok).toBe(true)
    expect(s.rescued).toBe(3)
    expect(s.survivors).toHaveLength(2)
    expect(s.actions).toBe(0)
    expect(dailyActions(s)).toBe(5)
    expect(endDay(s).ok).toBe(true)
    expect(s.actions).toBe(5)
  })

  it('does not grant the milestone when admission fails', () => {
    const s = shelter(2)
    awaitVisitor(s)
    s.actions = 0
    s.resources.medicine = 0
    expect(resolveEvent(s, 0).ok).toBe(false)
    expect(s.survivors).toHaveLength(2)
    expect(s.actions).toBe(0)
    expect(dailyActions(s)).toBe(5)
  })

  it('applies the same resident thresholds in cheat mode while actions stay unlimited', () => {
    const s = shelter(5, true)
    expect(availableActions(s)).toBe(Infinity)
    awaitVisitor(s)
    expect(s.actions).toBe(6)
    expect(resolveEvent(s, 0).ok).toBe(true)
    expect(s.actions).toBe(7)
    expect(availableActions(s)).toBe(Infinity)
    expect(endDay(s).ok).toBe(true)
    expect(s.actions).toBe(7)
  })
})

describe('saving expanded daily action limits', () => {
  it.each([[3, 6], [6, 7], [9, 8]])('reloads %i residents with up to %i actions without refilling', (count, limit) => {
    const s = shelter(count)
    for (const remaining of [limit, limit - 1, 0]) {
      s.actions = remaining
      const loaded = parseSave(JSON.stringify(s))
      expect(loaded).toEqual(s)
      expect(parseSave(JSON.stringify(loaded))?.actions).toBe(remaining)
    }
  })

  it('keeps old saves usable and restores the new limit on the next day', () => {
    const s = shelter(10)
    s.actions = 2
    const loaded = parseSave(JSON.stringify(s))!
    expect(loaded.actions).toBe(2)
    expect(dailyActions(loaded)).toBe(8)
    expect(endDay(loaded).ok).toBe(true)
    expect(loaded.actions).toBe(8)
  })

  it.each([[2, 6], [5, 7], [10, 9], [10, -1], [10, 1.5]])('rejects %i residents with invalid actions %s', (count, actions) => {
    const s = shelter(count)
    s.actions = actions
    expect(parseSave(JSON.stringify(s))).toBeNull()
  })
})
