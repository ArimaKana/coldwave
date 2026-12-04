import { Camera, DiffuseMode, DirectLight, Entity, Layer, MeshRenderer, PointLight, ShadowType, TextureCube, TextureFormat } from '@galacean/engine-core'
import { Color, Matrix, SphericalHarmonics3, Vector3 } from '@galacean/engine-math'
import { WebGLEngine, WebGLMode } from '@galacean/engine-rhi-webgl'
import { Group, Instances, Mesh, type Node, type Geometry } from '../model'
import { finishBuild } from '../loading'
import type { OrthoView } from '../view'
import { MaterialLibrary, materialVariant } from './materials'
import { Restore, uploadMesh } from './meshes'
import { roomLight } from './roomLight'

type MeshAsset = ReturnType<typeof uploadMesh>
type MaterialAsset = ReturnType<MaterialLibrary['create']>
type Reference<T> = { asset: T; release: () => void }

/** Model data may outlive an engine. A GPU asset belongs to one context and is freed with its last entity. */
function acquire<K,T extends { dispose(): void }>(cache: Map<K,{ asset:T; refs:number }>, key:K, make:() => T): Reference<T> {
  let entry = cache.get(key)
  if (!entry) cache.set(key, entry = { asset: make(), refs: 0 })
  entry.refs++
  return { asset: entry.asset, release() { if (--entry.refs === 0) { cache.delete(key); entry.asset.dispose() } } }
}

export async function createViewport(alpha = false) {
  const canvas = document.createElement('canvas')
  const options = { alpha, preserveDrawingBuffer: alpha }
  let gl: WebGL2RenderingContext | null = null
  let engine: WebGLEngine | undefined
  try {
    // Galacean owns depth, stencil and MSAA in its render targets. Acquire the
    // display context here so a failed engine initialization can also release it.
    gl = canvas.getContext('webgl2', { ...options, antialias: false, depth: false, stencil: false })
    if (!gl || typeof gl.createVertexArray !== 'function') throw new Error('WebGL 2 unavailable')
    engine = await WebGLEngine.create({ canvas, graphicDeviceOptions: { ...options, webGLMode: WebGLMode.WebGL2 } })
    return new Viewport(engine, canvas, gl, alpha)
  } catch (cause) {
    engine?.destroy()
    gl?.getExtension('WEBGL_lose_context')?.loseContext()
    throw new Error('此设备未能创建 WebGL 2 场景。请启用硬件加速，或使用支持 WebGL 2 的浏览器重试。', { cause })
  }
}

export class Viewport {
  readonly scene
  readonly camera: Camera
  readonly root = new Group()
  lost = false
  private readonly library: MaterialLibrary
  private readonly dirty = new Set<() => void>()
  private readonly dynamic = new Map<Instances, MeshAsset>()
  private readonly pending = new Map<Node,Entity>()
  private readonly meshes = new Map<Geometry | Instances,{ asset:MeshAsset; refs:number }>()
  private readonly materials = new Map<string,{ asset:MaterialAsset; refs:number }>()
  private previousView?: OrthoView
  private viewRevision = -1
  private pixelRatio = 1
  private disposed = false

  constructor(readonly engine: WebGLEngine, readonly canvas: HTMLCanvasElement, readonly gl: WebGL2RenderingContext, alpha: boolean) {
    this.library = new MaterialLibrary(engine)
    this.scene = engine.sceneManager.activeScene
    this.scene.background.solidColor.set(1,1,1,alpha ? 0 : 1)
    this.scene.castShadows = false
    this.scene.shadowDistance = 155
    this.camera = this.scene.createRootEntity('camera').addComponent(Camera)
    this.camera.isOrthographic = true
    this.camera.cullingMask = Layer.Layer0
    this.camera.enablePostProcess = false
    this.camera.enableHDR = false
    this.camera.msaaSamples = 1
    const root = this.scene.createRootEntity('world')
    this.attach(this.root, root)
    const room = roomLight()
    const reflections = new TextureCube(engine, room.size, TextureFormat.R8G8B8A8, true, true)
    const upload = () => {
      room.faces.forEach((pixels, face) => reflections.setPixelBuffer(face, pixels))
      reflections.generateMipmaps()
    }
    upload()
    engine.resourceManager.addContentRestorer(new Restore(reflections, upload))
    this.scene.ambientLight.specularTexture = reflections
    this.scene.ambientLight.specularIntensity = .7
    this.scene.shaderData.setVector3('scene_RoomSky', room.sky)
    this.scene.shaderData.setVector3('scene_RoomGround', room.ground)
    engine.on('devicelost', () => { this.lost = true })
    engine.on('devicerestored', () => { this.lost = false; this.viewRevision = -1 })
  }

