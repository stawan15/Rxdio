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

const NOISE_GLSL = /* glsl */ `
  float hash31(vec3 p) {
    p = fract(p * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float noise3(vec3 p) {
    vec3 i = floor(p);
    vec3 f = fract(p);
    vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(
        mix(hash31(i + vec3(0.0, 0.0, 0.0)), hash31(i + vec3(1.0, 0.0, 0.0)), u.x),
        mix(hash31(i + vec3(0.0, 1.0, 0.0)), hash31(i + vec3(1.0, 1.0, 0.0)), u.x),
        u.y
      ),
      mix(
        mix(hash31(i + vec3(0.0, 0.0, 1.0)), hash31(i + vec3(1.0, 0.0, 1.0)), u.x),
        mix(hash31(i + vec3(0.0, 1.0, 1.0)), hash31(i + vec3(1.0, 1.0, 1.0)), u.x),
        u.y
      ),
      u.z
    );
  }

  float fbm3(vec3 p) {
    float v = 0.0;
    float a = 0.5;
    for (int i = 0; i < 4; i++) {
      v += a * noise3(p);
      p = p * 2.04 + vec3(17.1, 31.7, 11.3);
      a *= 0.5;
    }
    return v;
  }
`

/**
 * Living Orbital World shader: real Natural Earth geography, bathymetric coastal shelves,
 * procedural 3D bump-shaded terrain biomes, NASA Black Marble night-side city lights,
 * real-time solar terminator with golden twilight scatter, Rayleigh atmosphere rim,
 * and holographic selection/beacon pulses.
 */
