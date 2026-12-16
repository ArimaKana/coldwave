#include <common>
#include <camera_declare>
#include <transform_declare>
#ifndef CW_NO_FOG
#include <FogFragmentDeclaration>
#endif
#include <PositionClipSpaceDeclaration>
#include <uv_share>
#include <normal_share>
#if defined(CW_INSTANCES) && (defined(CW_INSTANCE_COLOR) || defined(CW_VERTEX_COLOR))
  #ifndef RENDERER_ENABLE_VERTEXCOLOR
    #define RENDERER_ENABLE_VERTEXCOLOR
  #endif
  #define v_color v_tint
#endif
#include <color_share>
#include <worldpos_share>
#include <light_frag_define>
#include <pbr_frag_define>
#ifdef SCENE_POINT_LIGHT_COUNT
  // Replace the stock range-only point-light loop with the fixtures' inverse-square falloff.
  const int fixtureCount = SCENE_POINT_LIGHT_COUNT;
  #define CW_FIXTURES
  #undef SCENE_POINT_LIGHT_COUNT
#endif
#include <pbr_helper>
uniform vec3 scene_RoomSky;
uniform vec3 scene_RoomGround;

#ifdef CW_FIXTURES
void addCabinRadiance(Geometry geometry, Material material, inout ReflectedLight reflected) {
  addTotalDirectRadiance(geometry, material, reflected);
  for (int i = 0; i < fixtureCount; i++) {
    if (!isRendererCulledByLight(renderer_Layer.xy, scene_PointLightCullingMask[i])) {
      vec3 direction;
      vec3 radiance = fixtureRadiance(scene_PointLightPosition[i] - geometry.position, scene_PointLightColor[i], scene_PointLightDistance[i], direction);
      addDirectRadiance(direction, radiance, geometry, material, reflected);
    }
  }
}
#define addTotalDirectRadiance addCabinRadiance
#endif

void main() {
  #include <pbr_frag>
  #ifdef CW_NO_FOG
    vec3 bounce = mix(scene_RoomGround, scene_RoomSky, .5 + .5 * geometry.normal.y);
    gl_FragColor.rgb += bounce * material.diffuseColor * material.diffuseAO;
  #else
    #include <FogFragment>
    #ifdef CW_RAID_COVER
      // Cool sky on horizontal panels, reflected amber from the wet pavement
      // on vertical panels. Keep black trim dark enough to outline the props.
      vec3 fill = mix(vec3(.28, .205, .149), vec3(.17, .28, .33), max(geometry.normal.y, 0.));
      gl_FragColor.rgb += fill * material.diffuseColor * material.diffuseAO;
    #endif
  #endif
  gl_FragColor.rgb = filmic(gl_FragColor.rgb);
  #ifdef CW_RAID_FOW
    #ifndef CW_NO_FOG
      gl_FragColor.rgb = applyRaidFog(gl_FragColor.rgb, geometry.position);
    #endif
  #endif
}
