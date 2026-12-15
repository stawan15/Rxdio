import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react'
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { BORDERS, centroidOf, findCountryAt, latLonToXYZ, nearestCountry, xyzToLatLon, type LatLon } from '../../lib/geo'
import { subsolarPoint } from '../../lib/sun'
import { GLOBE_LOOK, type ThemeMode } from '../../theme'
import type { Country } from '../../services/radioApi'
import { countryTones } from '../../lib/mapColors'
import { bakeDetailFragment, bakeTerrainFragment, bakeVertex, cloudFragment, haloFragment, haloVertex, starFragment, starVertex, vertex, worldFragment } from './shaders'

const EARTH_RADIUS = 2
const RING_RADIUS = 2.34
const Y_AXIS = new THREE.Vector3(0, 1, 0)

const toVector = (lat: number, lon: number, radius: number) => new THREE.Vector3(...latLonToXYZ(lat, lon, radius))

// --- cached Natural Earth Path2D outlines per canvas width --------------------------------------------------------

type Paths = { fill: Path2D; stroke: Path2D }
const pathCache = new Map<string, Paths>()

function pathsFor(code: string, w: number, h: number): Paths {
  const key = `${w}:${code}`
  let paths = pathCache.get(key)
  if (!paths) {
    const fill = new Path2D()
    const stroke = new Path2D()
    for (const ring of BORDERS.find(b => b.code === code)?.rings ?? []) {
      const unwrapped: [number, number][] = []
      let shift = 0
      ring.forEach(([lon, lat], i) => {
        if (i > 0 && lon + shift - unwrapped[i - 1][0] > 180) shift -= 360
        else if (i > 0 && lon + shift - unwrapped[i - 1][0] < -180) shift += 360
        unwrapped.push([lon + shift, lat])
      })
      for (const offset of [0, -360, 360]) {
        unwrapped.forEach(([lon, lat], i) => {
          const x = ((lon + offset + 180) / 360) * w
          const y = ((90 - lat) / 180) * h
          if (i === 0) fill.moveTo(x, y)
          else fill.lineTo(x, y)
          const [pl, pa] = unwrapped[i - 1] ?? [lon, lat]
          const onSeam = i > 0 && Math.abs(pl) % 360 === 180 && Math.abs(lon) % 360 === 180 && pl === lon
          if (i > 0 && !onSeam) {
            stroke.moveTo(((pl + offset + 180) / 360) * w, ((90 - pa) / 180) * h)
            stroke.lineTo(x, y)
          }
        })
        fill.closePath()
      }
    }
    paths = { fill, stroke }
    pathCache.set(key, paths)
  }
  return paths
}

// --- atlas & ultra-fast single-pass blurred geographic fields -----------------------------------------------------

function paintWorldAtlas(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, w, h)
  const tones = countryTones(4)
  for (const { code } of BORDERS) {
    const g = 60 + (tones.get(code) ?? 0) * 65
    ctx.fillStyle = `rgb(255, ${g}, 0)`
    ctx.fill(pathsFor(code, w, h).fill)
  }
  ctx.globalCompositeOperation = 'lighter'
  ctx.strokeStyle = 'rgb(0, 0, 255)'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.5, w / 2200)
  for (const { code } of BORDERS) ctx.stroke(pathsFor(code, w, h).stroke)
  ctx.globalCompositeOperation = 'source-over'
}

/** Static R+G coastal/inland field computed ONCE with two single-pass image blurs instead of 177 per-polygon shadowBlurs. */
const staticFieldCache = new Map<number, HTMLCanvasElement>()

function getStaticField(w: number, h: number): HTMLCanvasElement {
  let cached = staticFieldCache.get(w)
  if (cached) return cached

  const landMask = document.createElement('canvas')
  landMask.width = w
  landMask.height = h
  const lctx = landMask.getContext('2d')!
  lctx.fillStyle = 'rgb(255, 0, 0)'
  for (const { code } of BORDERS) lctx.fill(pathsFor(code, w, h).fill)

  const oceanMask = document.createElement('canvas')
  oceanMask.width = w
  oceanMask.height = h
  const octx = oceanMask.getContext('2d')!
  octx.fillStyle = 'rgb(0, 255, 0)'
  octx.fillRect(0, 0, w, h)
  octx.globalCompositeOperation = 'destination-out'
  octx.drawImage(landMask, 0, 0)

  cached = document.createElement('canvas')
  cached.width = w
  cached.height = h
  const ctx = cached.getContext('2d')!
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, w, h)

  ctx.globalCompositeOperation = 'lighter'
  const blurR = Math.max(4, Math.round(w * 0.013))
  const blurG = Math.max(6, Math.round(w * 0.018))
  ctx.filter = `blur(${blurR}px)`
  ctx.drawImage(landMask, 0, 0)
  ctx.filter = `blur(${blurG}px)`
  ctx.drawImage(oceanMask, 0, 0)
  ctx.drawImage(oceanMask, 0, 0)
  ctx.filter = 'none'
  ctx.globalCompositeOperation = 'source-over'

  staticFieldCache.set(w, cached)
  return cached
}

