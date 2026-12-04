import { describe, expect, it } from 'vitest'
import { generateAppearance } from './appearance'
import { createGame, expandShelter, placeBuilding, resolveEvent } from './engine'
import { parseSave } from './persistence'
import { normalizeSurvivorNames, uniqueSurvivorName } from './survivorNames'
import { buildWinterEvent } from './winterEvents'
import type { GameEvent, Survivor } from './types'

function person(id: string, name = '林岚'): Survivor {
  return { id, name, profession: 'doctor', joined: 9, appearance: generateAppearance(id) }
}
function knock(name = '林岚'): GameEvent {
  const { joined: _, ...visitor } = person('survivor-33', name)
  return { id: 'knock-33', eyebrow: '幸存者事件', title: '风雪中的敲门声', body: `门外的人叫${name}。`, choices: [
    { label: `让${name}留下`, description: '食物 −4 · 药品 −1', effect: { survivor: visitor, resources: { food: -4, medicine: -1 } } },
  ] }
}
function roomyGame() {
  const state = createGame(true)
  expect(expandShelter(state, 'east').ok).toBe(true)
  expect(placeBuilding(state, 'bunk', { x: 9, z: 1 }, false).ok).toBe(true)
  expect(placeBuilding(state, 'bunk', { x: 13, z: 1 }, false).ok).toBe(true)
  state.day = 33
  return state
}

describe('unique survivor names', () => {
  it('keeps hundreds of residents distinct and generates stable replacements', () => {
    const names = new Set<string>()
    for (let i = 0; i < 600; i++) {
      const name = uniqueSurvivorName('林岚', `survivor-${i}`, names)
      expect(names.has(name)).toBe(false)
      expect(uniqueSurvivorName('林岚', `survivor-${i}`, names)).toBe(name)
      names.add(name)
    }
    expect(names.size).toBe(600)
    expect(uniqueSurvivorName('你', 'visitor', [])).not.toBe('你')
  })

  it('does not reuse a resident name when the visitor roster rolls a duplicate name', () => {
    const state = createGame(true)
    state.day = 33
    state.survivors = [person('survivor-9')]
    state.event = buildWinterEvent(state, 'knock', () => 0)
    const visitor = state.event!.choices[0]!.effect.survivor!
    expect(visitor).toMatchObject({ id: 'survivor-33', profession: 'doctor' })
    expect(visitor.name).not.toBe('林岚')
    expect(state.event!.body).toContain(visitor.name)
    expect(state.event!.choices[0]!.label).toContain(visitor.name)
  })

  it('migrates duplicates and a pending visitor without changing identities or progress', () => {
    const state = roomyGame()
    const reservedName = uniqueSurvivorName('林岚', 'survivor-13', ['林岚'])
    state.survivors = [person('survivor-9'), person('survivor-13'), person('survivor-17', reservedName)]
    state.rescued = 3
    state.event = knock()
    const saved = JSON.stringify(state)
    const restored = parseSave(saved)!
    expect(restored).not.toBeNull()
    expect(restored.survivors[0]!.name).toBe('林岚')
    expect(restored.survivors[2]!.name).toBe(reservedName)
    expect(new Set(restored.survivors.map(p => p.name)).size).toBe(3)
    expect(restored.survivors.map(({ name: _, ...identity }) => identity)).toEqual(state.survivors.map(({ name: _, ...identity }) => identity))
    expect(restored).toMatchObject({ day: state.day, resources: state.resources, credits: state.credits, rooms: state.rooms, buildings: JSON.parse(saved).buildings, rescued: state.rescued, logs: state.logs })
    const visitor = restored.event!.choices[0]!.effect.survivor!
    expect(restored.survivors.some(p => p.name === visitor.name)).toBe(false)
    expect(restored.event!.body).toContain(visitor.name)
    expect(restored.event!.choices[0]!.label).toContain(visitor.name)
    expect(parseSave(JSON.stringify(restored))).toEqual(restored)
    expect(resolveEvent(restored, 0).message).toContain(visitor.name)
    expect(new Set(restored.survivors.map(p => p.name)).size).toBe(4)
    expect(restored.logs[0]!.text).toContain(visitor.name)
  })

  it('also protects admission when an event bypassed save migration', () => {
    const state = roomyGame()
    state.survivors = [person('survivor-9')]
    state.event = knock()
    expect(resolveEvent(state, 0).ok).toBe(true)
    expect(state.survivors[1]!.name).not.toBe('林岚')
    const snapshot = structuredClone(state)
    normalizeSurvivorNames(state)
    expect(state).toEqual(snapshot)
  })
})
