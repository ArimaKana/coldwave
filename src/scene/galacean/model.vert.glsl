#include <common>
#include <transform_declare>
attribute vec3 POSITION;
attribute vec3 NORMAL;
attribute vec2 TEXCOORD_0;
#ifdef CW_VERTEX_COLOR
attribute vec4 COLOR_0;
#endif
#ifdef CW_INSTANCES
attribute vec4 INSTANCE_ROW_0;
attribute vec4 INSTANCE_ROW_1;
attribute vec4 INSTANCE_ROW_2;
#endif
#ifdef CW_INSTANCE_COLOR
attribute vec3 INSTANCE_COLOR;
#endif
#ifdef CW_FLOWER
attribute vec3 FLOWER_ROOT;
#endif
#ifdef CW_BUBBLE
attribute float BUBBLE_PHASE;
#endif
uniform float scene_WeatherTime;
uniform float material_Powered;
varying vec3 v_pos;
varying vec3 v_local;
varying vec3 v_normal;
varying vec2 v_uv;
varying vec4 v_tint;
#ifdef CW_SHADOW_PASS
uniform mat4 camera_VPMat;
uniform vec3 scene_LightDirection;
uniform vec2 scene_ShadowBias;
#else
#include <ShadowVertexDeclaration>
#include <FogVertexDeclaration>
#ifdef CW_PBR_INSTANCES
uniform vec4 material_TilingOffset;
#include <PositionClipSpaceDeclaration>
#endif
#endif

float ripple(vec2 p, float t) {
  float across = dot(p, vec2(7.,5.)) + t*.83;
  float along = dot(p, vec2(-2.8,22.)) + sin(across)*1.1 - t*1.17;
  float d = length(p + vec2(.65,.09));
  return sin(across)*.004 + sin(along)*.006 + sin(d*58.-t*3.1)*(1.-smoothstep(.025,.32,d))*.005*material_Powered;
}
void main() {
  vec4 position = vec4(POSITION, 1.);
  vec3 normal = NORMAL;
  v_tint = vec4(1.);
  v_uv = TEXCOORD_0;
  #ifdef CW_VERTEX_COLOR
    v_tint = COLOR_0;
  #endif
  #ifdef CW_INSTANCES
    position.xyz = vec3(dot(INSTANCE_ROW_0, position), dot(INSTANCE_ROW_1, position), dot(INSTANCE_ROW_2, position));
    #ifdef CW_PBR_INSTANCES
    // Rows of the instance transform are columns of its transpose.
    normal = inverse(mat3(INSTANCE_ROW_0.xyz, INSTANCE_ROW_1.xyz, INSTANCE_ROW_2.xyz)) * normal;
    v_uv = v_uv * material_TilingOffset.xy + material_TilingOffset.zw;
    #else
    normal = vec3(dot(INSTANCE_ROW_0.xyz, normal), dot(INSTANCE_ROW_1.xyz, normal), dot(INSTANCE_ROW_2.xyz, normal));
    #endif
  #endif
  #ifdef CW_INSTANCE_COLOR
    v_tint.rgb *= sRGBToLinear(vec4(INSTANCE_COLOR, 1.)).rgb;
  #endif
  #ifdef CW_GRASS
    float bend = (sin(dot(position.xz, vec2(.52,.36)) + scene_WeatherTime*1.45)*.095 + .045)*v_uv.y*v_uv.y;
    position.xz += vec2(1., .38)*bend;
    normal = vec3(0.,1.,0.);
    v_tint.rgb *= mix(vec3(.49,.63,.51), vec3(1.), pow(v_uv.y,.8));
  #endif
  #ifdef CW_FLOWER
    float h = max(0., position.y - FLOWER_ROOT.y);
    float bend = (sin(dot(FLOWER_ROOT.xz, vec2(.52,.36)) + scene_WeatherTime*1.45)*.13+.045)*h*h;
    position.xz += vec2(1.,.38)*bend;
  #endif
  #ifdef CW_LEAF
    position.y += sin(dot(position.xz, vec2(6.,4.))+scene_WeatherTime*2.4)*.03*v_uv.y;
  #endif
  #ifdef CW_WATER
    position.y += ripple(position.xz, scene_WeatherTime);
  #endif
  #ifdef CW_POND
    float pw1 = sin(dot(position.xz, vec2(1.7, 1.1)) + scene_WeatherTime * 1.15);
    float pw2 = cos(dot(position.xz, vec2(-1.3, 2.1)) - scene_WeatherTime * .92);
    position.y += (pw1 + pw2) * .009;
  #endif
  #ifdef CW_BUBBLE
    float rise = fract(scene_WeatherTime*.22+BUBBLE_PHASE);
    position.xy += vec2(sin(rise*12.+BUBBLE_PHASE)*.017, (rise-BUBBLE_PHASE)*.63);
    v_tint.a = smoothstep(0.,.07,rise)*(1.-smoothstep(.94,1.,rise));
  #endif
  v_local = position.xyz;
  v_pos = (renderer_ModelMat * position).xyz;
  v_normal = mat3(renderer_NormalMat) * normal;
  #ifdef CW_SHADOW_PASS
    gl_Position = camera_VPMat * vec4(v_pos - scene_LightDirection*scene_ShadowBias.x, 1.);
  #else
    gl_Position = renderer_MVPMat * position;
    #include <ShadowVertex>
    #include <FogVertex>
    #ifdef CW_PBR_INSTANCES
      #include <PositionClipSpaceVertex>
    #endif
  #endif
}
