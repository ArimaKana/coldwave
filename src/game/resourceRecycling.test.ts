import { describe, expect, it } from 'vitest'
import { buyEquipment, buyResource, createGame, recycleResource, resourceRecyclingIssue, resourceRecyclingValue, storageCapacity, storageUsed } from './engine'
import { EQUIPMENT_DEFS } from './catalog'
import { parseSave } from './persistence'
import type { GameState, Resource } from './types'

function playing() { const s = createGame(); s.started = true; return s }

describe('resource recycling', () => {
  it.each<[Resource, number]>([
    ['food', 7], ['water', 4], ['fuel', 10], ['materials', 9], ['medicine', 30],
  ])('recycles an exact quantity of %s and refunds the whole batch at half the base price', (id, refund) => {
    const s = playing()
    s.actions = 0
    const before = structuredClone(s)
    const result = recycleResource(s, id, 3)
    expect(result.ok).toBe(true)
    expect(s).toEqual({ ...before, credits: before.credits + refund,
      resources: { ...before.resources, [id]: before.resources[id] - 3 }, logs: s.logs })
    expect(storageUsed(s)).toBe(storageUsed(before) - 3)
    expect(s.logs).toHaveLength(before.logs.length + 1)
    expect(s.logs[0]?.text).toBe(result.message)
    expect(result.message).toContain('腾出 3 仓容')
    expect(resourceRecyclingValue(id, 3)).toBe(refund)
  })

  it.each(EQUIPMENT_DEFS)('sells stocked $name at its individual base value', item => {
    const s = playing()
    s.actions = 0
    expect(buyEquipment(s, item.id).ok).toBe(true)
    const before = s.credits
    const used = storageUsed(s)
    expect(recycleResource(s, item.id, 1).ok).toBe(true)
    expect(s.equipment[item.id]).toBe(item.pack - 1)
    expect(s.credits - before).toBe(Math.floor(item.price / item.pack / 2))
    expect(storageUsed(s)).toBe(used - 1)
    expect(recycleResource(s, item.id, item.pack).ok).toBe(false)
    expect(parseSave(JSON.stringify(s))?.equipment).toEqual(s.equipment)
  })

  it.each(['resource', 'equipment'])('frees a full warehouse for an immediate %s purchase', purchase => {
    const s = playing()
    s.day = 45
    s.actions = 0
    Object.assign(s.equipment, { shotgun: 1, shotgunAmmo: 2, firstAid: 3 })
    s.resources.water += storageCapacity(s) - storageUsed(s)
    const buy = () => purchase === 'resource' ? buyResource(s, 'fuel') : buyEquipment(s, 'firstAid')
    expect(buy().ok).toBe(false)
    expect(recycleResource(s, 'water', 20).ok).toBe(true)
    expect(storageUsed(s)).toBe(storageCapacity(s) - 20)
    expect(buy().ok).toBe(true)
    expect(s.actions).toBe(0)
    expect(s.day).toBe(45)
  })

  it('uses the same recycling price before and after winter, without profitable buy/sell loops', () => {
    for (const day of [1, 8, 1000]) {
      const s = playing(); s.day = day
      const before = s.credits
      expect(buyResource(s, 'water').ok).toBe(true)
      const paid = before - s.credits
      const afterPurchase = s.credits
      expect(recycleResource(s, 'water', 30).ok).toBe(true)
      expect(s.credits - afterPurchase).toBe(40)
      expect(s.credits).toBeLessThan(before)
      expect(s.totalSpent).toBe(paid)
    }
    expect(resourceRecyclingValue('water', 3)).toBe(4)
    expect(resourceRecyclingValue('water', 1) * 3).toBeLessThanOrEqual(resourceRecyclingValue('water', 3))
  })

  it('can recycle all stock and rejects a duplicate confirmation without changing anything', () => {
    const s = playing()
    expect(recycleResource(s, 'medicine', s.resources.medicine).ok).toBe(true)
    expect(s.resources.medicine).toBe(0)
    const before = structuredClone(s)
    expect(recycleResource(s, 'medicine', 3).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it.each([0, -1, 1.5, NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER + 1, 999999])('rejects invalid or excessive quantity %s atomically', quantity => {
    const s = playing()
    const before = structuredClone(s)
    expect(resourceRecyclingIssue(s, 'food', quantity)).not.toBe('')
    expect(recycleResource(s, 'food', quantity).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it('rejects unknown resources', () => {
    const s = playing()
    const before = structuredClone(s)
    expect(recycleResource(s, 'unknown' as Resource, 1).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it.each<[string, (s: GameState) => void]>([
    ['before the game starts', s => { s.started = false }],
    ['during an event', s => { s.event = { id: 'test', title: 'test', eyebrow: '', body: '', choices: [] } }],
    ['after game over', s => { s.gameOver = '旅程结束' }],
  ])('blocks recycling %s', (_name, block) => {
    const s = playing(); block(s)
    const before = structuredClone(s)
    expect(recycleResource(s, 'food', 1).ok).toBe(false)
    expect(s).toEqual(before)
  })

  it('keeps infinite cheat materials intact while allowing finite stock to free space', () => {
    const s = createGame(true)
    const before = structuredClone(s)
    expect(recycleResource(s, 'materials', 1).ok).toBe(false)
    expect(s).toEqual(before)
    expect(recycleResource(s, 'water', 10).ok).toBe(true)
    expect(s.resources.water).toBe(before.resources.water - 10)
    expect(storageUsed(s)).toBe(storageUsed(before) - 10)
  })

  it('supports existing saves and preserves stock, refund and history after reload', () => {
    const s = parseSave(JSON.stringify(playing()))!
    expect(s).not.toBeNull()
    expect(recycleResource(s, 'water', 7).ok).toBe(true)
    expect(parseSave(JSON.stringify(s))).toEqual(s)
  })
})
