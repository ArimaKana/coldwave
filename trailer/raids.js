// In-page choreography for the 3D raid shots, injected before the game loads.
// A scene places the actors, then fills in the input record that keyboard, mouse
// and touch controls normally fill in. Movement, hit detection, damage, enemy
// behaviour, loot and effects all come from the live game rules.
//
// Scene times are simulated seconds since the scene started. The timeline maps
// them to film time with `skip` (run before the first frame) and `speed`.
(() => {
  // Same base stats as buildEnemy() in src/game/raid.ts.
  const KINDS = {
    wolf: { hp: 52, speed: 2.95, damage: 16, sightRange: 8.2, hearingRange: 6.8 },
    bear: { hp: 155, speed: 1.74, damage: 30, sightRange: 7.8, hearingRange: 7.6 },
    raider: { hp: 84, speed: 2.15, damage: 14, sightRange: 9, hearingRange: 6.4 },
  }
  const TAU = Math.PI * 2
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v))
  const smooth = t => { t = clamp(t); return t * t * (3 - 2 * t) }
  const turn = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from))
  const bearing = (a, b) => Math.atan2(b.z - a.z, b.x - a.x)
  const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
  const asleep = { sightRange: 0, hearingRange: 0, speed: 0 }

  let scene, sim = 0, marks = new Set(), aim, log = [], camera, reveal = false

  function seeded(seed) {
    return () => {
      seed = seed + 0x6D2B79F5 | 0
      let v = Math.imul(seed ^ seed >>> 15, 1 | seed)
      v = v + Math.imul(v ^ v >>> 7, 61 | v) ^ v
      return ((v ^ v >>> 14) >>> 0) / 4294967296
    }
  }

  function enemy(s, kind, x, z, options = {}) {
    const base = KINDS[kind], { elite = false, awake = false, blind = false, weapon = 'rifle' } = options
    const hp = elite ? Math.round(base.hp * 1.38) : base.hp
    const e = {
      id: s.nextId++, x, z, kind, elite, hp, maxHp: hp,
      angle: bearing({ x, z }, s.player), speed: elite ? base.speed * 1.12 : base.speed,
      damage: elite ? Math.round(base.damage * 1.25) : base.damage,
      sightRange: base.sightRange, hearingRange: base.hearingRange,
      loadout: kind === 'raider' ? { weapon, axe: true, ammo: 14 } : undefined,
      cooldown: .35, wander: 9, wanderAngle: bearing({ x, z }, s.player), vx: 0, vz: 0,
      aiState: awake ? 'chase' : 'patrol', stateTimer: 0, telegraphDuration: 0,
      alertLevel: awake ? 'spotted' : 'none', alertTimer: awake ? 1.4 : 0, pursuitTimer: awake ? 60 : 0,
      strafeDir: 1, hitFlash: 0, looted: false,
    }
    if (blind) Object.assign(e, asleep)
    Object.assign(e, options.set)
    s.enemies.push(e)
    return e
  }
  /** The Frostspine Beast King with the stats awakenBoss() gives it on this map. */
  function boss(s, x, z, set = {}) {
    const hp = { low: 300, medium: 380, high: 460 }[s.location.danger]
    return enemy(s, 'bear', x, z, {
      elite: true, awake: true,
      set: { boss: 'guard', hp, maxHp: hp, sightRange: 11, speed: 2.35, damage: 26, aiState: 'recover', stateTimer: 1.25, ...set },
    })
  }
  const place = (s, x, z, angle = 0) => { Object.assign(s.player, { x, z, angle }) }

  // Per-step controls. Each call edits the input record for this step.
  const pad = {
    walk(s, i, to, { sprint = false, stop = .25, pace = 1 } = {}) {
      const d = gap(s.player, to)
      if (d <= stop) return true
      i.moveX = (to.x - s.player.x) / d * pace
      i.moveZ = (to.z - s.player.z) / d * pace
      i.sprint = sprint
      return false
    },
    run(i, angle, sprint = false) { i.moveX = Math.cos(angle); i.moveZ = Math.sin(angle); i.sprint = sprint },
    face(s, i, to, dt, rate = 14) {
      const want = typeof to === 'number' ? to : bearing(s.player, to)
      aim ??= s.player.angle
      aim += turn(aim, want) * (1 - Math.exp(-dt * rate))
      i.aimAngle = aim
    },
    roll(i, angle) { i.moveX = Math.cos(angle); i.moveZ = Math.sin(angle); i.dodge = true },
    /** True once, on the first step at or after `time`. */
    at(time, key = time) {
      if (sim + 1e-6 < time || marks.has(key)) return false
      marks.add(key)
      return true
    },
    /** Pulls the trigger at each listed time, or as soon after it as the gun allows. */
    shoot(s, i, times, dt) {
      const due = times.find((time, n) => sim + 1e-6 >= time && !marks.has(`shot${n}`))
      if (due === undefined || s.player.cooldown > dt + 1e-9) return
      marks.add(`shot${times.indexOf(due)}`)
      i.fire = true
    },
    during: (a, b) => sim >= a - 1e-6 && sim < b - 1e-6,
    get time() { return sim },
  }
  /** Rolls just before a live warning lands, inside the perfect-dodge window. */
  function rollAtLastMoment(i, e, angle, lead = .085) {
    if (e.aiState !== 'telegraph' || e.stateTimer > lead) return false
    const key = `roll${e.id}:${Math.round((sim + e.stateTimer) * 5)}`
    if (marks.has(key)) return false
    marks.add(key)
    pad.roll(i, angle)
    return true
  }

  const kit = { KINDS, TAU, enemy, boss, asleep, place, pad, bearing, gap, rollAtLastMoment, clamp, smooth }
  const scenes = {}

  // Scenery only: the player waits out of frame.
  scenes.empty = { setup(s, { stand = [2, 24] }) { place(s, ...stand) }, step() {} }

  // Cold open: open the golden cache, the Beast King wakes and answers with frost.
  scenes.wake = {
    setup(s, { stand }) {
      const cache = this.cache = s.containers.find(c => c.bossCache)
      place(s, stand[0], stand[1], bearing({ x: stand[0], z: stand[1] }, cache))
    },
    step(s, i, dt, { flee }) {
      const king = s.enemies.find(e => e.boss)
      if (!king) {
        const ready = pad.walk(s, i, this.cache, { stop: 1.12, pace: .62 })
        pad.face(s, i, this.cache, dt, 10)
        i.search = ready
        return
      }
      pad.face(s, i, king, dt, 9)
      if (king.aiState === 'telegraph' && king.telegraphKind === 'frost' && king.stateTimer < .62) pad.run(i, flee, true)
    },
  }

  // One weapon, a fixed cadence and targets that fall in order.
  scenes.gun = {
    setup(s, { stand, foes }) {
      place(s, ...stand)
      this.foes = foes.map(([kind, x, z, options]) => enemy(s, kind, x, z, options))
      s.player.angle = bearing(s.player, this.foes[0])
    },
    step(s, i, dt, { first, every, shots, drift, push = 0 }) {
      const foe = this.foes.find(e => e.hp > 0) ?? this.foes.at(-1)
      pad.face(s, i, foe, dt, 26)
      if (drift) { i.moveX = drift[0]; i.moveZ = drift[1] }
      if (push && foe.hp > 0) foe.speed = Math.max(foe.speed, push)
      pad.shoot(s, i, Array.from({ length: shots }, (_, n) => first + n * every), dt)
    },
  }

  // A fuel barrel in the middle of a crowd.
  scenes.barrel = {
    setup(s, { stand, foes }) {
      place(s, ...stand)
      this.barrel = s.barrels[0]
      for (const [kind, x, z, options] of foes) enemy(s, kind, x, z, options)
      s.player.angle = bearing(s.player, this.barrel)
    },
    step(s, i, dt, { first, retreat }) {
      if (!this.barrel.exploded) pad.face(s, i, this.barrel, dt, 30)
      if (pad.at(first)) i.fire = true
      if (retreat && pad.during(0, first - .1)) pad.run(i, retreat)
    },
  }

  // Perfect dodge into a counter against a bear, then again against a wolf.
  scenes.dodge = {
    setup(s, { stand, bear, wolf, bearHp }) {
      place(s, ...stand)
      this.bear = enemy(s, 'bear', ...bear, { awake: true, set: bearHp ? { hp: bearHp } : undefined })
      this.wolf = enemy(s, 'wolf', ...wolf, { set: { ...asleep } })
      s.player.angle = bearing(s.player, this.bear)
    },
    step(s, i, dt, { roll, fireAfter = .5, wolfAt, wolfRoll, wolfFire = .42 }) {
      const { bear, wolf } = this
      if (bear.hp > 0) {
        pad.face(s, i, bear, dt, 16)
        if (rollAtLastMoment(i, bear, roll)) this.rolled = sim
        if (s.counterTimer > 0 && this.rolled !== undefined && sim - this.rolled > fireAfter) i.fire = true
        return
      }
      this.freed ??= sim
      if (sim - this.freed > wolfAt && !this.released) {
        this.released = true
        Object.assign(wolf, { ...KINDS.wolf, hp: wolf.hp, aiState: 'chase', alertLevel: 'spotted', pursuitTimer: 60, cooldown: 0 })
      }
      pad.face(s, i, wolf, dt, 16)
      // A lunge covers 2.4 m: step into it, then roll as the jaws close.
      if (wolf.hp > 0 && this.released && this.wolfRolled === undefined) {
        if (gap(s.player, wolf) > 2.7) pad.walk(s, i, wolf, { pace: .8 })
        if (wolf.aiState === 'attack' && gap(s.player, wolf) < 2.1) { pad.roll(i, wolfRoll); this.wolfRolled = sim }
      }
      if (wolf.hp > 0 && s.counterTimer > 0 && sim - (this.wolfRolled ?? 1e9) > wolfFire) i.fire = true
    },
  }

  // The duel. `beats` is a list of [time, action, value] for the player.
  scenes.duel = {
    setup(s, { stand, at, king }) {
      place(s, ...stand)
      this.king = boss(s, ...at, king)
      for (const c of s.containers) if (c.bossCache) c.opened = true
      s.player.angle = bearing(s.player, this.king)
      this.move = null
    },
    step(s, i, dt, { beats, rolls = [], rollsFrom, shots = [], counterAfter }) {
      const { king } = this
      if (king.hp > 0 || !this.spot) pad.face(s, i, king, dt, 14)
      for (const [time, action, value] of beats) if (pad.at(time, `beat${time}${action}`)) this.move = { action, value }
      const move = this.move
      if (move?.action === 'to') pad.walk(s, i, { x: move.value[0], z: move.value[1] }, { sprint: move.value[2] })
      else if (move?.action === 'strafe' && king.hp > 0) {
        const a = bearing(s.player, king) + Math.PI / 2 * Math.sign(move.value)
        pad.run(i, a); i.moveX *= Math.abs(move.value); i.moveZ *= Math.abs(move.value)
      } else if (move?.action === 'loot') {
        const ready = pad.walk(s, i, king, { stop: 1.5 })
        pad.face(s, i, king, dt, 8)
        i.search = ready && !king.looted
      }
      if (king.hp > 0) {
        const n = this.rolls ?? 0
        if (rolls[n] != null && sim > (rollsFrom ?? 0)) {
          const toward = rolls[n] === 'through' ? bearing(s.player, king) : rolls[n]
          if (rollAtLastMoment(i, king, toward)) { this.rolls = n + 1; this.rolled = sim }
        }
        if (counterAfter && s.counterTimer > 0 && sim - (this.rolled ?? 1e9) > counterAfter) i.fire = true
        pad.shoot(s, i, shots, dt)
      }
    },
  }

  // Standing on the beacon until the lift leaves.
  scenes.extract = {
    setup(s, { stand, searched = 5, kills = 6 }) { place(s, ...stand, Math.PI); Object.assign(s, { searched, kills }); s.enemies.length = 0 },
    step(s, i, dt, { exit, hold }) {
      const there = pad.walk(s, i, { x: exit[0], z: exit[1] }, { sprint: true, stop: .35 })
      pad.face(s, i, Math.PI * .75, dt, 6)
      i.extract = there && sim >= hold
    },
  }

  // Phone footage: only the cast is placed here, the touches come from capture.mjs.
  scenes.phone = {
    setup(s, { stand, foes, ready }) {
      place(s, ...stand)
      s.player.cooldown = ready
      for (const [kind, x, z, options] of foes) enemy(s, kind, x, z, options)
    },
  }

  function track(keys, t) {
    if (t <= keys[0][0]) return keys[0]
    for (let n = 1; n < keys.length; n++) {
      const a = keys[n - 1], b = keys[n]
      if (t > b[0]) continue
      const raw = (t - a[0]) / Math.max(1e-6, b[0] - a[0]), u = b[4] === 'linear' ? raw : smooth(raw)
      const mix = (p, q) => p + (q - p) * u
      const at = Array.isArray(a[1]) && Array.isArray(b[1]) ? [mix(a[1][0], b[1][0]), mix(a[1][1], b[1][1])] : b[1]
      // A key without a point follows the game camera; blend between the two.
      const follow = mix(a[1] ? 0 : 1, b[1] ? 0 : 1)
      return [t, at ?? a[1], Math.exp(mix(Math.log(a[2]), Math.log(b[2]))), [mix(a[3]?.[0] ?? 0, b[3]?.[0] ?? 0), mix(a[3]?.[1] ?? 0, b[3]?.[1] ?? 0)], , follow]
    }
    return keys.at(-1)
  }

  // Runs while the 3D scene is being built, so actor models match the new cast.
  window.__raidSetup = s => {
    if (!scene) return
    const { def, options } = scene
    s.enemies.length = 0
    s.reinforcementsSpawned = 9
    s.rng = seeded(options.seed ?? 11)
    s.notice.ttl = 0
    for (const [key, value] of Object.entries(options.state ?? {})) s[key] = value
    // Clears the stage: barrels and caches can be moved, never added.
    options.barrels?.forEach((at, n) => { if (s.barrels[n]) [s.barrels[n].x, s.barrels[n].z] = at })
    if (options.clear) for (const c of s.containers) if (Math.hypot(c.x - options.clear[0], c.z - options.clear[1]) < options.clear[2]) { c.x = 47; c.z = 1 }
    def.setup?.(s, options, kit)
  }
  window.__raidInput = (s, input, dt) => {
    if (!scene?.def.step) { sim += dt; return input }
    Object.assign(input, { moveX: 0, moveZ: 0, aimAngle: undefined, aimAssist: undefined, fire: false, attack: false, search: false, extract: false, heal: false, dodge: false, sprint: false })
    scene.def.step(s, input, dt, scene.options, kit)
    sim += dt
    return input
  }
  window.__raidFrame = s => {
    if (reveal) { s.fog.visible.fill(1); s.fog.explored.fill(1); s.fog.version++ }
    if (window.__raidSeen === s.elapsed) return
    window.__raidSeen = s.elapsed
    for (const e of s.events) {
      if (e.type === 'shot' && !e.friendly || e.type === 'barrelHit' || e.type === 'bulletImpact') continue
      const king = s.enemies.find(x => x.boss)
      const detail = [e.phase ?? e.kind ?? e.weapon ?? e.target ?? '', e.damage ?? '', e.killed ? 'KILL' : ''].filter(Boolean).join(' ')
      log.push({ sim: +sim.toFixed(3), film: +(window.__filmTime ?? 0).toFixed(3), type: e.type, detail, x: +(e.x ?? 0).toFixed(1), z: +(e.z ?? 0).toFixed(1), king: king?.hp })
    }
  }
  // Keeps the game's own shake and recoil; only the framing is replaced.
  window.__raidCamera = (view, target, offset, shake, recoil) => {
    if (!camera) return
    const [, at, zoom, shift = [0, 0], , follow = at ? 0 : 1] = track(camera, window.__filmTime ?? 0)
    const x = target.x * follow + (at?.[0] ?? 0) * (1 - follow) + shift[0] + recoil.x
    const z = target.z * follow + (at?.[1] ?? 0) * (1 - follow) + shift[1] + recoil.z
    const y = target.y + recoil.y
    view.zoom = zoom * (1 + (view.zoom - 1) * follow)
    view.position.set(x + offset.x + shake.x, y + offset.y + shake.y, z + offset.z + shake.z)
    const look = target.clone()
    look.set(x + shake.x * .35, y + shake.y * .35, z + shake.z * .35)
    view.lookAt(look)
  }
  window.__raidStage = {
    load(name, options = {}, cameraKeys, showAll) {
      if (!scenes[name]) throw new Error(`Unknown raid scene ${name}`)
      scene = { def: scenes[name], options }
      camera = cameraKeys
      reveal = !!showAll
      sim = 0; aim = undefined; marks = new Set(); log = []
    },
    get log() { return log },
    get sim() { return sim },
  }
})()
