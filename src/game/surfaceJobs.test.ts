import { describe, expect, it } from 'vitest'
import { buyResource, createGame, endDay, workShift } from './engine'
import { parseSave, serializeSave } from './persistence'
import { SURFACE_JOBS } from './surfaceJobs'
import type { GameState } from './types'

function playing(): GameState {
  const state = createGame()
  state.started = true
  return state
}

describe('pre-disaster surface shifts', () => {
  it.each(SURFACE_JOBS)('pays the advertised wage for $name and charges only its actions', job => {
    const state = playing()
    const before = structuredClone(state)
    expect(workShift(state, job.locationId).ok).toBe(true)
    expect(state.logs[0].text).toContain(job.name)
    expect(state).toEqual({ ...before, actions: before.actions - job.actions, credits: before.credits + job.wage, logs: state.logs })
  })

  it('allows another affordable shift and makes the saved wages available for shopping immediately', () => {
    const state = playing()
    state.credits = 0
    expect(workShift(state, 'supermarket').ok).toBe(true)
    expect(workShift(state, 'supermarket').ok).toBe(true)
    expect(workShift(state, 'supermarket').ok).toBe(true)
    const restored = parseSave(serializeSave(state))!
    expect(restored.actions).toBe(2)
    expect(restored.credits).toBe(1200)
    expect(restored.logs[0]).toEqual(state.logs[0])
    expect(buyResource(restored, 'food').ok).toBe(true)
    expect(restored.credits).toBe(1100)
    expect(restored.resources.food).toBe(state.resources.food + 20)
  })

  it('closes the workplaces after the seventh preparation day', () => {
    const state = playing()
    state.day = 7
    expect(workShift(state, 'park').ok).toBe(true)
    expect(endDay(state).ok).toBe(true)
    expect(state.day).toBe(8)
    state.event = null
    const before = structuredClone(state)
    expect(workShift(state, 'supermarket').ok).toBe(false)
    expect(state).toEqual(before)
  })

  it.each([
    { actions: 1 }, { started: false }, { gameOver: '结束' },
    { event: { id: 'test', eyebrow: '', title: '', body: '', choices: [] } },
  ])('rejects a blocked shift without changing the save', patch => {
    const state = Object.assign(playing(), patch)
    const before = structuredClone(state)
    expect(workShift(state, 'school').ok).toBe(false)
    expect(state).toEqual(before)
  })

  it('rejects a site with no job and respects unlimited actions in cheat mode', () => {
    const state = createGame(true)
    state.actions = 0
    const before = structuredClone(state)
    expect(workShift(state, 'hospital').ok).toBe(false)
    expect(state).toEqual(before)
    expect(workShift(state, 'park').ok).toBe(true)
    expect(state.actions).toBe(0)
    expect(state.credits).toBe(before.credits + 1500)
  })
})