function paintWorldField(ctx: CanvasRenderingContext2D, w: number, h: number, countries: Country[]) {
  ctx.globalCompositeOperation = 'source-over'
  ctx.drawImage(getStaticField(w, h), 0, 0)

  ctx.save()
  ctx.globalCompositeOperation = 'lighter'
  const points: { lat: number; lon: number; weight: number }[] = countries.length > 0
    ? countries.flatMap(c => {
      const ll = centroidOf(c.code)
      return ll ? [{ lat: ll[0], lon: ll[1], weight: Math.min(1, Math.log10(c.stationcount + 1) / 3.8) }] : []
    })
    : [
      { lat: 35, lon: 139, weight: 1 }, { lat: 14, lon: 101, weight: 0.9 }, { lat: 51, lon: 10, weight: 1 },
      { lat: 40, lon: -74, weight: 1 }, { lat: 34, lon: -118, weight: 0.9 }, { lat: -23, lon: -46, weight: 0.85 },
      { lat: 28, lon: 77, weight: 0.9 }, { lat: 31, lon: 121, weight: 0.95 }, { lat: 48, lon: 2, weight: 0.95 },
      { lat: -33, lon: 151, weight: 0.75 }, { lat: 55, lon: 37, weight: 0.85 }, { lat: 19, lon: -99, weight: 0.8 },
    ]

  for (const pt of points) {
    const cx = ((pt.lon + 180) / 360) * w
    const cy = ((90 - pt.lat) / 180) * h
    const radius = w * (0.024 + pt.weight * 0.048)
    for (const shift of [0, -w, w]) {
      const grad = ctx.createRadialGradient(cx + shift, cy, 0, cx + shift, cy, radius)
      grad.addColorStop(0, `rgba(0, 0, 255, ${(0.35 + pt.weight * 0.55).toFixed(2)})`)
      grad.addColorStop(0.5, `rgba(0, 0, 255, ${(0.12 + pt.weight * 0.25).toFixed(2)})`)
      grad.addColorStop(1, 'rgba(0, 0, 255, 0)')
      ctx.fillStyle = grad
      ctx.beginPath()
      ctx.arc(cx + shift, cy, radius, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  ctx.restore()
}

function paintHighlight(ctx: CanvasRenderingContext2D, w: number, h: number, selected: string, hover: string | null) {
  ctx.globalCompositeOperation = 'source-over'
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, w, h)
  ctx.globalCompositeOperation = 'lighter'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'

  if (hover && hover !== selected) {
    const { fill, stroke } = pathsFor(hover, w, h)
    ctx.fillStyle = 'rgb(0, 145, 0)'
    ctx.fill(fill)
    ctx.strokeStyle = 'rgb(0, 255, 0)'
    ctx.lineWidth = Math.max(2.2, w / 1200)
    ctx.stroke(stroke)
  }

  const { fill, stroke } = pathsFor(selected, w, h)
  ctx.fillStyle = 'rgb(255, 0, 0)'
  ctx.fill(fill)
  ctx.strokeStyle = 'rgb(0, 0, 255)'
  ctx.lineWidth = Math.max(2.6, w / 1100)
  ctx.stroke(stroke)
}

function useCanvasTexture(width: number, mipmaps = true) {
  const gl = useThree(s => s.gl)
  const size = Math.min(width, gl.capabilities.maxTextureSize)
  const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy())
  const layer = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size / 2
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.NoColorSpace
    texture.wrapS = THREE.RepeatWrapping
    texture.generateMipmaps = mipmaps
    texture.minFilter = mipmaps ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    texture.magFilter = THREE.LinearFilter
    texture.anisotropy = mipmaps ? maxAniso : 1
    return { canvas, texture, w: canvas.width, h: canvas.height }
  }, [size, mipmaps, maxAniso])
  useEffect(() => () => layer.texture.dispose(), [layer])
  return layer
}

/** One-time GPU bake of crisp 2048x1024 seamless 3D terrain, bump slopes, city lights, and swirling clouds. */
function useBakedWorldTextures(compact: boolean) {
  const gl = useThree(s => s.gl)

  const targets = useMemo(() => {
    const w = Math.min(compact ? 1024 : 2048, gl.capabilities.maxTextureSize)
    const h = w / 2
    const maxAniso = Math.min(8, gl.capabilities.getMaxAnisotropy())
    const opts: THREE.RenderTargetOptions = {
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.ClampToEdgeWrapping,
      depthBuffer: false,
      stencilBuffer: false,
      generateMipmaps: true,
    }
    const terrainRT = new THREE.WebGLRenderTarget(w, h, opts)
    const detailRT = new THREE.WebGLRenderTarget(w, h, opts)
    terrainRT.texture.colorSpace = THREE.NoColorSpace
    detailRT.texture.colorSpace = THREE.NoColorSpace
    terrainRT.texture.anisotropy = maxAniso
    detailRT.texture.anisotropy = maxAniso

    const scene = new THREE.Scene()
    const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const quadGeo = new THREE.PlaneGeometry(2, 2)
    const terrainMat = new THREE.ShaderMaterial({ vertexShader: bakeVertex, fragmentShader: bakeTerrainFragment, depthTest: false, depthWrite: false })
    const detailMat = new THREE.ShaderMaterial({ vertexShader: bakeVertex, fragmentShader: bakeDetailFragment, depthTest: false, depthWrite: false })
    const quad = new THREE.Mesh(quadGeo, terrainMat)
    scene.add(quad)

    const prevTarget = gl.getRenderTarget()
    gl.setRenderTarget(terrainRT)
    gl.render(scene, cam)
    quad.material = detailMat
    gl.setRenderTarget(detailRT)
    gl.render(scene, cam)
    gl.setRenderTarget(prevTarget)

    quadGeo.dispose()
    terrainMat.dispose()
    detailMat.dispose()
    return { terrainRT, detailRT }
  }, [gl, compact])

  useEffect(() => () => {
    targets.terrainRT.dispose()
    targets.detailRT.dispose()
  }, [targets])

  return { terrainTex: targets.terrainRT.texture, detailTex: targets.detailRT.texture }
}

function useSunDirection() {
  const sun = useMemo(() => new THREE.Vector3(...latLonToXYZ(...subsolarPoint(), 1)), [])
  useEffect(() => {
    const update = () => sun.set(...latLonToXYZ(...subsolarPoint(), 1))
    update()
    const id = setInterval(update, 60_000)
    return () => clearInterval(id)
  }, [sun])
  return sun
}

// --- living Earth sphere (zero per-frame procedural noise) --------------------------------------------------------

type EarthProps = {
  theme: ThemeMode
  compact: boolean
  countries: Country[]
  selected: string
  hover: string | null
  sun: THREE.Vector3
  terrainTex: THREE.Texture
  detailTex: THREE.Texture
  beaconOn: boolean
  beaconPlaying: boolean
  beaconDir: THREE.Vector3
  reduceMotion: boolean
  onPick: (e: ThreeEvent<MouseEvent>) => void
  onHover: (e: ThreeEvent<PointerEvent>) => void
  earthRef: React.RefObject<THREE.Mesh | null>
}

