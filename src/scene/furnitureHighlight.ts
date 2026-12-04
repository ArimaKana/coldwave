import * as Model from './model'

/** A shared tint and a bounding frame, without changing the furniture's cached materials. */
export function createFurnitureHighlight(color: string, opacity: number) {
  const root = new Model.Group()
  const bounds = new Model.Bounds()
  const frame = new Model.BoundsFrame(bounds, color)
  frame.renderOrder = 10
  root.add(frame)
  root.visible = false

  const tint = new Model.Unlit({
    color, transparent: true, opacity, depthWrite: false, fog: false,
    depthBias: -2,
  })
  let target: Model.Node | null = null
  const surfaces: { source: Model.Mesh; overlay: Model.Mesh }[] = []

  function update() {
    if (!target) return
    target.updateWorldMatrix(true, true)
    for (const { source, overlay } of surfaces) overlay.matrix.copyFrom(source.matrixWorld)
  }

  function setTarget(next: Model.Node | null, placementUpdated = false) {
    if (next === target && !placementUpdated) return
    if (next !== target) {
      // Overlay meshes borrow the model geometry; only the model owns its disposal.
      for (const { overlay } of surfaces) root.remove(overlay)
      surfaces.length = 0
      target = next
      root.visible = !!target
      target?.traverseVisible(source => {
        if (!(source instanceof Model.Mesh)) return
        const overlay = new Model.Mesh(source.geometry, tint)
        overlay.matrixAutoUpdate = false
        overlay.renderOrder = 9
        surfaces.push({ source, overlay })
        root.add(overlay)
      })
    }
    if (!target) return
    update()
    bounds.setFromObject(target).expandByScalar(.035)
    frame.fit()
  }

  return {
    root, setTarget, update,
    get active() { return !!target },
    dispose() {
      setTarget(null)
      root.removeFromParent()
      frame.material.dispose()
      tint.dispose()
    },
  }
}
