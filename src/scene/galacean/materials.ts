import { BaseMaterial, BlendMode, CompareFunction, Engine, Material, PBRMaterial, RenderFace, Shader, ShaderPass, StencilOperation, Texture2D, TextureFilterMode, TextureFormat, TextureWrapMode, UnlitMaterial } from '@galacean/engine-core'
import { Color, Vector2 } from '@galacean/engine-math'
import { Instances, Mesh, TextureSource, Unlit } from '../model'
import { Restore } from './meshes'
import vertex from './model.vert.glsl?raw'
import fragment from './model.frag.glsl?raw'
import pbrVertex from './pbr.vert.glsl?raw'
import pbrFragment from './pbr.frag.glsl?raw'
import lighting from './lighting.glsl?raw'

// The shadow pass writes the hardware depth attachment.
const shadowFragment = 'void main() { gl_FragColor = vec4(0.); }'

function modelShader() {
  return Shader.find('coldwave-model') ?? Shader.create('coldwave-model', [
    new ShaderPass('Forward', vertex, lighting + fragment, { pipelineStage: 'Forward' }),
    new ShaderPass('ShadowCaster', '#define CW_SHADOW_PASS\n' + vertex, shadowFragment, { pipelineStage: 'ShadowCaster' }),
  ])
}

/** Use the same PBR shading for ordinary meshes and instanced floorboards. */
function pbrShader(instanced: boolean) {
  const name = instanced ? 'coldwave-pbr-instanced' : 'coldwave-pbr'
  const cached = Shader.find(name)
  if (cached) return cached
  const base = instanced ? modelShader() : Shader.find('pbr')
  const forwardVertex = instanced ? '#define CW_PBR_INSTANCES\n' + vertex : pbrVertex
  const passes = base.subShaders[0].passes.map(pass =>
    pass.getTagValue('pipelineStage') === 'Forward'
      ? new ShaderPass('Forward', forwardVertex, lighting + pbrFragment, { pipelineStage: 'Forward' })
      : pass)
  return Shader.create(name, passes)
}

// Reuse the same CPU pixels when the world and thumbnail studios upload a finish.
const heightMaps = new WeakMap<TextureSource, { pixels: Uint8Array | Uint8ClampedArray; normals: Map<number, Uint8Array> }>()

function heightNormals(source: TextureSource, scale: number) {
  const { width, height } = source
  let map = heightMaps.get(source)
  if (!map) {
    const pixels = source.source instanceof Uint8Array ? source.source : source.source.getContext('2d')!.getImageData(0, 0, width, height).data
    map = { pixels, normals: new Map() }
    heightMaps.set(source, map)
  }
  const cached = map.normals.get(scale)
  if (cached) return cached
  const { pixels } = map
  const normals = new Uint8Array(width * height * 4)
  const scaleX = scale * width / (2 * 255), scaleY = scale * height / (2 * 255)
  for (let y = 0; y < height; y++) {
    const row = y * width * 4
    const above = (y === 0 ? height - 1 : y - 1) * width * 4
    const below = (y === height - 1 ? 0 : y + 1) * width * 4
    for (let x = 0; x < width; x++) {
      const left = row + (x === 0 ? width - 1 : x - 1) * 4
      const right = row + (x === width - 1 ? 0 : x + 1) * 4
      const dx = (pixels[left] - pixels[right]) * scaleX
      const dy = (pixels[above + x * 4] - pixels[below + x * 4]) * scaleY
      const factor = 127 / Math.sqrt(dx * dx + dy * dy + 1)
      const offset = row + x * 4
      normals[offset] = 128 + dx * factor
      normals[offset + 1] = 128 + dy * factor
      normals[offset + 2] = 128 + factor
      normals[offset + 3] = 255
    }
  }
  map.normals.set(scale, normals)
  return normals
}

export function materialVariant(node: Mesh) {
  const s = node.material
  return [s.id, node instanceof Instances, node instanceof Instances && !!node.colors, !!s.spec.vertexColors, !!node.userData.raidCover].join('/')
}

export class MaterialLibrary {
  private readonly textures = new Map<TextureSource, Map<string, { texture: Texture2D; refs: number }>>()
  constructor(private readonly engine: Engine) {}

  private texture(source: TextureSource, usage: 'color' | 'normal' | 'linear', release: (() => void)[], bumpScale = 0) {
    let variants = this.textures.get(source)
    if (!variants) this.textures.set(source, variants = new Map())
    const key = usage + bumpScale
    let entry = variants.get(key)
    if (!entry) {
      const { width, height } = source
      const mip = source.mipmaps
      const texture = new Texture2D(this.engine, width, height, TextureFormat.R8G8B8A8, mip, usage === 'color')
      texture.wrapModeU = texture.wrapModeV = source.repeatWrap ? TextureWrapMode.Repeat : TextureWrapMode.Clamp
      texture.filterMode = mip ? TextureFilterMode.Trilinear : TextureFilterMode.Bilinear
      texture.anisoLevel = source.anisotropy
      const pixels = usage === 'normal' ? heightNormals(source, bumpScale) : source.source
      function upload() {
        if (pixels instanceof Uint8Array) texture.setPixelBuffer(pixels)
        else texture.setImageSource(pixels, 0, true)
        if (mip) texture.generateMipmaps()
      }
      upload()
      this.engine.resourceManager.addContentRestorer(new Restore(texture, upload))
      variants.set(key, entry = { texture, refs: 0 })
    }
    entry.refs++
    release.push(() => {
      if (--entry.refs) return
      entry.texture.destroy()
      variants.delete(key)
      if (!variants.size) this.textures.delete(source)
    })
    return entry.texture
  }

