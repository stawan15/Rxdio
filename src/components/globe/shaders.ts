export const vertex = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  void main() {
    vUv = uv;
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDirW = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

/**
 * World-band receiver globe: engraved hatched cartography, subtle ocean depth & solar specular,
 * real-time day/night terminator with warm twilight scatter, fresnel atmosphere, hover/selection
 * masks, and an active broadcast beacon with concentric ionosphere ripples.
 */
export const mapFragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  uniform sampler2D uToneMap;
  uniform sampler2D uBorderMap;
  uniform sampler2D uHighlight;

  uniform vec3 uOcean;
  uniform vec3 uOceanDeep;
  uniform vec3 uTone0;
  uniform vec3 uTone1;
  uniform vec3 uTone2;
  uniform vec3 uTone3;
  uniform vec3 uHatchColor;
  uniform float uHatchAlpha;
  uniform float uHatchScale;
  uniform vec3 uBorderColor;
  uniform vec3 uCoastGlow;
  uniform vec3 uGraticuleColor;
  uniform float uGraticuleAlpha;
  uniform vec3 uSelected;
  uniform vec3 uOutline;
  uniform vec3 uHover;
  uniform vec3 uRim;
  uniform vec3 uAtmoColor;
  uniform float uAtmoStrength;
  uniform float uNight;
  uniform vec3 uTwilight;
  uniform float uTwilightStrength;
  uniform vec3 uOceanSpec;
  uniform float uOceanSpecStrength;
  uniform vec3 uSun;

  uniform vec3 uBeaconDir;
  uniform vec3 uBeaconColor;
  uniform vec3 uBeaconSelected;
  uniform float uBeaconOn;
  uniform float uBeaconPlaying;
  uniform float uTime;

  float hatchLine(float coord, float widthPx) {
    float aa = max(fwidth(coord), 1e-5);
    float f = abs(fract(coord) - 0.5);
    float w = aa * widthPx;
    float line = 1.0 - smoothstep(w, w + aa, f);
    float periodPx = 1.0 / aa;
    return line * smoothstep(2.2, 5.5, periodPx);
  }

  float hatchDots(vec2 q) {
    vec2 cell = fract(q + 0.5) - 0.5;
    float dist = length(cell);
    vec2 aa2 = fwidth(q);
    float aa = max(length(fwidth(cell)), 1e-5);
    float dots = 1.0 - smoothstep(0.18 - aa, 0.18 + aa, dist);
    float periodPx = 1.0 / max(max(aa2.x, aa2.y), 1e-5);
    return dots * smoothstep(4.0, 8.5, periodPx);
  }

  void main() {
    vec2 p = vec2(vUv.x * 2.0, vUv.y);
    vec3 n = normalize(vNormalW);
    vec3 vDir = normalize(vViewDirW);
    vec3 sunDir = normalize(uSun);
    float ndv = max(dot(n, vDir), 0.0);

    // tone texture: ocean = 0, land tones = 0.2 / 0.4 / 0.6 / 0.8
    float t = texture2D(uToneMap, vUv).r;
    float w0 = clamp(1.0 - abs(t - 0.2) * 5.0, 0.0, 1.0);
    float w1 = clamp(1.0 - abs(t - 0.4) * 5.0, 0.0, 1.0);
    float w2 = clamp(1.0 - abs(t - 0.6) * 5.0, 0.0, 1.0);
    float w3 = clamp(1.0 - abs(t - 0.8) * 5.0, 0.0, 1.0);
    float land = clamp(w0 + w1 + w2 + w3, 0.0, 1.0);

    vec3 landBase = uTone0 * w0 + uTone1 * w1 + uTone2 * w2 + uTone3 * w3;

    // subtle depth gradient across the ocean (slightly deeper away from center/poles)
    float oceanShade = smoothstep(0.0, 0.9, ndv) * (0.65 + 0.35 * sin(vUv.y * 3.14159));
    vec3 oceanCol = mix(uOceanDeep, uOcean, oceanShade);

    // four crisp engraved textures, one per tone
    float f = uHatchScale;
    float p0 = hatchLine(p.y * 92.0 * f, 0.85);
    float p1 = hatchLine((p.x + p.y) * 64.0 * f, 0.9);
    float p2 = hatchLine(p.x * 92.0 * f, 0.85);
    float p3 = hatchDots(p * 62.0 * f);
    float hatch = p0 * w0 + p1 * w1 + p2 * w2 + p3 * w3;

    vec3 col = mix(oceanCol, landBase, land);
    col = mix(col, uHatchColor, hatch * uHatchAlpha * land);

    // subtle shoreline edge highlight where land meets ocean
    float coastEdge = smoothstep(0.05, 0.5, land) * (1.0 - smoothstep(0.5, 0.95, land));
    col = mix(col, uCoastGlow, coastEdge * 0.45);

    // country borders
    float border = texture2D(uBorderMap, vUv).a;
    col = mix(col, uBorderColor, border * 0.9);

    // fine 15-degree graticule with subtle equator emphasis
    float gu = abs(fract(vUv.x * 24.0 + 0.5) - 0.5) / max(fwidth(vUv.x * 24.0), 1e-5);
    float gv = abs(fract(vUv.y * 12.0 + 0.5) - 0.5) / max(fwidth(vUv.y * 12.0), 1e-5);
    float grid = 1.0 - smoothstep(0.3, 1.15, min(gu, gv));
    float eqDist = abs(vUv.y - 0.5) / max(fwidth(vUv.y), 1e-5);
    float equator = 1.0 - smoothstep(0.4, 1.4, eqDist);
    col = mix(col, uGraticuleColor, max(grid * uGraticuleAlpha, equator * uGraticuleAlpha * 1.9));

    // real-time day/night terminator + delicate sunset twilight ribbon
    float sunDot = dot(n, sunDir);
    float day = smoothstep(-0.18, 0.26, sunDot);
    col *= (uNight + (1.0 - uNight) * day);

    float twilight = exp(-pow((sunDot + 0.01) / 0.095, 2.0));
    col += uTwilight * twilight * uTwilightStrength * (0.4 + 0.6 * (1.0 - land));

    // gentle sunlit specular reflection on water only
    vec3 halfVec = normalize(sunDir + vDir);
    float spec = pow(max(dot(n, halfVec), 0.0), 36.0) * (1.0 - land) * day;
    col += uOceanSpec * spec * uOceanSpecStrength;

    // physical fresnel atmosphere climbing the sphere's limb (warmer on sunlit side)
    float fres = pow(1.0 - ndv, 2.9);
    vec3 atmoTint = mix(uAtmoColor, mix(uAtmoColor, uTwilight, 0.45), twilight * 0.7);
    col = mix(col, atmoTint, fres * uAtmoStrength * (0.85 + 0.4 * day));

    // masks: R = selected fill, G = hover fill + stroke, B = selected outline
    vec3 hi = texture2D(uHighlight, vUv).rgb;
    float hoverFill = smoothstep(0.08, 0.45, hi.g);
    float hoverStroke = smoothstep(0.7, 0.95, hi.g);
    col = mix(col, uHover, hoverFill * 0.24);
    col = mix(col, uHover, hoverStroke * 0.88);

    // selected country glows warmly with engraved tone-on-tone hatch texture
    vec3 selectedColor = uSelected * (1.0 - 0.2 * hatch) + uSelected * fres * 0.25;
    col = mix(col, selectedColor, hi.r);
    col = mix(col, uOutline, hi.b);

    // active playing station beacon + concentric ionosphere ripples
    if (uBeaconOn > 0.5) {
      float cd = acos(clamp(dot(n, normalize(uBeaconDir)), -1.0, 1.0));
      float px = max(fwidth(cd), 1e-5);
      float core = 1.0 - smoothstep(0.015, 0.015 + px * 1.5, cd);
      float coreRing = 1.0 - smoothstep(px * 0.7, px * 1.8, abs(cd - 0.032));
      float halo = exp(-cd * 44.0) * 0.34;
      float ring = 0.0;
      if (uBeaconPlaying > 0.5) {
        float spacing = 0.28;
        float phase = fract(cd / spacing - uTime * 0.3);
        float dist = abs(phase - 0.5) * spacing;
        float fade = (1.0 - smoothstep(0.16, 1.05, cd)) * smoothstep(0.03, 0.11, cd);
        ring = (1.0 - smoothstep(px * 0.65, px * 1.65, dist)) * fade * 0.62;
      } else {
        ring = (1.0 - smoothstep(px * 0.75, px * 1.7, abs(cd - 0.068))) * 0.6;
      }
      float signal = clamp(core + coreRing + ring, 0.0, 1.0);
      vec3 beaconColor = mix(uBeaconColor, uBeaconSelected, smoothstep(0.3, 0.8, hi.r));
      col = mix(col, beaconColor, clamp(halo + signal, 0.0, 1.0));
    }

    float edge = smoothstep(0.88, 1.0, 1.0 - ndv);
    col = mix(col, uRim, edge * 0.5);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

/** Smooth outer atmospheric corona rendered on a back-side sphere around Earth. */
export const haloVertex = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  void main() {
    vNormalW = normalize(mat3(modelMatrix) * normal);
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vViewDirW = normalize(cameraPosition - worldPos.xyz);
    gl_Position = projectionMatrix * viewMatrix * worldPos;
  }
`

export const haloFragment = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDirW;
  uniform vec3 uColor;
  uniform vec3 uSunColor;
  uniform vec3 uSun;
  uniform float uStrength;

  void main() {
    vec3 n = normalize(vNormalW);
    float ndv = abs(dot(n, normalize(vViewDirW)));
    float glow = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.6);
    float sunBias = smoothstep(-0.2, 0.6, dot(n, normalize(uSun)));
    vec3 col = mix(uColor, mix(uColor, uSunColor, 0.35), sunBias);
    gl_FragColor = vec4(col, glow * uStrength);
    #include <colorspace_fragment>
  }
`

/** Soft circular bokeh stars with subtle color temperature and slow twinkle (no square pixels). */
export const starVertex = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aWarm;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uAnimate;
  varying float vAlpha;
  varying float vWarm;

  void main() {
    vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
    float twinkle = uAnimate > 0.5 ? (0.62 + 0.38 * sin(uTime * 1.15 + aPhase)) : 0.82;
    vAlpha = twinkle;
    vWarm = aWarm;
    gl_PointSize = clamp(aSize * uPixelRatio * (22.0 / max(-mvPos.z, 1.0)), 1.8, 11.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

export const starFragment = /* glsl */ `
  uniform vec3 uColorCool;
  uniform vec3 uColorWarm;
  uniform float uOpacity;
  varying float vAlpha;
  varying float vWarm;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float soft = exp(-d * d * 12.0);
    vec3 col = mix(uColorCool, uColorWarm, vWarm);
    gl_FragColor = vec4(col, soft * vAlpha * uOpacity);
    #include <colorspace_fragment>
  }
`

/** Live broadcast constellation nodes plotted at every country centroid on the sphere. */
export const nodeVertex = /* glsl */ `
  attribute float aWeight;
  attribute float aPhase;
  uniform float uPixelRatio;
  uniform float uTime;
  uniform float uAnimate;
  uniform vec3 uSun;
  varying float vNight;
  varying float vPulse;
  varying float vFacing;

  void main() {
    vec3 normalW = normalize(mat3(modelMatrix) * normalize(position));
    vec4 worldPos = modelMatrix * vec4(position, 1.0);
    vec3 viewDir = normalize(cameraPosition - worldPos.xyz);
    vFacing = smoothstep(-0.04, 0.25, dot(normalW, viewDir));
    vNight = 1.0 - smoothstep(-0.22, 0.22, dot(normalW, normalize(uSun)));
    float shimmer = uAnimate > 0.5 ? (0.8 + 0.2 * sin(uTime * 1.9 + aPhase)) : 0.92;
    vPulse = shimmer;
    vec4 mvPos = viewMatrix * worldPos;
    float base = mix(5.0, 13.5, aWeight) * (1.0 + 0.3 * vNight);
    gl_PointSize = clamp(base * uPixelRatio * (6.2 / max(-mvPos.z, 1.0)), 3.0, 19.0);
    gl_Position = projectionMatrix * mvPos;
  }
`

export const nodeFragment = /* glsl */ `
  uniform vec3 uDayColor;
  uniform vec3 uNightColor;
  uniform float uOpacity;
  varying float vNight;
  varying float vPulse;
  varying float vFacing;

  void main() {
    float d = length(gl_PointCoord - 0.5);
    if (d > 0.5) discard;
    float core = 1.0 - smoothstep(0.08, 0.24, d);
    float glow = exp(-d * d * 10.0) * 0.82;
    vec3 col = mix(uDayColor, uNightColor, vNight);
    float alpha = clamp(core + glow, 0.0, 1.0) * vPulse * vFacing * uOpacity * mix(0.68, 1.0, vNight);
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`