export const worldFragment = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  uniform sampler2D uAtlasMap;
  uniform sampler2D uFieldMap;
  uniform sampler2D uHighlight;

  uniform vec3 uOceanDeep;
  uniform vec3 uOceanMid;
  uniform vec3 uOceanShallow;
  uniform vec3 uLandLow;
  uniform vec3 uLandHigh;
  uniform vec3 uLandDesert;
  uniform vec3 uLandSnow;
  uniform vec3 uBorderColor;
  uniform float uBorderAlpha;
  uniform vec3 uCoastGlow;
  uniform float uCoastGlowAlpha;
  uniform vec3 uGraticuleColor;
  uniform float uGraticuleAlpha;

  uniform vec3 uCityCore;
  uniform vec3 uCityGlow;
  uniform float uCityStrength;

  uniform vec3 uSelected;
  uniform vec3 uOutline;
  uniform vec3 uHover;
  uniform vec3 uAtmoDay;
  uniform vec3 uAtmoNight;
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

  ${NOISE_GLSL}

  float terrainHeight(vec3 p, float inland) {
    float base = fbm3(p * 6.5);
    float ridge = 1.0 - abs(noise3(p * 14.0) * 2.0 - 1.0);
    return clamp(base * 0.65 + ridge * ridge * 0.55 * (0.35 + 0.65 * inland), 0.0, 1.0);
  }

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 vDir = normalize(vViewDirW);
    vec3 sunDir = normalize(uSun);
    float ndv = max(dot(n, vDir), 0.0);

    // Atlas mask: R = crisp land, G = subtle country tone, B = crisp border
    vec3 atlas = texture2D(uAtlasMap, vUv).rgb;
    float land = smoothstep(0.15, 0.85, atlas.r);
    float countryTone = atlas.g;
    float border = atlas.b;

    // Soft distance & density field: R = coastal ocean shelf, G = inland proximity, B = broadcast metro density
    vec3 field = texture2D(uFieldMap, vUv).rgb;
    float shallow = pow(clamp(field.r, 0.0, 1.0), 1.35) * (1.0 - land);
    float coastProx = clamp(field.g, 0.0, 1.0);
    float inland = 1.0 - coastProx;
    float metroDensity = clamp(field.b, 0.0, 1.0);

    // Bathymetric ocean with subtle abyssal texture & glowing shallow coastal shelves
    float oceanNoise = noise3(n * 8.5 + vec3(0.0, uTime * 0.015, 0.0));
    float oceanDepth = smoothstep(0.05, 0.95, ndv) * (0.55 + 0.45 * oceanNoise);
    vec3 oceanCol = mix(uOceanDeep, uOceanMid, oceanDepth);
    oceanCol = mix(oceanCol, uOceanShallow, shallow * 0.92);

    // Procedural 3D terrain elevation + bump normal perturbation on continents
    float elev = terrainHeight(n, inland);
    vec3 t1 = normalize(cross(n, abs(n.y) < 0.9 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0)));
    vec3 t2 = cross(n, t1);
    float eps = 0.008;
    float ex = terrainHeight(normalize(n + t1 * eps), inland) - elev;
    float ey = terrainHeight(normalize(n + t2 * eps), inland) - elev;
    vec3 landNormal = normalize(n - (t1 * ex + t2 * ey) * 2.4 * land);

    // Natural biome blending: polar snow, subtropical arid belts, emerald valleys & mountain ridges
    float latAbs = abs(n.y);
    float climateNoise = noise3(n * 4.2 + vec3(4.1, 1.7, 9.2));
    float aridBelt = smoothstep(0.14, 0.34, latAbs) * (1.0 - smoothstep(0.42, 0.62, latAbs));
    float desert = clamp(aridBelt * smoothstep(0.36, 0.72, climateNoise + inland * 0.32), 0.0, 1.0);
    float snow = smoothstep(0.74, 0.90, latAbs + climateNoise * 0.14 + elev * 0.12);

    vec3 landCol = mix(uLandLow, uLandHigh, smoothstep(0.28, 0.85, elev));
    landCol = mix(landCol, uLandDesert, desert * 0.72);
    landCol = mix(landCol, uLandSnow, snow * 0.85);
    // very subtle political tone shift so neighboring countries stay legible without stripes
    landCol *= (0.94 + 0.12 * countryTone);

    vec3 col = mix(oceanCol, landCol, land);

    // Delicate 15-degree orbital graticule on oceans
    float gu = abs(fract(vUv.x * 24.0 + 0.5) - 0.5) / max(fwidth(vUv.x * 24.0), 1e-5);
    float gv = abs(fract(vUv.y * 12.0 + 0.5) - 0.5) / max(fwidth(vUv.y * 12.0), 1e-5);
    float grid = (1.0 - smoothstep(0.3, 1.1, min(gu, gv))) * (1.0 - land * 0.7);
    col = mix(col, uGraticuleColor, grid * uGraticuleAlpha);

    // Subtle political borders inside continents
    col = mix(col, uBorderColor, border * uBorderAlpha * land);

    // Real-time solar illumination + bump-mapped 3D mountain lighting
    float sunDot = dot(n, sunDir);
    float bumpSun = dot(landNormal, sunDir);
    float dayLight = smoothstep(-0.14, 0.28, mix(sunDot, bumpSun, land * 0.85));
    float reliefShade = 0.84 + 0.34 * clamp(bumpSun, 0.0, 1.0);
    col *= mix(uNight, 1.0, dayLight) * mix(1.0, reliefShade, land * dayLight);

    // Crisp luminous coastline rim (brighter in Nocturne for electric orbital legibility)
    float coastEdge = smoothstep(0.06, 0.48, atlas.r) * (1.0 - smoothstep(0.52, 0.94, atlas.r));
    col += uCoastGlow * coastEdge * uCoastGlowAlpha * (0.45 + 0.55 * (1.0 - dayLight * 0.35));

    // Sunlit ocean specular glint
    vec3 halfVec = normalize(sunDir + vDir);
    float waveSpec = pow(max(dot(n, halfVec), 0.0), 42.0 + 18.0 * oceanNoise) * (1.0 - land) * smoothstep(-0.04, 0.25, sunDot);
    col += uOceanSpec * waveSpec * uOceanSpecStrength;

    // Warm golden-coral sunset twilight band along the real-time terminator
    float twilight = exp(-pow((sunDot + 0.015) / 0.085, 2.0));
    col += uTwilight * twilight * uTwilightStrength * (0.35 + 0.65 * (1.0 - land * 0.4));

    // NASA Black Marble procedural city lights on the night hemisphere
    float nightMask = smoothstep(0.08, -0.22, sunDot);
    float habMask = (1.0 - smoothstep(0.68, 0.88, latAbs)) * (0.24 + 0.76 * coastProx) * (0.28 + 0.72 * metroDensity);
    float cityMacro = noise3(n * 24.0 + vec3(2.3, 5.1, 7.7));
    float cityDetail = noise3(n * 72.0 + vec3(11.4, 3.2, 6.9));
    float citySpark = noise3(n * 155.0 + vec3(1.1, 8.8, 4.4));
    float clusters = smoothstep(0.48, 0.78, cityMacro * 0.6 + cityDetail * 0.4);
    float pinpoints = smoothstep(0.64, 0.86, citySpark) * clusters;
    float haloLights = clusters * smoothstep(0.42, 0.72, cityDetail) * 0.55;
    float shimmer = 0.88 + 0.12 * sin(uTime * 1.4 + cityMacro * 18.0);
    vec3 cityLight = (uCityGlow * haloLights + uCityCore * pinpoints * 1.45) * land * nightMask * habMask * uCityStrength * shimmer;
    col += cityLight;

    // Rayleigh atmospheric rim climbing the grazing edge of the sphere
    float fres = pow(1.0 - ndv, 2.7);
    vec3 atmoBase = mix(uAtmoNight, uAtmoDay, smoothstep(-0.25, 0.35, sunDot));
    vec3 atmoCol = mix(atmoBase, mix(atmoBase, uTwilight, 0.65), twilight * 0.85);
    col = mix(col, atmoCol, fres * uAtmoStrength * (0.65 + 0.55 * smoothstep(-0.3, 0.4, sunDot)));

    // Interactive hover & selected country masks (R = selected fill, G = hover, B = selected outline)
    vec3 hi = texture2D(uHighlight, vUv).rgb;
    float hoverFill = smoothstep(0.08, 0.45, hi.g);
    float hoverStroke = smoothstep(0.7, 0.95, hi.g);
    col = mix(col, uHover, hoverFill * 0.24);
    col = mix(col, uHover, hoverStroke * 0.9);

    // Selected country lights up as a luminous translucent holographic highlight over terrain
    vec3 selectedFill = mix(col, uSelected, 0.76) + uSelected * fres * 0.3;
    col = mix(col, selectedFill, hi.r);
    col = mix(col, uOutline, hi.b);

    // Active broadcast beacon + concentric holographic signal ripples
    if (uBeaconOn > 0.5) {
      float cd = acos(clamp(dot(n, normalize(uBeaconDir)), -1.0, 1.0));
      float px = max(fwidth(cd), 1e-5);
      float core = 1.0 - smoothstep(0.014, 0.014 + px * 1.5, cd);
      float coreRing = 1.0 - smoothstep(px * 0.7, px * 1.7, abs(cd - 0.03));
      float halo = exp(-cd * 42.0) * 0.35;
      float ring = 0.0;
      if (uBeaconPlaying > 0.5) {
        float spacing = 0.28;
        float phase = fract(cd / spacing - uTime * 0.32);
        float dist = abs(phase - 0.5) * spacing;
        float fade = (1.0 - smoothstep(0.15, 0.95, cd)) * smoothstep(0.025, 0.1, cd);
        ring = (1.0 - smoothstep(px * 0.65, px * 1.65, dist)) * fade * 0.68;
      } else {
        ring = (1.0 - smoothstep(px * 0.75, px * 1.7, abs(cd - 0.065))) * 0.62;
      }
      float signal = clamp(core + coreRing + ring, 0.0, 1.0);
      vec3 beaconColor = mix(uBeaconColor, uBeaconSelected, smoothstep(0.3, 0.8, hi.r));
      col = mix(col, beaconColor, clamp(halo + signal, 0.0, 1.0));
    }

    gl_FragColor = vec4(col, 1.0);
    #include <colorspace_fragment>
  }