  hemisphere(skyColor: Color, groundColor: Color, intensity: number) {
    const sky = skyColor.toLinear(new Color()), ground = groundColor.toLinear(new Color())
    // A linear sky-to-ground irradiance ramp has only the constant and Y harmonics.
    // Galacean folds the cosine convolution into these coefficients when it uploads them.
    const sh = new SphericalHarmonics3()
    const middle = Color.add(sky, ground, new Color()).scale(.5 / .886227)
    const slope = new Vector3(ground.r - sky.r, ground.g - sky.g, ground.b - sky.b).scale(.5 / 1.023327)
    sh.coefficients.set([middle.r, middle.g, middle.b, slope.x, slope.y, slope.z])
    const ambient = this.scene.ambientLight
    ambient.diffuseSphericalHarmonics = sh
    ambient.diffuseMode = DiffuseMode.SphericalHarmonics
    ambient.diffuseIntensity = intensity
    this.scene.shaderData.setVector3('scene_SkyFill', new Vector3(sky.r, sky.g, sky.b).scale(intensity / Math.PI))
    this.scene.shaderData.setVector3('scene_GroundFill', new Vector3(ground.r, ground.g, ground.b).scale(intensity / Math.PI))
  }
  sunlight(from: Vector3, to: Vector3, color: Color, intensity: number) {
    const entity = this.scene.createRootEntity('sun')
    entity.transform.position = from; entity.transform.lookAt(to)
    const light = entity.addComponent(DirectLight)
    color.toLinear(light.color).scale(intensity / Math.PI)
    light.shadowType = ShadowType.None
    light.shadowStrength = 1; light.shadowBias = .25; light.shadowNormalBias = .35
    return light
  }
  pointLight() { return this.scene.createRootEntity('fixture').addComponent(PointLight) }
  setPixelRatio(ratio: number) { this.pixelRatio = ratio }
  getPixelRatio() { return this.pixelRatio }
  setSize(width: number, height: number) {
    const w = Math.max(1,Math.round(width*this.pixelRatio)), h = Math.max(1,Math.round(height*this.pixelRatio))
    if (this.canvas.width !== w) this.engine.canvas.width = w
    if (this.canvas.height !== h) this.engine.canvas.height = h
    // The drawing buffer is device pixels, the layout box must stay in CSS
    // pixels or the scene renders at pixelRatio scale and drifts out from
    // under the DOM overlays anchored to the same camera.
    const css = `${width}px`, cssHeight = `${height}px`
    if (this.canvas.style.width !== css) this.canvas.style.width = css
    if (this.canvas.style.height !== cssHeight) this.canvas.style.height = cssHeight
  }

  private attach(node: Node, parent: Entity) {
    const entity = parent.createChild(node.name)
    const renderer = node instanceof Mesh ? entity.addComponent(MeshRenderer) : null
    let geometry: Geometry | undefined, variant = ''
    let mesh: Reference<MeshAsset> | undefined, material: Reference<MaterialAsset> | undefined
    const sync = () => {
      entity.isActive = node.visible
      const local = node.readMatrix()
      if (!Matrix.equals(entity.transform.localMatrix,local)) entity.transform.localMatrix = local
      if (!(node instanceof Mesh) || !renderer) return
      if (geometry !== node.geometry) {
        const previous = mesh
        geometry = node.geometry
        mesh = acquire(this.meshes, node instanceof Instances ? node : geometry, () => uploadMesh(this.engine, node))
        renderer.mesh = mesh.asset.mesh
        previous?.release()
        if (node instanceof Instances && node.dynamic) this.dynamic.set(node,mesh.asset)
      }
      const key = materialVariant(node)
      if (key !== variant) {
        const previous = material
        material = acquire(this.materials,key,() => this.library.create(node))
        renderer.setMaterial(material.asset.material)
        previous?.release()
        variant = key
      }
      renderer.castShadows = node.castShadow
      renderer.receiveShadows = node.receiveShadow
      renderer.enableVertexColor = !!node.material.spec.vertexColors
      renderer.priority = node.renderOrder
    }
    const detach = () => {
      for (const child of node.children) { this.pending.delete(child); child.binding?.detach() }
      this.dirty.delete(sync)
      if (node instanceof Instances) this.dynamic.delete(node)
      node.binding = undefined
      entity.destroy()
      mesh?.release(); material?.release()
    }
    node.binding = { dirty: () => this.dirty.add(sync), added: child => this.pending.set(child,entity), detach }
    sync()
    for (const child of node.children) this.pending.set(child,entity)
  }

  *prepare() {
    for (const [node,parent] of this.pending) {
      this.pending.delete(node)
      if (!parent.destroyed && node.parent?.binding && !node.binding) this.attach(node,parent)
      yield
    }
  }
  render(view: OrthoView, time = 0) {
    if (this.lost || this.gl.isContextLost()) return false
    finishBuild(this.prepare())
    for (const sync of this.dirty) sync()
    this.dirty.clear()
    for (const [node,mesh] of this.dynamic) if (node.visible && node.parent?.visible) mesh.update()
    if (this.previousView !== view || this.viewRevision !== view.revision) {
      this.previousView = view
      this.viewRevision = view.revision
      const transform = this.camera.entity.transform
      transform.position = view.position
      transform.rotationQuaternion = view.orientation
      this.camera.nearClipPlane = view.near
      this.camera.farClipPlane = view.far
      this.camera.orthographicSize = view.height() / 2
      this.camera.aspectRatio = (view.right - view.left) / (view.top - view.bottom)
    }
    this.scene.shaderData.setFloat('scene_WeatherTime',time)
    this.engine.update()
    return !this.gl.isContextLost()
  }
  refresh(surface: import('../model').Surface) {
    for (const { asset } of this.materials.values()) if (asset.source === surface) asset.update()
  }
  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.root.binding?.detach()
    this.pending.clear()
    this.engine.destroy()
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.canvas.remove()
  }
}