function Earth({ theme, compact, countries, selected, hover, sun, terrainTex, detailTex, beaconOn, beaconPlaying, beaconDir, reduceMotion, onPick, onHover, earthRef }: EarthProps) {
  const look = GLOBE_LOOK[theme]
  const atlas = useCanvasTexture(compact ? 2048 : 4096, true)
  const field = useCanvasTexture(512, false)
  const highlight = useCanvasTexture(compact ? 1024 : 2048, true)

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: worldFragment,
        uniforms: {
          uAtlasMap: { value: atlas.texture },
          uFieldMap: { value: field.texture },
          uHighlight: { value: highlight.texture },
          uTerrainTex: { value: terrainTex },
          uDetailTex: { value: detailTex },
          uOceanDeep: { value: new THREE.Color() },
          uOceanMid: { value: new THREE.Color() },
          uOceanShallow: { value: new THREE.Color() },
          uLandLow: { value: new THREE.Color() },
          uLandHigh: { value: new THREE.Color() },
          uLandDesert: { value: new THREE.Color() },
          uLandSnow: { value: new THREE.Color() },
          uBorderColor: { value: new THREE.Color() },
          uBorderAlpha: { value: 0.22 },
          uCoastGlow: { value: new THREE.Color() },
          uCoastGlowAlpha: { value: 0.56 },
          uGraticuleColor: { value: new THREE.Color() },
          uGraticuleAlpha: { value: 0.055 },
          uCityCore: { value: new THREE.Color() },
          uCityGlow: { value: new THREE.Color() },
          uCityStrength: { value: 1.3 },
          uSelected: { value: new THREE.Color() },
          uOutline: { value: new THREE.Color() },
          uHover: { value: new THREE.Color() },
          uAtmoDay: { value: new THREE.Color() },
          uAtmoNight: { value: new THREE.Color() },
          uAtmoStrength: { value: 0.55 },
          uNight: { value: 0.24 },
          uTwilight: { value: new THREE.Color() },
          uTwilightStrength: { value: 0.2 },
          uOceanSpec: { value: new THREE.Color() },
          uOceanSpecStrength: { value: 0.36 },
          uSun: { value: sun },
          uBeaconDir: { value: new THREE.Vector3(0, 1, 0) },
          uBeaconColor: { value: new THREE.Color() },
          uBeaconSelected: { value: new THREE.Color() },
          uBeaconOn: { value: 0 },
          uBeaconPlaying: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    [atlas.texture, field.texture, highlight.texture, terrainTex, detailTex, sun],
  )

  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    material.uniforms.uAtlasMap.value = atlas.texture
    material.uniforms.uFieldMap.value = field.texture
    material.uniforms.uHighlight.value = highlight.texture
    material.uniforms.uTerrainTex.value = terrainTex
    material.uniforms.uDetailTex.value = detailTex
  }, [material, atlas.texture, field.texture, highlight.texture, terrainTex, detailTex])

  useEffect(() => {
    const u = material.uniforms
    u.uOceanDeep.value.set(look.oceanDeep)
    u.uOceanMid.value.set(look.oceanMid)
    u.uOceanShallow.value.set(look.oceanShallow)
    u.uLandLow.value.set(look.landLow)
    u.uLandHigh.value.set(look.landHigh)
    u.uLandDesert.value.set(look.landDesert)
    u.uLandSnow.value.set(look.landSnow)
    u.uBorderColor.value.set(look.border)
    u.uBorderAlpha.value = look.borderAlpha
    u.uCoastGlow.value.set(look.coastGlow)
    u.uCoastGlowAlpha.value = look.coastGlowAlpha
    u.uGraticuleColor.value.set(look.graticule)
    u.uGraticuleAlpha.value = look.graticuleAlpha
    u.uCityCore.value.set(look.cityCore)
    u.uCityGlow.value.set(look.cityGlow)
    u.uCityStrength.value = look.cityStrength
    u.uSelected.value.set(look.selected)
    u.uOutline.value.set(look.outline)
    u.uHover.value.set(look.hover)
    u.uAtmoDay.value.set(look.atmoDay)
    u.uAtmoNight.value.set(look.atmoNight)
    u.uAtmoStrength.value = look.atmoStrength
    u.uNight.value = look.night
    u.uTwilight.value.set(look.twilight)
    u.uTwilightStrength.value = look.twilightStrength
    u.uOceanSpec.value.set(look.oceanSpec)
    u.uOceanSpecStrength.value = look.oceanSpecStrength
    u.uBeaconColor.value.set(look.beacon)
    u.uBeaconSelected.value.set(look.beaconSelected)
  }, [look, material])

  useEffect(() => {
    const u = material.uniforms
    u.uBeaconDir.value.copy(beaconDir)
    u.uBeaconOn.value = beaconOn ? 1 : 0
    u.uBeaconPlaying.value = beaconPlaying ? 1 : 0
  }, [material, beaconDir, beaconOn, beaconPlaying])

  useEffect(() => {
    const ctx = atlas.canvas.getContext('2d')
    if (!ctx) return
    paintWorldAtlas(ctx, atlas.w, atlas.h)
    atlas.texture.needsUpdate = true
  }, [atlas])

  useEffect(() => {
    const ctx = field.canvas.getContext('2d')
    if (!ctx) return
    paintWorldField(ctx, field.w, field.h, countries)
    field.texture.needsUpdate = true
  }, [field, countries])

  useEffect(() => {
    const ctx = highlight.canvas.getContext('2d')
    if (!ctx) return
    paintHighlight(ctx, highlight.w, highlight.h, selected, hover)
    highlight.texture.needsUpdate = true
  }, [highlight, selected, hover])

  useFrame(state => {
    if (beaconOn && beaconPlaying && !reduceMotion) material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh ref={earthRef} material={material} onClick={onPick} onPointerMove={onHover} onPointerOut={onHover}>
      <sphereGeometry args={[EARTH_RADIUS, 64, 64]} />
    </mesh>
  )
}

// --- drifting 3D cloud sphere (single texture fetch + mesh rotation!) ---------------------------------------------

