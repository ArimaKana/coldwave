import type { GameState } from './types'

const SURNAMES = Array.from('张王李赵刘陈杨黄周吴徐孙马朱胡郭何林罗高郑梁谢宋唐许韩冯邓曹彭曾萧田董袁潘蔡蒋叶杜苏')
const GIVEN_NAMES = ['安宁', '知远', '清和', '予安', '景明', '云舒', '言川', '书禾', '望舒', '沐阳', '星河', '以宁', '嘉树', '南星', '雨桐', '若溪', '怀瑾', '子衿', '清越', '修远', '承泽', '明澈', '念初', '映雪', '亦航', '时雨', '乐言', '向晨', '闻溪', '锦年', '之恒', '月白']

/** Keep established names when possible; choose replacements deterministically by identity. */
export function uniqueSurvivorName(preferred: string, id: string, occupied: Iterable<string>): string {
  const used = new Set(['你', ...Array.from(occupied, name => name.trim())])
  const name = preferred.trim()
  if (name && !used.has(name)) return name
  let seed = 0
  for (const char of id) seed = (Math.imul(seed, 31) + char.charCodeAt(0)) >>> 0
  const count = SURNAMES.length * GIVEN_NAMES.length
  for (let i = 0; i < count; i++) {
    const index = (seed + i) % count
    const candidate = SURNAMES[Math.floor(index / GIVEN_NAMES.length)]! + GIVEN_NAMES[index % GIVEN_NAMES.length]!
    if (!used.has(candidate)) return candidate
  }
  // Imported saves can outgrow the pool; never reintroduce a duplicate.
  for (let suffix = 2; ; suffix++) {
    const candidate = `${name || '幸存者'}·${suffix}`
    if (!used.has(candidate)) return candidate
  }
}

export function normalizeSurvivorNames(state: Pick<GameState, 'survivors' | 'event'>) {
  // Reserve all existing names so fixing an earlier duplicate cannot rename a
  // later resident whose name was already unique.
  const reserved = new Set(state.survivors.map(person => person.name.trim()))
  const seen = new Set(['你'])
  for (const person of state.survivors) {
    const name = person.name.trim()
    person.name = !name || seen.has(name) ? uniqueSurvivorName(name, person.id, reserved) : name
    seen.add(person.name)
    reserved.add(person.name)
  }
  const event = state.event
  if (!event) return
  const visitors = new Map<string, string>()
  for (const choice of event.choices) {
    const person = choice.effect.survivor
    if (!person) continue
    const previous = person.name
    person.name = visitors.get(person.id) ?? uniqueSurvivorName(previous, person.id, reserved)
    visitors.set(person.id, person.name)
    reserved.add(person.name)
    if (previous && previous !== person.name) {
      event.body = event.body.replaceAll(previous, person.name)
      choice.label = choice.label.replaceAll(previous, person.name)
      choice.description = choice.description.replaceAll(previous, person.name)
    }
  }
}
