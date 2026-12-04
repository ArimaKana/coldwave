import { Blitter, Camera, Engine, Material, PostProcessPass, RenderTarget, Shader, Texture2D } from '@galacean/engine-core'
import { Vector3 } from '@galacean/engine-math'

const vertex = `
attribute vec4 POSITION_UV;
varying vec2 uv;
void main() { gl_Position = vec4(POSITION_UV.xy,0.,1.); uv = POSITION_UV.zw; }`
const fragment = `
#include <common>
uniform sampler2D renderer_BlitTexture;
uniform vec4 renderer_texelSize;
uniform vec3 material_Focus;
varying vec2 uv;
void main() {
  float distance = abs(uv.y-material_Focus.y + (uv.x-.5)*material_Focus.x*.06);
  vec2 radius = renderer_texelSize.xy * material_Focus.z * smoothstep(.17,.5,distance);
  vec4 c = texture2DSRGB(renderer_BlitTexture,uv)*.32;
  c += texture2DSRGB(renderer_BlitTexture,uv+radius*vec2(.94,.34))*.17;
  c += texture2DSRGB(renderer_BlitTexture,uv-radius*vec2(.94,.34))*.17;
  c += texture2DSRGB(renderer_BlitTexture,uv+radius*vec2(-.34,.94))*.17;
  c += texture2DSRGB(renderer_BlitTexture,uv-radius*vec2(-.34,.94))*.17;
  gl_FragColor = c;
}`

/** A single five-tap pass keeps the centre sharp and avoids a second full-size scene target. */
export class TiltShift extends PostProcessPass {
  private readonly material: Material
  constructor(engine: Engine) {
    super(engine)
    this.material = new Material(engine, Shader.find('coldwave-focus') ?? Shader.create('coldwave-focus',vertex,fragment))
    this.material.renderState.depthState.enabled = false
    this.material.renderState.depthState.writeEnabled = false
    engine.addPostProcessPass(this)
  }
  resize(width: number, height: number, focus: number, pixelRatio: number) {
    this.material.shaderData.setVector3('material_Focus', new Vector3(width/height,focus,pixelRatio*(Math.min(width,height)<600 ? 1.7 : 2.7)))
  }
  onRender(_camera: Camera, source: Texture2D, target: RenderTarget) {
    Blitter.blitTexture(this.engine,source,target,0,undefined,this.material)
  }
  override _onDestroy() { this.material.destroy(); super._onDestroy() }
}