function CloudLayer({ theme, sun, detailTex, reduceMotion }: { theme: ThemeMode; sun: THREE.Vector3; detailTex: THREE.Texture; reduceMotion: boolean }) {
  const look = GLOBE_LOOK[theme]
  const meshRef = useRef<THREE.Mesh>(null)
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: cloudFragment,
        uniforms: {
          uDetailTex: { value: detailTex },
          uSun: { value: sun },
          uCloudColor: { value: new THREE.Color() },
          uCloudTwilight: { value: new THREE.Color() },
          uCloudOpacity: { value: 0.42 },
        },
        transparent: true,
        depthWrite: false,
      }),
    [detailTex, sun],
  )

  useEffect(() => {
    material.uniforms.uDetailTex.value = detailTex
  }, [material, detailTex])

  useEffect(() => {
    material.uniforms.uCloudColor.value.set(look.cloudColor)
    material.uniforms.uCloudTwilight.value.set(look.cloudTwilight)
    material.uniforms.uCloudOpacity.value = look.cloudOpacity
  }, [look, material])

  useEffect(() => () => material.dispose(), [material])

  useFrame((_, delta) => {
    if (!reduceMotion && meshRef.current) meshRef.current.rotation.y += Math.min(delta, 0.05) * 0.012
  })

  return (
    <mesh ref={meshRef} material={material} scale={1.016} raycast={() => null} renderOrder={1}>
      <sphereGeometry args={[EARTH_RADIUS, 48, 48]} />
    </mesh>
  )
}

// --- outer Rayleigh scattering atmospheric corona -----------------------------------------------------------------

function AtmosphereCorona({ theme, sun }: { theme: ThemeMode; sun: THREE.Vector3 }) {
  const look = GLOBE_LOOK[theme]
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: haloVertex,
        fragmentShader: haloFragment,
        uniforms: {
          uHaloDay: { value: new THREE.Color() },
          uHaloNight: { value: new THREE.Color() },
          uTwilight: { value: new THREE.Color() },
          uSun: { value: sun },
          uStrength: { value: 0.5 },
        },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.BackSide,
        toneMapped: false,
      }),
    [sun],
  )

  useEffect(() => {
    material.uniforms.uHaloDay.value.set(look.haloDay)
    material.uniforms.uHaloNight.value.set(look.haloNight)
    material.uniforms.uTwilight.value.set(look.twilight)
    material.uniforms.uStrength.value = look.haloStrength
    material.blending = theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [look, theme, material])

  useEffect(() => () => material.dispose(), [material])

  return (
    <mesh material={material} scale={1.15} renderOrder={-1} raycast={() => null}>
      <sphereGeometry args={[EARTH_RADIUS, 40, 40]} />
    </mesh>
  )
}

// --- 3D instanced glowing broadcast light pillars across top radio nations ----------------------------------------

const MAX_PILLARS = 90