`

/** Drifting 3D volumetric cloud layer floating just above the planet's surface. */
export const cloudFragment = /* glsl */ `
  varying vec3 vNormalW;
  varying vec3 vViewDirW;

  uniform vec3 uSun;
  uniform vec3 uCloudColor;
  uniform vec3 uCloudTwilight;
  uniform float uCloudOpacity;
  uniform float uTime;

  ${NOISE_GLSL}

  void main() {
    vec3 n = normalize(vNormalW);
    vec3 vDir = normalize(vViewDirW);
    vec3 sunDir = normalize(uSun);

    // Slow atmospheric trade-wind drift around the Y axis
    float a = uTime * 0.012;
    float ca = cos(a);
    float sa = sin(a);
    vec3 p = vec3(n.x * ca - n.z * sa, n.y, n.x * sa + n.z * ca);

    // Domain-warped 3D FBM + fine wisps for realistic swirling weather fronts
    vec3 warp = vec3(
      fbm3(p * 2.8 + vec3(3.1, 0.0, 1.7)),
      fbm3(p * 2.8 + vec3(8.4, 5.2, 2.9)),
      fbm3(p * 2.8 + vec3(1.5, 9.1, 6.3))
    );
    float cover = fbm3(p * 4.2 + warp * 1.15);
    float wisp = noise3(p * 13.5 + warp * 2.2);
    float cloud = smoothstep(0.52, 0.80, cover * 0.78 + wisp * 0.26);

    float sunDot = dot(n, sunDir);
    float day = smoothstep(-0.18, 0.32, sunDot);
    float twilight = exp(-pow((sunDot + 0.02) / 0.13, 2.0));

    // Fade slightly at extreme silhouette so the atmospheric rim stays clean
    float ndv = max(dot(n, vDir), 0.0);
    float limbFade = smoothstep(0.05, 0.35, ndv);

    vec3 col = uCloudColor * mix(0.18, 1.0, day);
    col = mix(col, uCloudTwilight, twilight * 0.65);

    float alpha = cloud * uCloudOpacity * limbFade * mix(0.32, 1.0, max(day, twilight * 0.7));
    if (alpha < 0.005) discard;
    gl_FragColor = vec4(col, alpha);
    #include <colorspace_fragment>
  }
