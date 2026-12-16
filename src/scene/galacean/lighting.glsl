uniform float scene_Exposure;

// Source intensity is stored per steradian. Fade smoothly to zero at its authored range.
vec3 fixtureRadiance(vec3 delta, vec3 color, float range, out vec3 direction) {
  float distanceSq = max(dot(delta, delta), .01);
  direction = delta * inversesqrt(distanceSq);
  float ratioSq = distanceSq / (range * range);
  float cutoff = max(1. - ratioSq * ratioSq, 0.);
  return color * (cutoff * cutoff / distanceSq);
}

// Stephen Hill's ACES fit in linear sRGB. Apply before the 8-bit target clips highlights.
vec3 filmic(vec3 color) {
  const mat3 toACES = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
  const mat3 toRGB = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
  vec3 v = toACES * (max(color, vec3(0.)) * (scene_Exposure / .6));
  vec3 fitted = (v * (v + .0245786) - .000090537) / (v * (.983729 * v + .432951) + .238081);
  return clamp(toRGB * fitted, 0., 1.);
}

#ifdef CW_RAID_FOW
uniform sampler2D scene_RaidFogTexture;
uniform float scene_RaidFogSize;
uniform float scene_RaidFogTime;
#ifdef CW_RAID_COVER
uniform vec2 scene_RaidPlayer;
#endif

vec3 applyRaidFog(vec3 color, vec3 worldPos) {
  #ifdef CW_RAID_COVER
    // Orthographic raid camera looks down the (1, sqrt(2), 1) diagonal.
    // Clip only foreground scenery. Dither the rim in screen pixels so the
    // opaque depth buffer, enemy visibility and shadow pass stay independent.
    vec2 offset = worldPos.xz - scene_RaidPlayer;
    float front = (offset.x + offset.y) * .707107;
    if (front > 0. && worldPos.y > .08) {
      vec2 planar = vec2(offset.x - offset.y, worldPos.y - .72 - front) * .707107;
      // Small furnishings need only a silhouette cutout. Keep the wider
      // opening for roofs that can hide both the player and the warning ring.
      float radius = mix(.43, 1., smoothstep(1.7, 2.65, worldPos.y));
      float cut = 1. - smoothstep(2.4, 6.8, dot(planar, planar) / (radius * radius));
      cut *= smoothstep(0., .46, front) * smoothstep(.08, .36, worldPos.y);
      float stipple = fract(52.982 * fract(dot(gl_FragCoord.xy, vec2(.06711, .00584))));
      if (cut > stipple) discard;
    }
  #endif
  vec2 uv = clamp(worldPos.xz / scene_RaidFogSize, vec2(0.), vec2(1.));
  vec4 fog = texture2D(scene_RaidFogTexture, uv);
  float vis = fog.r;
  float explored = fog.g;
  float t = scene_RaidFogTime;
  float swirl = sin(worldPos.x * .44 + t * .9 + sin(worldPos.z * .35 - t * .55) * 1.35) * .5
              + cos(worldPos.z * .49 - t * .7 + cos(worldPos.x * .32 + t * .42) * 1.15) * .5;
  float visEdge = (1. - abs(vis * 2. - 1.)) * .085;
  float expEdge = (1. - abs(explored * 2. - 1.)) * .065;
  float v = clamp(vis + swirl * visEdge, 0., 1.);
  float e = clamp(explored + swirl * expEdge, 0., 1.);

  // Explored-but-out-of-sight memory shroud: cool desaturated arctic slate.
  float luma = dot(color, vec3(.2126, .7152, .0722));
  vec3 memoryColor = mix(vec3(luma), color, .48) * vec3(.28, .38, .49) + vec3(.012, .024, .038);

  // Unexplored blizzard shroud blending into the deep arctic backdrop (#122230 linear).
  float mistPattern = .5 + .5 * swirl;
  vec3 shroudColor = vec3(.007, .017, .030) + vec3(.007, .014, .023) * mistPattern;
  // Keep only architectural silhouettes and distant lamps in the snow.
  // Actors, supplies and opponents still use the simulation's visibility mask.
  vec3 hiddenColor = shroudColor * .29;
  #ifdef CW_RAID_COVER
    // A car or a full shelf casts its own sight shadow. Carry the visibility
    // of its near face over the top, only on the static geometry itself.
    vec2 nearFace = worldPos.xz - offset * min(1., 1.45 / max(.01, length(offset)));
    v = max(v, texture2D(scene_RaidFogTexture, nearFace / scene_RaidFogSize).r * .94);
    hiddenColor += mix(vec3(luma), color, .7) * vec3(.15, .20, .24);
    v = max(v, smoothstep(.4, 1.8, worldPos.y) * .24);
  #endif

  // Fade outer arena skirt smoothly into the dark arctic horizon.
  vec2 outside = max(vec2(0.), max(-worldPos.xz, worldPos.xz - vec2(scene_RaidFogSize)));
  float outsideFade = smoothstep(2.4, 6., length(outside));

  vec3 fogged = mix(hiddenColor, memoryColor, smoothstep(0., 1., e));
  vec3 result = mix(fogged, color, smoothstep(0., 1., v));
  return mix(result, vec3(.002, .005, .009), outsideFade);
}
#endif
