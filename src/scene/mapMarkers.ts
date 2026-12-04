import type { Billboard } from './model'
import { Vector3 } from './model'
import type { OrthoView } from './view'

/** The map controls keep their screen size and remain sharp outside the camera's focus band. */
export function createMapMarkers(host: HTMLElement) {
  const layer = document.createElement('div')
  layer.className = 'map-markers'
  layer.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none'
  layer.setAttribute('aria-hidden','true')
  host.appendChild(layer)
  const projected = new Vector3()
  let revision = -1, lastWidth = 0, lastHeight = 0
  let items: { marker: Billboard; image: HTMLImageElement }[] = []
  return {
    set(markers: Billboard[]) {
      revision = -1
      layer.replaceChildren()
      items = markers.map(marker => {
        const image = document.createElement('img')
        image.style.cssText = 'position:absolute;width:34px;height:34px;left:-17px;top:-17px'
        image.alt = ''
        image.src = (marker.material.map!.source as HTMLCanvasElement).toDataURL()
        layer.appendChild(image)
        return { marker,image }
      })
    },
    update(view: OrthoView, width: number, height: number) {
      if (revision === view.revision && lastWidth === width && lastHeight === height) return
      revision = view.revision
      lastWidth = width
      lastHeight = height
      for (const { marker, image } of items) {
        view.project(projected.copyFrom(marker.position))
        image.hidden = !marker.visible || Math.abs(projected.z)>1
        image.style.transform = 'translate('+((projected.x+1)*width/2)+'px,'+((1-projected.y)*height/2)+'px)'
      }
    },
    dispose() { layer.remove() },
  }
}