function RadioPillarField({ countries, selectedCode, theme }: { countries: Country[]; selectedCode: string; theme: ThemeMode }) {
  const look = GLOBE_LOOK[theme]
  const meshRef = useRef<THREE.InstancedMesh>(null)
  const capRef = useRef<THREE.InstancedMesh>(null)

  const items = useMemo(() => {
    const valid = countries
      .filter(c => c.code !== selectedCode)
      .map(c => ({ code: c.code, count: c.stationcount, latLon: centroidOf(c.code) }))
      .filter((c): c is { code: string; count: number; latLon: LatLon } => Boolean(c.latLon))
      .slice(0, MAX_PILLARS)
    const maxLog = Math.log10(Math.max(10, ...valid.map(v => v.count)) + 1)
    return valid.map(v => ({
      ...v,
      weight: Math.min(1, Math.log10(v.count + 1) / maxLog),
    }))
  }, [countries, selectedCode])

  const pillarGeo = useMemo(() => {
    const geo = new THREE.CylinderGeometry(0.0018, 0.0075, 1, 5, 1, true)
    geo.translate(0, 0.5, 0)
    return geo
  }, [])

  const capGeo = useMemo(() => new THREE.SphereGeometry(0.011, 6, 6), [])

  useEffect(() => () => { pillarGeo.dispose(); capGeo.dispose() }, [pillarGeo, capGeo])

  useEffect(() => {
    const pillars = meshRef.current
    const caps = capRef.current
    if (!pillars || !caps) return
    const dummy = new THREE.Object3D()
    const up = new THREE.Vector3(0, 1, 0)
    const normal = new THREE.Vector3()
    const base = new THREE.Vector3()

    items.forEach((item, i) => {
      const h = 0.04 + item.weight ** 1.45 * 0.21
      base.set(...latLonToXYZ(item.latLon[0], item.latLon[1], EARTH_RADIUS + 0.006))
      normal.copy(base).normalize()
      dummy.position.copy(base)
      dummy.quaternion.setFromUnitVectors(up, normal)
      dummy.scale.set(1, h, 1)
      dummy.updateMatrix()
      pillars.setMatrixAt(i, dummy.matrix)

      dummy.position.copy(normal).multiplyScalar(EARTH_RADIUS + 0.008 + h)
      dummy.scale.setScalar(0.55 + item.weight * 0.75)
      dummy.updateMatrix()
      caps.setMatrixAt(i, dummy.matrix)
    })
    pillars.count = items.length
    caps.count = items.length
    pillars.instanceMatrix.needsUpdate = true
    caps.instanceMatrix.needsUpdate = true
  }, [items])

  if (items.length === 0) return null

  return (
    <group>
      <instancedMesh ref={meshRef} args={[pillarGeo, undefined, MAX_PILLARS]} raycast={() => null} renderOrder={2}>
        <meshBasicMaterial
          color={look.pillarColor}
          transparent
          opacity={look.pillarOpacity * 0.52}
          blending={theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh ref={capRef} args={[capGeo, undefined, MAX_PILLARS]} raycast={() => null} renderOrder={3}>
        <meshBasicMaterial
          color={look.pillarColor}
          transparent
          opacity={look.pillarOpacity}
          blending={theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending}
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
    </group>
  )
}

// --- ambient live shortwave radio arcs with zero-allocation LUT sampling ------------------------------------------

const AMBIENT_LINKS: [string, string][] = [
  ['TH', 'JP'],
  ['GB', 'US'],
  ['DE', 'BR'],
  ['FR', 'ZA'],
  ['JP', 'AU'],
  ['US', 'DE'],
  ['IN', 'GB'],
]

const ARC_SAMPLES = 48

function AmbientRadioNetwork({ theme, reduceMotion }: { theme: ThemeMode; reduceMotion: boolean }) {
  const look = GLOBE_LOOK[theme]
  const packetRefs = useRef<(THREE.Mesh | null)[]>([])

  const arcs = useMemo(() => {
    return AMBIENT_LINKS.flatMap(([fromCode, toCode], idx) => {
      const from = centroidOf(fromCode)
      const to = centroidOf(toCode)
      if (!from || !to) return []
      const a = toVector(...from, 1)
      const b = toVector(...to, 1)
      const angle = a.angleTo(b)
      const rotation = new THREE.Quaternion().setFromUnitVectors(a, b)
      const step = new THREE.Quaternion()
      const coords = new Float32Array((ARC_SAMPLES + 1) * 3)
      for (let i = 0; i <= ARC_SAMPLES; i++) {
        const t = i / ARC_SAMPLES
        const p = a.clone().applyQuaternion(step.identity().slerp(rotation, t)).multiplyScalar(EARTH_RADIUS + 0.03 + Math.sin(Math.PI * t) * Math.max(0.16, angle * 0.27))
        coords[i * 3] = p.x
        coords[i * 3 + 1] = p.y
        coords[i * 3 + 2] = p.z
      }
      const geometry = new THREE.BufferGeometry()
      geometry.setAttribute('position', new THREE.BufferAttribute(coords, 3))
      const material = new THREE.LineBasicMaterial({
        color: look.ambientArc,
        transparent: true,
        opacity: look.ambientArcOpacity,
        blending: theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending,
        depthWrite: false,
        toneMapped: false,
      })
      const line = new THREE.Line(geometry, material)
      return [{ id: `${fromCode}-${toCode}`, coords, geometry, material, line, phase: idx * 0.17, speed: 0.11 + (idx % 3) * 0.035 }]
    })
  }, [look.ambientArc, look.ambientArcOpacity, theme])

  useEffect(() => () => {
    for (const a of arcs) {
      a.geometry.dispose()
      a.material.dispose()
    }
  }, [arcs])

  useFrame(state => {
    const tBase = reduceMotion ? 0.35 : state.clock.elapsedTime
    for (let i = 0; i < arcs.length; i++) {
      const m = packetRefs.current[i]
      if (!m) continue
      const arc = arcs[i]
      const u = (tBase * arc.speed + arc.phase) % 1
      const f = u * ARC_SAMPLES
      const i0 = Math.min(ARC_SAMPLES - 1, Math.floor(f))
      const frac = f - i0
      const c = arc.coords
      const o0 = i0 * 3
      const o1 = o0 + 3
      m.position.set(
        c[o0] + (c[o1] - c[o0]) * frac,
        c[o0 + 1] + (c[o1 + 1] - c[o0 + 1]) * frac,
        c[o0 + 2] + (c[o1 + 2] - c[o0 + 2]) * frac,
      )
      ;(m.material as THREE.MeshBasicMaterial).opacity = Math.sin(u * Math.PI) * Math.min(1, look.ambientArcOpacity * 2.5)
    }
  })

  return (
    <group>
      {arcs.map((arc, i) => (
        <group key={arc.id}>
          <primitive object={arc.line} raycast={() => null} />
          <mesh ref={el => { packetRefs.current[i] = el }} raycast={() => null} renderOrder={3}>
            <sphereGeometry args={[0.022, 8, 8]} />
            <meshBasicMaterial
              color={look.ambientArc}
              transparent
              opacity={0.75}
              blending={theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending}
              depthWrite={false}
              toneMapped={false}
            />
          </mesh>
        </group>
      ))}
    </group>
  )
}

// --- selected country hero 3D signal spire ------------------------------------------------------------------------

function SignalSpire({ latLon, color }: { latLon: LatLon; color: string }) {
  const { lineGeo, tipPos, ringTransform } = useMemo(() => {
    const base = toVector(...latLon, EARTH_RADIUS + 0.008)
    const tip = toVector(...latLon, EARTH_RADIUS + 0.22)
    const lineGeo = new THREE.BufferGeometry().setFromPoints([base, tip])
    const normal = base.clone().normalize()
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
    const ringPos = toVector(...latLon, EARTH_RADIUS + 0.015)
    return { lineGeo, tipPos: tip, ringTransform: { position: ringPos, quaternion: quat } }
  }, [latLon])

  useEffect(() => () => lineGeo.dispose(), [lineGeo])

  const lineObj = useMemo(
    () => new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.95, toneMapped: false })),
    [lineGeo, color],
  )
  useEffect(() => () => { (lineObj.material as THREE.Material).dispose() }, [lineObj])

  return (
    <group>
      <primitive object={lineObj} raycast={() => null} />
      <mesh position={tipPos} raycast={() => null} renderOrder={4}>
        <sphereGeometry args={[0.032, 10, 10]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh position={ringTransform.position} quaternion={ringTransform.quaternion} raycast={() => null} renderOrder={4}>
        <ringGeometry args={[0.036, 0.056, 20]} />
        <meshBasicMaterial color={color} transparent opacity={0.85} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  )
}

// --- multi-spectral deep-space bokeh starfield --------------------------------------------------------------------

function StarField({ theme, reduceMotion }: { theme: ThemeMode; reduceMotion: boolean }) {
  const look = GLOBE_LOOK[theme]
  const gl = useThree(s => s.gl)
  const points = useRef<THREE.Points>(null)

  const geometry = useMemo(() => {
    const count = 600
    const positions = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const warms = new Float32Array(count)
    let seed = 4207
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    for (let i = 0; i < count; i++) {
      const radius = 15 + rand() * 32
      const theta = rand() * Math.PI * 2
      const y = rand() * 2 - 1
      const ring = Math.sqrt(1 - y * y)
      positions[i * 3] = radius * ring * Math.cos(theta)
      positions[i * 3 + 1] = radius * y
      positions[i * 3 + 2] = radius * ring * Math.sin(theta)
      sizes[i] = 1.5 + rand() ** 2.6 * 5.8
      phases[i] = rand() * Math.PI * 2
      warms[i] = rand() > 0.68 ? 0.8 + rand() * 0.2 : rand() * 0.3
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    geo.setAttribute('aWarm', new THREE.BufferAttribute(warms, 1))
    return geo
  }, [])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: starVertex,
        fragmentShader: starFragment,
        uniforms: {
          uPixelRatio: { value: gl.getPixelRatio() },
          uTime: { value: 0 },
          uAnimate: { value: 1 },
          uColorCool: { value: new THREE.Color() },
          uColorWarm: { value: new THREE.Color() },
          uOpacity: { value: 0.9 },
        },
        transparent: true,
        depthWrite: false,
        toneMapped: false,
      }),
    [gl],
  )

  useEffect(() => {
    material.uniforms.uColorCool.value.set(look.dust)
    material.uniforms.uColorWarm.value.set(look.dustWarm)
    material.uniforms.uOpacity.value = look.dustOpacity
    material.uniforms.uAnimate.value = reduceMotion ? 0 : 1
    material.blending = theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [look, theme, material, reduceMotion])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame((state, delta) => {
    if (reduceMotion) return
    material.uniforms.uTime.value = state.clock.elapsedTime
    if (points.current) {
      const dt = Math.min(delta, 0.05)
      points.current.rotation.y += dt * 0.008
    }
  })

  return <points ref={points} geometry={geometry} material={material} raycast={() => null} />
}