  create(node: Mesh) {
    const s = node.material, spec = s.spec, releases: (() => void)[] = []
    const effect = spec.effect
    const custom = !!effect || (s instanceof Unlit && (node instanceof Instances || spec.vertexColors || spec.fog !== undefined || node.userData.raidCover))
    const material = custom ? new BaseMaterial(this.engine, modelShader()) : s instanceof Unlit ? new UnlitMaterial(this.engine) : new PBRMaterial(this.engine)
    if (material instanceof PBRMaterial) material.shader = pbrShader(node instanceof Instances)
    material.name = s.name
    material.isTransparent = s.transparent
    material.renderFace = spec.doubleSided ? RenderFace.Double : RenderFace.Front
    material.blendMode = spec.additive ? BlendMode.Additive : BlendMode.Normal
    const data = material.shaderData
    if (node instanceof Instances) {
      data.enableMacro('CW_INSTANCES')
      if (node.colors) data.enableMacro('CW_INSTANCE_COLOR')
    }
    if (spec.vertexColors) data.enableMacro('CW_VERTEX_COLOR')
    if (node.userData.raidCover) data.enableMacro('CW_RAID_COVER')
    if (spec.fog === false) data.enableMacro('CW_NO_FOG')
    if (custom) {
      if (effect) data.enableMacro('CW_' + effect.toUpperCase())
      if (!(s instanceof Unlit)) data.enableMacro('CW_LIT')
      if (['grass','flower','leaf'].includes(effect ?? '')) data.enableMacro('CW_TOON')
      data.setFloat('material_Powered', spec.powered ? 1 : 0)
      data.setVector2('material_Repeat', s.map?.repeat ?? new Vector2(1, 1))
      if (s.map) { data.setTexture('material_BaseTexture', this.texture(s.map,'color',releases)); data.enableMacro('MATERIAL_HAS_BASETEXTURE') }
    } else if (material instanceof PBRMaterial || material instanceof UnlitMaterial) {
      if (s.map) {
        material.baseTexture = this.texture(s.map, 'color', releases)
        material.tilingOffset.set(s.map.repeat.x,s.map.repeat.y,0,0)
      }
      if (material instanceof PBRMaterial) {
        material.metallic = spec.metalness ?? 0
        material.roughness = s.roughness
        material.clearCoat = spec.clearcoat ?? 0
        material.clearCoatRoughness = spec.clearcoatRoughness ?? .45
        if (spec.sheen && spec.sheenColor) {
          spec.sheenColor.toLinear(material.sheenColor).scale(spec.sheen)
          material.sheenRoughness = spec.sheenRoughness ?? .85
        }
        if (s.emissiveMap) material.emissiveTexture = this.texture(s.emissiveMap, 'color', releases)
        if (spec.roughnessMap) material.roughnessMetallicTexture = this.texture(spec.roughnessMap, 'linear', releases)
        if (spec.bumpMap && spec.bumpScale) material.normalTexture = this.texture(spec.bumpMap, 'normal', releases, spec.bumpScale)
      }
    }
    const state = material.renderState
    // The visible opaque surface sets one stencil bit. Windblown snow mist reads it
    // in the transparent pass, so the cutaway stays clear as rooms or the camera move.
    const stencil = state.stencilState
    const indoorBit = 1
    if (!s.transparent && s.depthWrite) {
      stencil.enabled = true
      stencil.writeMask = indoorBit
      stencil.referenceValue = spec.fog === false ? indoorBit : 0
      stencil.passOperationFront = stencil.passOperationBack = StencilOperation.Replace
    } else if (spec.exteriorOnly) {
      stencil.enabled = true
      stencil.mask = indoorBit
      stencil.writeMask = 0
      stencil.referenceValue = indoorBit
      stencil.compareFunctionFront = stencil.compareFunctionBack = CompareFunction.NotEqual
    }
    state.rasterState.depthBias = spec.depthBias ?? 0
    const color = new Color()
    const update = () => {
      color.set(s.color.r,s.color.g,s.color.b,s.opacity)
      color.toLinear(color)
      data.setColor('material_BaseColor', color)
      state.depthState.enabled = s.depthTest
      state.depthState.writeEnabled = s.depthWrite
      if (material instanceof PBRMaterial) {
        const emission = material.emissiveColor
        s.emissive.toLinear(emission)
        emission.set(emission.r * s.emissiveIntensity, emission.g * s.emissiveIntensity, emission.b * s.emissiveIntensity, 1)
      }
    }
    update()
    return { source: s, material: material as Material, update, dispose() { material.destroy(); releases.forEach(release => release()) } }
  }
}
