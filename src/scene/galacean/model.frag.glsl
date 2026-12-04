#include <common>
#include <camera_declare>
uniform vec4 material_BaseColor;
uniform float material_Powered;
uniform float scene_WeatherTime;
uniform vec2 material_Repeat;
#ifdef MATERIAL_HAS_BASETEXTURE
uniform sampler2D material_BaseTexture;
#endif
#ifdef SCENE_DIRECT_LIGHT_COUNT
uniform vec3 scene_DirectLightColor[SCENE_DIRECT_LIGHT_COUNT];
uniform vec3 scene_DirectLightDirection[SCENE_DIRECT_LIGHT_COUNT];
#endif
#if defined(CW_LIT) && defined(CW_NO_FOG) && defined(SCENE_POINT_LIGHT_COUNT)
uniform vec3 scene_PointLightColor[SCENE_POINT_LIGHT_COUNT];
uniform vec3 scene_PointLightPosition[SCENE_POINT_LIGHT_COUNT];
uniform float scene_PointLightDistance[SCENE_POINT_LIGHT_COUNT];
#endif
uniform vec3 scene_SkyFill;
uniform vec3 scene_GroundFill;
varying vec3 v_pos;
varying vec3 v_local;
varying vec3 v_normal;
varying vec2 v_uv;
varying vec4 v_tint;
#include <ShadowFragmentDeclaration>
#include <FogFragmentDeclaration>