// --- calibrated subtle orbital gimbal ring ------------------------------------------------------------------------

function markerAngle(code: string) {
  const lon = centroidOf(code)?.[1] ?? 0
  return Math.PI + (lon / 180) * Math.PI
}

const RING_TICKS = 72

function AstrolabeRing({ theme, selectedCode, reduceMotion }: { theme: ThemeMode; selectedCode: string; reduceMotion: boolean }) {
  const look = GLOBE_LOOK[theme]
  const camera = useThree(s => s.camera)
  const group = useRef<THREE.Group>(null)
  const marker = useRef<THREE.Group>(null)
  const angle = useRef(markerAngle(selectedCode))
  const target = useRef(angle.current)

  const { ringGeo, ticksGeo } = useMemo(() => {
    const pts: THREE.Vector3[] = []
    for (let i = 0; i < 120; i++) {
      const a = (i / 120) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0))
    }
    const tickPts: THREE.Vector3[] = []
    for (let i = 0; i < RING_TICKS; i++) {
      const a = (i * 2 * Math.PI) / RING_TICKS
      const major = i % 6 === 0
      const cardinal = i % 18 === 0
      const length = cardinal ? 0.1 : major ? 0.06 : 0.028
      const r1 = RING_RADIUS - length
      tickPts.push(new THREE.Vector3(Math.cos(a) * r1, Math.sin(a) * r1, 0), new THREE.Vector3(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0))
    }
    return {
      ringGeo: new THREE.BufferGeometry().setFromPoints(pts),
      ticksGeo: new THREE.BufferGeometry().setFromPoints(tickPts),
    }
  }, [])

  useEffect(() => () => { ringGeo.dispose(); ticksGeo.dispose() }, [ringGeo, ticksGeo])

  useEffect(() => {
    target.current = markerAngle(selectedCode)
  }, [selectedCode])

  useFrame((_, delta) => {
    if (!group.current) return
    group.current.quaternion.copy(camera.quaternion)
    const dt = Math.min(delta, 0.05)
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 7)
    let diff = target.current - angle.current
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    angle.current += diff * k
    if (marker.current) marker.current.rotation.z = angle.current
  })

  return (
    <group ref={group}>
      <lineLoop geometry={ringGeo} raycast={() => null}>
        <lineBasicMaterial color={look.ring} transparent opacity={theme === 'dark' ? 0.28 : 0.36} toneMapped={false} />
      </lineLoop>
      <lineSegments geometry={ticksGeo} raycast={() => null}>
        <lineBasicMaterial color={look.ringMuted} transparent opacity={theme === 'dark' ? 0.44 : 0.5} toneMapped={false} />
      </lineSegments>
      <group ref={marker} rotation={[0, 0, angle.current]}>
        <mesh position={[RING_RADIUS + 0.04, 0, 0]} raycast={() => null}>
          <circleGeometry args={[0.04, 16]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[RING_RADIUS - 0.075, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.14, 0.013]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}

// --- playing station 3D-to-screen projector (dirty-checked DOM writes, zero React re-renders) ---------------------

const _proj = new THREE.Vector3()
const _camDir = new THREE.Vector3()

function BeaconProjector({ code, onProject }: {
  code: string
  onProject: (x: number, y: number, opacity: number) => void
}) {
  const camera = useThree(s => s.camera)
  const size = useThree(s => s.size)
  const last = useRef({ x: -1, y: -1, o: -1 })
  const { position, normal } = useMemo(() => {
    const c = centroidOf(code)
    if (!c) return { position: null, normal: null }
    const pos = toVector(c[0], c[1], EARTH_RADIUS + 0.23)
    return { position: pos, normal: pos.clone().normalize() }
  }, [code])

  useEffect(() => () => {
    last.current = { x: -1, y: -1, o: -1 }
    onProject(0, 0, 0)
  }, [onProject])

  useFrame(() => {
    if (!position || !normal) return
    camera.updateMatrixWorld()
    _camDir.copy(camera.position).normalize()
    const facing = normal.dot(_camDir)
    const opacity = THREE.MathUtils.smoothstep(facing, 0.12, 0.32)
    let x = last.current.x
    let y = last.current.y
    if (opacity > 0.001) {
      _proj.copy(position).project(camera)
      x = (_proj.x * 0.5 + 0.5) * size.width
      y = (-_proj.y * 0.5 + 0.5) * size.height
    }
    if (Math.abs(x - last.current.x) > 0.25 || Math.abs(y - last.current.y) > 0.25 || Math.abs(opacity - last.current.o) > 0.01) {
      last.current = { x, y, o: opacity }
      onProject(x, y, opacity)
    }
  })

  return null
}

// --- luminous parabolic signal arc from previous country to new destination ---------------------------------------

function SignalArc({ from, to, color, onDone }: { from: LatLon; to: LatLon; color: string; onDone: () => void }) {
  const age = useRef(0)
  const done = useRef(false)
  const pulse = useRef<THREE.Mesh>(null)
  const glow = useRef<THREE.Mesh>(null)

  const { coords, geometry, material, line } = useMemo(() => {
    const a = toVector(...from, 1)
    const b = toVector(...to, 1)
    const angle = a.angleTo(b)
    const rotation = new THREE.Quaternion().setFromUnitVectors(a, b)
    const step = new THREE.Quaternion()
    const samples = 80
    const coords = new Float32Array((samples + 1) * 3)
    for (let i = 0; i <= samples; i++) {
      const t = i / samples
      const p = a.clone().applyQuaternion(step.identity().slerp(rotation, t)).multiplyScalar(EARTH_RADIUS + 0.03 + Math.sin(Math.PI * t) * Math.max(0.22, angle * 0.38))
      coords[i * 3] = p.x
      coords[i * 3 + 1] = p.y
      coords[i * 3 + 2] = p.z
    }
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.BufferAttribute(coords, 3))
    const material = new THREE.LineDashedMaterial({ color, dashSize: 0.08, gapSize: 0.04, transparent: true, opacity: 1, depthWrite: false, toneMapped: false })
    const line = new THREE.Line(geometry, material)
    line.computeLineDistances()
    return { coords, geometry, material, line }
  }, [from, to, color])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    age.current += dt
    const count = geometry.attributes.position.count
    const drawn = Math.min(1, age.current / 0.85)
    geometry.setDrawRange(0, Math.max(2, Math.floor(count * drawn)))
    material.opacity = age.current > 1.3 ? Math.max(0, 1 - (age.current - 1.3) / 0.75) : 0.98
    const samples = count - 1
    const f = Math.min(1, age.current / 0.9) * samples
    const i0 = Math.min(samples - 1, Math.floor(f))
    const frac = f - i0
    const o0 = i0 * 3
    const o1 = o0 + 3
    const px = coords[o0] + (coords[o1] - coords[o0]) * frac
    const py = coords[o0 + 1] + (coords[o1 + 1] - coords[o0 + 1]) * frac
    const pz = coords[o0 + 2] + (coords[o1 + 2] - coords[o0 + 2]) * frac
    if (pulse.current) {
      pulse.current.position.set(px, py, pz)
      ;(pulse.current.material as THREE.MeshBasicMaterial).opacity = material.opacity
    }
    if (glow.current) {
      glow.current.position.set(px, py, pz)
      ;(glow.current.material as THREE.MeshBasicMaterial).opacity = material.opacity * 0.38
    }
    if (age.current > 2.05 && !done.current) {
      done.current = true
      onDone()
    }
  })

  return (
    <>
      <primitive object={line} raycast={() => null} />
      <mesh ref={pulse} raycast={() => null}>
        <sphereGeometry args={[0.042, 10, 10]} />
        <meshBasicMaterial color={color} transparent toneMapped={false} />
      </mesh>
      <mesh ref={glow} raycast={() => null}>
        <sphereGeometry args={[0.1, 10, 10]} />
        <meshBasicMaterial color={color} transparent opacity={0.38} depthWrite={false} toneMapped={false} />
      </mesh>
    </>
  )
}

