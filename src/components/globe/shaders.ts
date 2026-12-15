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
 * The engraved receiver globe: monochrome hatched land, hairline borders and graticule, hover/selection
 * masks, a dark-green signal beacon with ripples, and a real-time day/night terminator.
 */
export const mapFragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  uniform sampler2D uToneMap;
  uniform sampler2D uBorderMap;
  uniform sampler2D uHighlight;

  uniform vec3 uOcean;
  uniform vec3 uTone0;
  uniform vec3 uTone1;
  uniform vec3 uTone2;
  uniform vec3 uTone3;
  uniform vec3 uHatchColor;
  uniform float uHatchAlpha;
  uniform float uHatchScale;
  uniform vec3 uBorderColor;
  uniform vec3 uGraticuleColor;
  uniform float uGraticuleAlpha;
  uniform vec3 uSelected;
  uniform vec3 uOutline;
  uniform vec3 uHover;
  uniform vec3 uRim;
  uniform vec3 uAtmoColor;
  uniform float uAtmoStrength;
  uniform float uNight;
  uniform vec3 uSun;

  uniform vec3 uBeaconDir;
  uniform vec3 uBeaconColor;
  uniform vec3 uBeaconSelected;
  uniform float uBeaconOn;
  uniform float uBeaconPlaying;
  uniform float uTime;

  // 1px-ish anti-aliased engraved rule, faded out when the lines get sub-pixel dense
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
    float dots = 1.0 - smoothstep(0.19 - aa, 0.19 + aa, dist);
    float periodPx = 1.0 / max(max(aa2.x, aa2.y), 1e-5);
    return dots * smoothstep(4.0, 8.5, periodPx);
  }

  void main() {
    vec2 p = vec2(vUv.x * 2.0, vUv.y);

    // tone texture: ocean = 0, land tones = 0.2 / 0.4 / 0.6 / 0.8. Soft weights keep tone borders smooth.
    float t = texture2D(uToneMap, vUv).r;
    float w0 = clamp(1.0 - abs(t - 0.2) * 5.0, 0.0, 1.0);
    float w1 = clamp(1.0 - abs(t - 0.4) * 5.0, 0.0, 1.0);
    float w2 = clamp(1.0 - abs(t - 0.6) * 5.0, 0.0, 1.0);
    float w3 = clamp(1.0 - abs(t - 0.8) * 5.0, 0.0, 1.0);
    float land = clamp(w0 + w1 + w2 + w3, 0.0, 1.0);

    vec3 landBase = uTone0 * w0 + uTone1 * w1 + uTone2 * w2 + uTone3 * w3;

    // four engraved patterns, one per country tone (neighbours never share a tone)
    float f = uHatchScale;
    float p0 = hatchLine(p.y * 86.0 * f, 0.95);              // horizontal rules
    float p1 = hatchLine((p.x + p.y) * 60.0 * f, 1.0);       // diagonal rules
    float p2 = hatchLine(p.x * 86.0 * f, 0.95);              // meridional rules
    float p3 = hatchDots(p * 58.0 * f);                      // stipple
    float hatch = p0 * w0 + p1 * w1 + p2 * w2 + p3 * w3;

    vec3 col = mix(uOcean, landBase, land);
    col = mix(col, uHatchColor, hatch * uHatchAlpha);

    // country outlines painted into a separate coverage mask
    float border = texture2D(uBorderMap, vUv).a;
    col = mix(col, uBorderColor, border);

    // fine graticule: 15-degree meridians and parallels, one hairline each
    float gu = abs(fract(vUv.x * 24.0 + 0.5) - 0.5) / max(fwidth(vUv.x * 24.0), 1e-5);
    float gv = abs(fract(vUv.y * 12.0 + 0.5) - 0.5) / max(fwidth(vUv.y * 12.0), 1e-5);
    float grid = 1.0 - smoothstep(0.3, 1.15, min(gu, gv));
    col = mix(col, uGraticuleColor, grid * uGraticuleAlpha);

    // the day/night terminator only shades the printed map; signal marks stay bright
    vec3 n = normalize(vNormalW);
    vec3 vDir = normalize(vViewDirW);
    float day = smoothstep(-0.15, 0.25, dot(n, normalize(uSun)));
    col *= (uNight + (1.0 - uNight) * day);

    // atmosphere climbs the limb of the sphere for depth
    float fres = pow(1.0 - max(dot(n, vDir), 0.0), 3.2);
    col = mix(col, uAtmoColor, fres * uAtmoStrength * 1.3);

    // masks: R = selected fill, G = hover fill + stroke, B = selected outline
    vec3 hi = texture2D(uHighlight, vUv).rgb;
    float hoverFill = smoothstep(0.08, 0.45, hi.g);
    float hoverStroke = smoothstep(0.7, 0.95, hi.g);
    col = mix(col, uHover, hoverFill * 0.24);
    col = mix(col, uHover, hoverStroke * 0.85);
    // the selected country keeps its engraved hatch as a tone-on-tone texture
    vec3 selectedColor = uSelected * (1.0 - 0.28 * hatch);
    col = mix(col, selectedColor, hi.r);
    col = mix(col, uOutline, hi.b);

    // the playing station: a small glowing beacon with fine ripples across the sphere
    if (uBeaconOn > 0.5) {
      float cd = acos(clamp(dot(n, normalize(uBeaconDir)), -1.0, 1.0));
      float px = max(fwidth(cd), 1e-5);
      float core = 1.0 - smoothstep(0.016, 0.016 + px * 1.5, cd);
      float coreRing = 1.0 - smoothstep(px * 0.7, px * 1.8, abs(cd - 0.032));
      float halo = exp(-cd * 58.0) * 0.22;
      float ring = 0.0;
      if (uBeaconPlaying > 0.5) {
        float spacing = 0.34;
        float phase = fract(cd / spacing - uTime * 0.28);
        float dist = abs(phase - 0.5) * spacing;
        float fade = (1.0 - smoothstep(0.2, 1.25, cd)) * smoothstep(0.025, 0.12, cd);
        ring = (1.0 - smoothstep(px * 0.8, px * 1.85, dist)) * fade * 0.8;
      } else {
        ring = (1.0 - smoothstep(px * 0.8, px * 1.85, abs(cd - 0.07))) * 0.75;
      }
      float signal = clamp(core + coreRing + ring, 0.0, 1.0);
      // the beacon ink flips on the selected country so it stays readable on any fill colour
      vec3 beaconColor = mix(uBeaconColor, uBeaconSelected, smoothstep(0.3, 0.8, hi.r));
      col = mix(col, beaconColor, clamp(halo + signal, 0.0, 1.0));
    }

    float edge = smoothstep(0.9, 1.0, 1.0 - max(dot(n, vDir), 0.0));
    col = mix(col, uRim, edge * 0.55);
    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

/** Halo rendered on a slightly larger back-side sphere: bright at the limb, occluded by the globe itself. */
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
  uniform float uStrength;

  void main() {
    float ndv = abs(dot(normalize(vNormalW), normalize(vViewDirW)));
    float glow = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.0);
    gl_FragColor = vec4(uColor, glow * uStrength);
    #include <colorspace_fragment>
  }
`
