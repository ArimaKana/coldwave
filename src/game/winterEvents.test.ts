import { describe, expect, it } from 'vitest'
import { choiceDisabled, createGame, endDay, resolveEvent } from './engine'
import { parseSave } from './persistence'
import { buildWinterEvent, WINTER_EVENT_KINDS } from './winterEvents'

function winterShelter(seed: number) {
  const s = createGame(true, seed)
  s.day = 8
  s.insulation = 3
  s.floorHeating = true
  s.resources = { food: 200, water: 200, fuel: 200, materials: 200, medicine: 50 }
  return s
}

function collectWinterEvents(seed: number, days: number) {
  const s = winterShelter(seed)
  const timeline: (string | null)[] = []
  for (let i = 0; i < days; i++) {
    s.health = 100
    s.resources = { food: 200, water: 200, fuel: 200, materials: 200, medicine: 50 }
    expect(endDay(s).ok).toBe(true)
    const event = s.event
    timeline.push(event ? event.id.replace(/-\d+$/, '') : null)
    if (event) {
      expect(parseSave(JSON.stringify(s))).not.toBeNull()
      const choice = event.choices.findIndex(c => !choiceDisabled(s, c))
      expect(choice).toBeGreaterThanOrEqual(0)
      expect(resolveEvent(s, choice).ok).toBe(true)
    }
  }
  return timeline
}

describe('randomized post-apocalypse daily events', () => {
  it('keeps pre-apocalypse story beats and the Day 8 cataclysm intact', () => {
    const s = createGame(false, 12345)
    s.started = true
    const seen: Record<number, string | null> = {}
    for (let day = 1; day <= 7; day++) {
      if (s.event) {
        const idx = s.event.choices.findIndex(c => !choiceDisabled(s, c))
        expect(resolveEvent(s, idx).ok).toBe(true)
      }
      expect(endDay(s).ok).toBe(true)
      seen[s.day] = s.event?.id ?? null
    }
    expect(seen).toEqual({ 2: 'warning', 3: null, 4: 'blackout', 5: null, 6: null, 7: 'last-sunset', 8: 'cataclysm' })
  })

  it('produces varied event timelines across seeds and no longer locks events to a fixed modulo-4 schedule', () => {
    const runA = collectWinterEvents(101, 40)
    const runB = collectWinterEvents(202, 40)
    const runC = collectWinterEvents(303, 40)
    expect(runA).not.toEqual(runB)
    expect(runB).not.toEqual(runC)
    expect(runA).not.toEqual(runC)

    // Same seed remains deterministically reproducible.
    expect(collectWinterEvents(101, 40)).toEqual(runA)

    // Events can appear on odd winter days (day 10, 12, 14... i.e. winterDay % 2 === 1),
    // breaking the old fixed even-winter-day schedule.
    const allRuns = [runA, runB, runC]
    const oddWinterHits = allRuns.flatMap(run => run.filter((kind, index) => (index + 2) % 2 === 1 && kind !== null))
    expect(oddWinterHits.length).toBeGreaterThan(10)
  })

  it('draws from the full winter event pool without immediate back-to-back duplicates or long droughts', () => {
    const timeline = collectWinterEvents(9999, 120)
    const seenKinds = new Set(timeline.filter((kind): kind is string => kind !== null))
    for (const kind of WINTER_EVENT_KINDS) {
      expect(seenKinds.has(kind), `expected winter event "${kind}" to appear`).toBe(true)
    }

    let quietStreak = 0
    let maxQuietStreak = 0
    let lastKind: string | null = null
    for (const kind of timeline) {
      if (kind === null) {
        quietStreak++
        maxQuietStreak = Math.max(maxQuietStreak, quietStreak)
      } else {
        quietStreak = 0
        expect(kind).not.toBe(lastKind)
        lastKind = kind
      }
    }
    expect(maxQuietStreak).toBeLessThanOrEqual(2)
  })

  it('always provides at least one selectable choice even with zero resources, zero credits, and full beds', () => {
    for (const kind of WINTER_EVENT_KINDS) {
      const s = createGame(false, 42)
      s.started = true
      s.day = 15
      s.credits = 0
      s.resources = { food: 0, water: 0, fuel: 0, materials: 0, medicine: 0 }
      s.survivors = [{ id: 's1', name: '林岚', profession: 'doctor', joined: 9 }]
      const event = buildWinterEvent(s, kind, () => 0.5)
      s.event = event
      expect(parseSave(JSON.stringify(s))).not.toBeNull()
      const available = event.choices.filter(c => !choiceDisabled(s, c))
      expect(available.length, `event "${kind}" should never soft-lock`).toBeGreaterThan(0)
    }
  })

  it('blocks credit-spending choices when credits are insufficient and keeps credits nonnegative', () => {
    const s = createGame(false, 42)
    s.started = true
    s.day = 15
    s.credits = 100
    s.event = buildWinterEvent(s, 'convoy', () => 0.5)
    expect(choiceDisabled(s, s.event.choices[1]!)).toBe('回响不足')
    expect(resolveEvent(s, 1).ok).toBe(false)
    expect(s.credits).toBe(100)

    s.credits = 200
    expect(choiceDisabled(s, s.event.choices[1]!)).toBeNull()
    expect(resolveEvent(s, 1).ok).toBe(true)
    expect(s.credits).toBe(40)
  })
})