// --- camera rig with horizontal (desktop panel) & vertical (mobile sheet) smart centering -------------------------

const _cur = new THREE.Vector3()
const _rotation = new THREE.Quaternion()
const _step = new THREE.Quaternion()

function CameraRig({ focus, bottomInset, rightInset, reduceMotion, spin, compact, zoomCommand }: {
  focus: { latLon: LatLon; key: number }
  bottomInset: number
  rightInset: number
  reduceMotion: boolean
  spin: boolean
  compact: boolean
  zoomCommand: { seq: number; delta: number }
}) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera
  const size = useThree(s => s.size)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const flight = useRef<THREE.Vector3 | null>(null)
  const fitting = useRef(true)
  const fitDistance = useRef(6.8)
  const targetDistance = useRef<number | null>(null)
  const viewBottom = useRef(bottomInset)
  const viewRight = useRef(rightInset)

  useEffect(() => {
    const t = Math.tan((camera.fov * Math.PI) / 360)
    const visibleHeight = Math.max(size.height - bottomInset - (compact ? 64 : 152), 180)
    const visibleWidth = Math.max(size.width - rightInset - (compact ? 16 : 64), 240)
    const diameter = compact ? 4.85 : 5.15
    const byHeight = (diameter * size.height) / (visibleHeight * 2 * t)
    const byWidth = (diameter * size.width) / (visibleWidth * 2 * t * (size.width / size.height))
    fitDistance.current = Math.max(byHeight, byWidth, 5.15) * 1.03
    fitting.current = true
    targetDistance.current = null
    if (controls.current) controls.current.maxDistance = Math.max(10.5, fitDistance.current * 1.6)
  }, [camera, size.width, size.height, bottomInset, rightInset, compact])

  useEffect(() => {
    flight.current = toVector(...focus.latLon, 1)
    fitting.current = true
    targetDistance.current = null
  }, [focus])

  useEffect(() => {
    if (zoomCommand.seq === 0) return
    fitting.current = false
    const current = targetDistance.current ?? camera.position.length()
    const maxDist = Math.max(10.5, fitDistance.current * 1.6)
    targetDistance.current = THREE.MathUtils.clamp(current + zoomCommand.delta, 4.35, maxDist)
  }, [zoomCommand, camera])

  useEffect(() => () => camera.clearViewOffset(), [camera])

  useFrame((_, delta) => {
    const ctrl = controls.current
    if (!ctrl) return
    const dt = Math.min(delta, 0.05)
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 3.2)
    const kOffset = reduceMotion ? 1 : 1 - Math.exp(-dt * 7.5)

    const prevB = viewBottom.current
    const prevR = viewRight.current
    viewBottom.current += (bottomInset - viewBottom.current) * kOffset
    viewRight.current += (rightInset - viewRight.current) * kOffset
    if (Math.abs(bottomInset - viewBottom.current) < 0.3) viewBottom.current = bottomInset
    if (Math.abs(rightInset - viewRight.current) < 0.3) viewRight.current = rightInset
    if (prevB !== viewBottom.current || prevR !== viewRight.current || !camera.view?.enabled) {
      camera.setViewOffset(size.width, size.height, viewRight.current / 2, viewBottom.current / 2, size.width, size.height)
    }

    if (spin && !reduceMotion && !flight.current) {
      fitting.current = false
      _rotation.setFromAxisAngle(Y_AXIS, dt * 4.6)
      camera.position.applyQuaternion(_rotation)
    }

    const target = flight.current
    if (target) {
      _cur.copy(camera.position).normalize()
      if (_cur.angleTo(target) < 0.005) flight.current = null
      else {
        _rotation.setFromUnitVectors(_cur, target)
        camera.position.applyQuaternion(_step.identity().slerp(_rotation, k))
      }
    }
    if (fitting.current) {
      const distance = camera.position.length()
      const next = distance + (fitDistance.current - distance) * k
      camera.position.setLength(next)
      if (Math.abs(next - fitDistance.current) < 0.02) fitting.current = false
    } else if (targetDistance.current !== null) {
      const distance = camera.position.length()
      const next = distance + (targetDistance.current - distance) * kOffset
      camera.position.setLength(next)
      if (Math.abs(next - targetDistance.current) < 0.02) targetDistance.current = null
    }

    ctrl.rotateSpeed = THREE.MathUtils.clamp((camera.position.length() - EARTH_RADIUS) * 0.16, 0.25, 0.8)
  }, -2)

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={4.35}
      maxDistance={24}
      onStart={() => { flight.current = null; fitting.current = false; targetDistance.current = null }}
    />
  )
}