`

/** Smooth multi-spectrum Rayleigh atmospheric corona around the Earth limb. */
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
  uniform vec3 uHaloDay;
  uniform vec3 uHaloNight;
  uniform vec3 uTwilight;
  uniform vec3 uSun;
  uniform float uStrength;

  void main() {
    vec3 n = normalize(vNormalW);
    float ndv = abs(dot(n, normalize(vViewDirW)));
    float glow = pow(clamp(1.0 - ndv, 0.0, 1.0), 3.4);
    float sunDot = dot(n, normalize(uSun));
    float day = smoothstep(-0.3, 0.45, sunDot);
    float twilight = exp(-pow((sunDot + 0.02) / 0.18, 2.0));
    vec3 col = mix(uHaloNight, uHaloDay, day);
    col = mix(col, uTwilight, twilight * 0.35);
    gl_FragColor = vec4(col, glow * uStrength * (0.45 + 0.55 * day));
    #include <colorspace_fragment>
  }
`

/** Soft circular bokeh multi-spectral starfield with gentle twinkle. */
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
    float twinkle = uAnimate > 0.5 ? (0.58 + 0.42 * sin(uTime * 1.2 + aPhase)) : 0.84;
    vAlpha = twinkle;
    vWarm = aWarm;
    gl_PointSize = clamp(aSize * uPixelRatio * (24.0 / max(-mvPos.z, 1.0)), 1.6, 11.0);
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
    float core = 1.0 - smoothstep(0.06, 0.2, d);
    float halo = exp(-d * d * 12.0) * 0.75;
    vec3 col = mix(uColorCool, uColorWarm, vWarm);
    gl_FragColor = vec4(col, clamp(core + halo, 0.0, 1.0) * vAlpha * uOpacity);
    #include <colorspace_fragment>
  }
`
