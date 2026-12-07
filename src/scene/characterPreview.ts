import * as Model from './model'
import type { CharacterAppearance } from '../game/types'
import { createCharacter } from './characters'
import { disposeGroup } from './models'

import { withStudio } from './galacean/studio'

const portraits = new Map<string, string>()
let queue: Promise<unknown> = Promise.resolve()
export function characterPortraits(people: { id: string; appearance: CharacterAppearance }[]): Promise<Record<string, string>> {
  const render = async () => {
    const missing = people.filter(p => !portraits.has(JSON.stringify(p.appearance)))
    if (missing.length) {
      await withStudio(144, 180, async (studio, camera) => {
        camera.position.set(2, 2.15, 6)
        camera.lookAt(new Model.Vector3(0,.94,0))
        camera.left = -.84; camera.right = .84; camera.top = 1.05; camera.bottom = -1.05; camera.updateProjectionMatrix()
        for (const p of missing) {
          const key = JSON.stringify(p.appearance)
          if (portraits.has(key)) continue
          const model = createCharacter(p.appearance); studio.root.add(model)
          try {
            if (!studio.render(camera)) throw new Error('人物预览的 WebGL 2 画面已中断。')
            portraits.set(key, studio.canvas.toDataURL('image/png'))
          } finally { studio.root.remove(model); disposeGroup(model) }
          if (portraits.size > 128) portraits.delete(portraits.keys().next().value!)
        }
      })
    }
    return Object.fromEntries(people.map(p => [p.id, portraits.get(JSON.stringify(p.appearance))!]))
  }
  const next = queue.then(render, render); queue = next.catch(() => undefined); return next
}