void main() {
  vec4 c = material_BaseColor * v_tint;
  #ifdef MATERIAL_HAS_BASETEXTURE
    c *= texture2DSRGB(material_BaseTexture, v_uv * material_Repeat);
  #endif
  #ifdef CW_LIT
    vec3 normal = normalize(v_normal);
    vec3 illumination = mix(scene_GroundFill, scene_SkyFill, .5 + .5 * normal.y);
    #ifdef SCENE_DIRECT_LIGHT_COUNT
      float light = max(dot(normal, -scene_DirectLightDirection[0]), 0.);
      #ifdef CW_TOON
        light = light < .2 ? .16 : light < .63 ? .52 : 1.;
      #endif
      #ifdef SCENE_IS_CALCULATE_SHADOWS
        light *= sampleShadowMap();
      #endif
      illumination += scene_DirectLightColor[0]*light;
    #endif
    #if defined(CW_NO_FOG) && defined(SCENE_POINT_LIGHT_COUNT)
      for (int i = 0; i < SCENE_POINT_LIGHT_COUNT; i++) {
        vec3 direction;
        vec3 radiance = fixtureRadiance(scene_PointLightPosition[i] - v_pos, scene_PointLightColor[i], scene_PointLightDistance[i], direction);
        illumination += radiance * max(dot(normal, direction), 0.);
      }
    #endif
    c.rgb *= illumination;
  #endif
  #if defined(CW_GLASS) || defined(CW_WATER) || defined(CW_SAND)
    float across = dot(v_local.xz,vec2(7.,5.))+scene_WeatherTime*.83;
    float along = dot(v_local.xz,vec2(-2.8,22.))+sin(across)*1.1-scene_WeatherTime*1.17;
    float d = length(v_local.xz+vec2(.65,.09));
    float rings = sin(d*58.-scene_WeatherTime*3.1);
    float spread = (1.-smoothstep(.025,.32,d))*material_Powered;
    float wave = sin(across)*.004+sin(along)*.006+rings*spread*.005;
    #ifdef CW_GLASS
      float depth = smoothstep(0.,.77,wave+1.69-v_local.y);
      float rim = 1.-smoothstep(.001,.011,abs(wave+1.69-v_local.y));
      float fresnel = pow(1.-abs(dot(normalize(v_normal),normalize(camera_Position-v_pos))),3.);
      c = vec4(mix(mix(vec3(.50,.84,.78),vec3(.04,.29,.32),depth),vec3(.80,1.,.92),rim),.05+.19*depth+.3*rim+.16*fresnel);
    #endif
    #ifdef CW_WATER
      float glint = max(smoothstep(.86,1.,cos(along))*smoothstep(-.25,.95,cos(across)),smoothstep(.78,1.,rings)*spread);
      c = vec4(mix(vec3(.04,.26,.31),vec3(.55,.85,.77),glint),.13+.13*glint);
    #endif
    #ifdef CW_SAND
      float u = dot(v_local.xz,vec2(20.,8.))+scene_WeatherTime*.47;
      float v = dot(v_local.xz,vec2(-5.,23.))-scene_WeatherTime*.32;
      float caustic = 1.-smoothstep(.015,.19,abs(sin(u+sin(v*.62)*1.3)+cos(v+sin(u*.47))*.78+sin(across)*.5));
      c.rgb *= mix(vec3(.24,.31,.25),vec3(.58,.68,.45),caustic*(.1+.26*material_Powered));
    #endif
  #endif
  #ifdef CW_BUBBLE
    c.rgb = vec3(.59,.93,.85);
    c.a *= .15 + .60*(1.-abs(dot(normalize(v_normal),normalize(camera_Position-v_pos))));
  #endif
  #ifdef CW_PONDBED
    float cb1 = sin(dot(v_pos.xz, vec2(2.6, 1.9)) + scene_WeatherTime * .9);
    float cb2 = cos(dot(v_pos.xz, vec2(-2.1, 3.1)) - scene_WeatherTime * .75 + cb1 * .5);
    float shimmer = clamp(.5 + .25 * cb1 + .25 * cb2, 0., 1.);
    c.rgb *= mix(vec3(.95, .99, 1.), vec3(1.04, 1.07, 1.05), shimmer);
  #endif
  #ifdef CW_POND
    vec2 puv = v_uv * 2. - 1.;
    float edge = clamp(length(puv), 0., 1.);
    float depth = clamp(1. - edge * edge, 0., 1.);
    vec2 wp = v_pos.xz;
    float t = scene_WeatherTime;
    float p1 = dot(wp, vec2(1.9, 1.2)) + t * .95;
    float p2 = dot(wp, vec2(-1.5, 2.4)) - t * .78;
    float gx = cos(p1) * .12 - cos(p2) * .1;
    float gz = cos(p1) * .08 + cos(p2) * .14;
    vec3 wn = normalize(vec3(-gx * .18, 1., -gz * .18));
    vec3 wv = normalize(camera_Position - v_pos);
    float ndv = clamp(dot(wn, wv), 0., 1.);
    float fresnel = .05 + .55 * pow(1. - ndv, 3.4);
    // Pure crystal-clear depth tint with soft aqua sky sheen and no white ripple highlights.
    vec3 shallowCol = vec3(.16, .52, .58);
    vec3 deepCol = vec3(.04, .28, .41);
    vec3 skyTint = vec3(.36, .69, .78);
    vec3 waterCol = mix(shallowCol, deepCol, smoothstep(.05, .8, depth));
    waterCol = mix(waterCol, skyTint, fresnel * .38);
    float alpha = mix(.18, .48, smoothstep(0., .85, depth)) + fresnel * .12;
    c = vec4(filmic(waterCol), clamp(alpha, .16, .62));
  #endif
  #ifdef CW_FISH
    c.rgb += v_tint.rgb * (.025+.35*material_Powered);
  #endif
  gl_FragColor = c;
  #ifndef CW_NO_FOG
    #include <FogFragment>
  #endif
  #ifdef CW_LIT
    gl_FragColor.rgb = filmic(gl_FragColor.rgb);
  #endif
  #ifdef CW_RAID_FOW
    #ifndef CW_NO_FOG
      gl_FragColor.rgb = applyRaidFog(gl_FragColor.rgb, v_pos);
    #endif
  #endif
}