// --- scene --------------------------------------------------------------------------------------------------------

export type GlobeSceneProps = {
  theme: ThemeMode
  countries: Country[]
  selectedCode: string
  focusKey: number
  playing: { code: string; name: string; isPlaying: boolean } | null
  bottomInset: number
  rightInset: number
  reduceMotion: boolean
  compact: boolean
  spin: boolean
  zoomCommand: { seq: number; delta: number }
  onSelectCountry: (code: string) => void
  onHover: (code: string | null, x: number, y: number) => void
  onBeaconProject: (x: number, y: number, opacity: number) => void
}

export function GlobeScene({ theme, countries, selectedCode, focusKey, playing, bottomInset, rightInset, reduceMotion, compact, spin, zoomCommand, onSelectCountry, onHover, onBeaconProject }: GlobeSceneProps) {
  const earthRef = useRef<THREE.Mesh>(null)
  const lastHoverCheck = useRef(0)
  const hoverCodeRef = useRef<string | null>(null)
  const [hover, setHover] = useState<string | null>(null)
  const sun = useSunDirection()
  const { terrainTex, detailTex } = useBakedWorldTextures(compact)
  const look = GLOBE_LOOK[theme]

  const known = useMemo(() => new Set(countries.map(c => c.code)), [countries])
  const selectedLatLon = centroidOf(selectedCode)
  const focus = useMemo(() => ({ latLon: selectedLatLon ?? ([15, 100] as LatLon), key: focusKey }), [selectedLatLon, focusKey])

  const playingCode = playing?.code
  const beaconDir = useMemo(() => {
    const c = playingCode ? centroidOf(playingCode) : undefined
    return c ? new THREE.Vector3(...latLonToXYZ(c[0], c[1], 1)).normalize() : new THREE.Vector3(0, 1, 0)
  }, [playingCode])

  const codeAt = (point: THREE.Vector3) => {
    const [lat, lon] = xyzToLatLon(point.x, point.y, point.z)
    const hit = findCountryAt(lat, lon)
    if (hit && (known.size === 0 || known.has(hit))) return hit
    return nearestCountry(lat, lon, known, 3)
  }

  const handleHover = (e: ThreeEvent<PointerEvent>) => {
    if (e.type === 'pointerout' || e.pointerType === 'touch') {
      hoverCodeRef.current = null
      setHover(null)
      onHover(null, 0, 0)
      return
    }
    const now = e.timeStamp
    if (now - lastHoverCheck.current >= 32) {
      lastHoverCheck.current = now
      const code = codeAt(e.point)
      if (code !== hoverCodeRef.current) {
        hoverCodeRef.current = code
        setHover(code)
      }
    }
    onHover(hoverCodeRef.current, e.clientX, e.clientY)
  }

  const handlePick = (e: ThreeEvent<MouseEvent>) => {
    if (e.delta > 6) return
    const code = codeAt(e.point)
    if (!code) return
    e.stopPropagation()
    navigator.vibrate?.(8)
    onSelectCountry(code)
  }

  const [arc, setArc] = useState<{ id: number; from: LatLon; to: LatLon } | null>(null)
  const previous = useRef(selectedCode)
  useEffect(() => {
    const from = centroidOf(previous.current)
    const to = centroidOf(selectedCode)
    previous.current = selectedCode
    if (from && to && !reduceMotion && from !== to) setArc(a => ({ id: (a?.id ?? 0) + 1, from, to }))
  }, [selectedCode, reduceMotion])

  const pinLatLon = playingCode ? centroidOf(playingCode) : undefined

  return (
    <>
      <CameraRig
        focus={focus}
        bottomInset={bottomInset}
        rightInset={rightInset}
        reduceMotion={reduceMotion}
        spin={spin}
        compact={compact}
        zoomCommand={zoomCommand}
      />
      <StarField theme={theme} reduceMotion={reduceMotion} />
      <AtmosphereCorona theme={theme} sun={sun} />
      <Earth
        theme={theme}
        compact={compact}
        countries={countries}
        selected={selectedCode}
        hover={hover}
        sun={sun}
        terrainTex={terrainTex}
        detailTex={detailTex}
        beaconOn={Boolean(playing)}
        beaconPlaying={Boolean(playing?.isPlaying)}
        beaconDir={beaconDir}
        reduceMotion={reduceMotion}
        onPick={handlePick}
        onHover={handleHover}
        earthRef={earthRef}
      />
      <CloudLayer theme={theme} sun={sun} detailTex={detailTex} reduceMotion={reduceMotion} />
      <RadioPillarField countries={countries} selectedCode={selectedCode} theme={theme} />
      <AmbientRadioNetwork theme={theme} reduceMotion={reduceMotion} />
      <AstrolabeRing theme={theme} selectedCode={selectedCode} reduceMotion={reduceMotion} />
      {selectedLatLon && <SignalSpire latLon={selectedLatLon} color={look.pin} />}
      {playing && pinLatLon && <BeaconProjector code={playing.code} onProject={onBeaconProject} />}
      {arc && <SignalArc key={arc.id} from={arc.from} to={arc.to} color={look.pin} onDone={() => setArc(null)} />}
    </>
  )
}
