import type { SurfaceLocationId } from './extraction'

export interface SurfaceJob {
  locationId: SurfaceLocationId
  name: string
  description: string
  actions: number
  wage: number
}

export const SURFACE_JOBS: readonly SurfaceJob[] = [
  { locationId: 'supermarket', name: '超市理货', description: '接一班临时工，把到货的罐头和瓶装水补上货架。', actions: 1, wage: 400 },
  { locationId: 'school', name: '图书室盘点', description: '帮学校清点馆藏，把还回来的书分好类、放回书架。', actions: 2, wage: 900 },
  { locationId: 'park', name: '公园养护', description: '跟园务班干一整班，清扫步道，修整入冬前的花坛。', actions: 3, wage: 1500 },
]
