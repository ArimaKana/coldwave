import { describe, expect, it } from 'vitest'
import { createGame, endDay, outdoorTemp } from './engine'
import { weatherForDay } from './weather'

describe('permanent winter weather', () => {
  it('keeps all seven preparation days sunny', () => {
    const s = createGame()
    for (let day = 1; day <= 7; day++) {
      s.day = day
      expect(weatherForDay(s.day)).toBe('sunny')
      expect(outdoorTemp(s)).toBeGreaterThan(0)
    }
  })
  it('never returns sunshine after the disaster and includes all three weather types', () => {
    const s = createGame()
    const seen = new Set<string>()
    for (let day = 8; day <= 10000; day++) {
      s.day = day
      const weather = weatherForDay(day)
      expect(['overcast', 'blizzard', 'typhoon']).toContain(weather)
      expect(outdoorTemp(s)).toBeLessThanOrEqual(-50)
      seen.add(weather)
    }
    expect(seen).toEqual(new Set(['overcast', 'blizzard', 'typhoon']))
  })
  it('starts the disaster with a blizzard when the last preparation day ends', () => {
    const s = createGame()
    s.started = true
    s.day = 7
    expect(outdoorTemp(s)).toBe(5)
    expect(endDay(s).ok).toBe(true)
    expect(s.day).toBe(8)
    expect(s.event?.id).toBe('cataclysm')
    expect(weatherForDay(s.day)).toBe('blizzard')
    const temperatures = Array.from({ length: 5 }, (_, i) => outdoorTemp({ ...s, day: s.day + i }))
    expect(temperatures).toEqual([-58, -51, -60, -53, -58])
  })
  it('applies storm cooling without changing the temperature when other game state changes', () => {
    const s = createGame()
    s.day = 10
    expect(weatherForDay(s.day)).toBe('blizzard')
    expect(outdoorTemp(s)).toBe(-60)
    s.day = 12
    expect(weatherForDay(s.day)).toBe('typhoon')
    expect(outdoorTemp(s)).toBe(-58)
    const temperature = outdoorTemp(s)
    s.seed = 1; s.resources.fuel = 0
    expect(outdoorTemp(s)).toBe(temperature)
  })
  it('settles into a permanent extreme winter rather than cooling without bound', () => {
    const s = createGame()
    s.day = 10000
    expect(outdoorTemp(s)).toBe(-92)
    s.day += 2
    expect(outdoorTemp(s)).toBe(-100)
    s.day += 2
    expect(outdoorTemp(s)).toBe(-96)
  })
})
