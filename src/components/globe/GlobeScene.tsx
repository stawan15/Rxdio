import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react'
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { BORDERS, centroidOf, findCountryAt, latLonToXYZ, nearestCountry, xyzToLatLon, type LatLon } from '../../lib/geo'
import { subsolarPoint } from '../../lib/sun'
import { GLOBE_LOOK, type ThemeMode } from '../../theme'
import type { Country } from '../../services/radioApi'
import { countryTones } from '../../lib/mapColors'
import { haloFragment, haloVertex, mapFragment, nodeFragment, nodeVertex, starFragment, starVertex, vertex } from './shaders'

const EARTH_RADIUS = 2
const RING_RADIUS = 2.28
const Y_AXIS = new THREE.Vector3(0, 1, 0)

const toVector = (lat: number, lon: number, radius: number) => new THREE.Vector3(...latLonToXYZ(lat, lon, radius))

// --- paths: one fill + stroke Path2D per country, cached per canvas width ----------------------------------------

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

// --- canvas masks: tone map (hatching), border coverage, selection/hover ------------------------------------------

function paintToneMap(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.fillStyle = '#000000'
  ctx.fillRect(0, 0, w, h)
  const tones = countryTones(4)
  for (const { code } of BORDERS) {
    const level = 51 * ((tones.get(code) ?? 0) + 1)
    ctx.fillStyle = `rgb(${level}, ${level}, ${level})`
    ctx.fill(pathsFor(code, w, h).fill)
  }
}

function paintBorders(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = '#ffffff'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.3, w / 2900)
  for (const { code } of BORDERS) ctx.stroke(pathsFor(code, w, h).stroke)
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
    ctx.lineWidth = Math.max(2.2, w / 1700)
    ctx.stroke(stroke)
  }

  const { fill, stroke } = pathsFor(selected, w, h)
  ctx.fillStyle = 'rgb(255, 0, 0)'
  ctx.fill(fill)
  ctx.strokeStyle = 'rgb(0, 0, 255)'
  ctx.lineWidth = Math.max(2.4, w / 1400)
  ctx.stroke(stroke)
}

function useCanvasTexture(width: number, srgb = false) {
  const gl = useThree(s => s.gl)
  const size = Math.min(width, gl.capabilities.maxTextureSize)
  const layer = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = size
    canvas.height = size / 2
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace
    texture.anisotropy = Math.min(8, gl.capabilities.getMaxAnisotropy())
    return { canvas, texture, w: canvas.width, h: canvas.height }
  }, [gl, size, srgb])
  useEffect(() => () => layer.texture.dispose(), [layer])
  return layer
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

// --- the sphere ----------------------------------------------------------------------------------------------------

type EarthProps = {
  theme: ThemeMode
  compact: boolean
  selected: string
  hover: string | null
  sun: THREE.Vector3
  beaconOn: boolean
  beaconPlaying: boolean
  beaconDir: THREE.Vector3
  onPick: (e: ThreeEvent<MouseEvent>) => void
  onHover: (e: ThreeEvent<PointerEvent>) => void
  earthRef: React.RefObject<THREE.Mesh | null>
}

function Earth({ theme, compact, selected, hover, sun, beaconOn, beaconPlaying, beaconDir, onPick, onHover, earthRef }: EarthProps) {
  const look = GLOBE_LOOK[theme]
  const width = compact ? 2048 : 4096
  const tone = useCanvasTexture(width)
  const border = useCanvasTexture(width)
  const highlight = useCanvasTexture(compact ? 1024 : 2048)

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: vertex,
        fragmentShader: mapFragment,
        uniforms: {
          uToneMap: { value: tone.texture },
          uBorderMap: { value: border.texture },
          uHighlight: { value: highlight.texture },
          uOcean: { value: new THREE.Color() },
          uOceanDeep: { value: new THREE.Color() },
          uTone0: { value: new THREE.Color() },
          uTone1: { value: new THREE.Color() },
          uTone2: { value: new THREE.Color() },
          uTone3: { value: new THREE.Color() },
          uHatchColor: { value: new THREE.Color() },
          uHatchAlpha: { value: 0.16 },
          uHatchScale: { value: 1 },
          uBorderColor: { value: new THREE.Color() },
          uCoastGlow: { value: new THREE.Color() },
          uGraticuleColor: { value: new THREE.Color() },
          uGraticuleAlpha: { value: 0.085 },
          uSelected: { value: new THREE.Color() },
          uOutline: { value: new THREE.Color() },
          uHover: { value: new THREE.Color() },
          uRim: { value: new THREE.Color() },
          uAtmoColor: { value: new THREE.Color() },
          uAtmoStrength: { value: 0.36 },
          uNight: { value: 0.56 },
          uTwilight: { value: new THREE.Color() },
          uTwilightStrength: { value: 0.24 },
          uOceanSpec: { value: new THREE.Color() },
          uOceanSpecStrength: { value: 0.14 },
          uSun: { value: sun },
          uBeaconDir: { value: new THREE.Vector3(0, 1, 0) },
          uBeaconColor: { value: new THREE.Color() },
          uBeaconSelected: { value: new THREE.Color() },
          uBeaconOn: { value: 0 },
          uBeaconPlaying: { value: 0 },
          uTime: { value: 0 },
        },
      }),
    [tone.texture, border.texture, highlight.texture, sun],
  )

  useEffect(() => () => material.dispose(), [material])

  useEffect(() => {
    material.uniforms.uToneMap.value = tone.texture
    material.uniforms.uBorderMap.value = border.texture
    material.uniforms.uHighlight.value = highlight.texture
  }, [material, tone.texture, border.texture, highlight.texture])

  useEffect(() => {
    const u = material.uniforms
    u.uOcean.value.set(look.ocean)
    u.uOceanDeep.value.set(look.oceanDeep)
    u.uTone0.value.set(look.tones[0])
    u.uTone1.value.set(look.tones[1])
    u.uTone2.value.set(look.tones[2])
    u.uTone3.value.set(look.tones[3])
    u.uHatchColor.value.set(look.hatch)
    u.uHatchAlpha.value = look.hatchAlpha
    u.uHatchScale.value = compact ? 0.5 : 1
    u.uBorderColor.value.set(look.border)
    u.uCoastGlow.value.set(look.coastGlow)
    u.uGraticuleColor.value.set(look.graticule)
    u.uGraticuleAlpha.value = look.graticuleAlpha
    u.uSelected.value.set(look.selected)
    u.uOutline.value.set(look.outline)
    u.uHover.value.set(look.hover)
    u.uRim.value.set(look.rim)
    u.uAtmoColor.value.set(look.atmosphere)
    u.uAtmoStrength.value = look.atmosphereStrength
    u.uNight.value = look.night
    u.uTwilight.value.set(look.twilight)
    u.uTwilightStrength.value = look.twilightStrength
    u.uOceanSpec.value.set(look.oceanSpec)
    u.uOceanSpecStrength.value = look.oceanSpecStrength
    u.uBeaconColor.value.set(look.beacon)
    u.uBeaconSelected.value.set(look.beaconSelected)
  }, [look, material, compact])

  useEffect(() => {
    const u = material.uniforms
    u.uBeaconDir.value.copy(beaconDir)
    u.uBeaconOn.value = beaconOn ? 1 : 0
    u.uBeaconPlaying.value = beaconPlaying ? 1 : 0
  }, [material, beaconDir, beaconOn, beaconPlaying])

  useEffect(() => {
    const ctx = tone.canvas.getContext('2d')
    if (!ctx) return
    paintToneMap(ctx, tone.w, tone.h)
    tone.texture.needsUpdate = true
  }, [tone])

  useEffect(() => {
    const ctx = border.canvas.getContext('2d')
    if (!ctx) return
    paintBorders(ctx, border.w, border.h)
    border.texture.needsUpdate = true
  }, [border])

  useEffect(() => {
    const ctx = highlight.canvas.getContext('2d')
    if (!ctx) return
    paintHighlight(ctx, highlight.w, highlight.h, selected, hover)
    highlight.texture.needsUpdate = true
  }, [highlight, selected, hover])

  useFrame(state => {
    if (beaconOn && beaconPlaying) material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh ref={earthRef} material={material} onClick={onPick} onPointerMove={onHover} onPointerOut={onHover}>
      <sphereGeometry args={[EARTH_RADIUS, 96, 96]} />
    </mesh>
  )
}

// --- live world radio constellation: luminous nodes for every broadcasting country ---------------------------------

function RadioConstellation({ countries, theme, sun, reduceMotion }: { countries: Country[]; theme: ThemeMode; sun: THREE.Vector3; reduceMotion: boolean }) {
  const look = GLOBE_LOOK[theme]
  const gl = useThree(s => s.gl)

  const geometry = useMemo(() => {
    const valid = countries
      .map(c => ({ code: c.code, count: c.stationcount, latLon: centroidOf(c.code) }))
      .filter((c): c is { code: string; count: number; latLon: LatLon } => Boolean(c.latLon))

    const positions = new Float32Array(valid.length * 3)
    const weights = new Float32Array(valid.length)
    const phases = new Float32Array(valid.length)
    const maxLog = Math.log10(Math.max(10, ...valid.map(v => v.count)) + 1)

    valid.forEach((item, i) => {
      const [x, y, z] = latLonToXYZ(item.latLon[0], item.latLon[1], EARTH_RADIUS + 0.016)
      positions[i * 3] = x
      positions[i * 3 + 1] = y
      positions[i * 3 + 2] = z
      weights[i] = Math.min(1, Math.log10(item.count + 1) / maxLog)
      phases[i] = (item.code.charCodeAt(0) * 1.37 + item.code.charCodeAt(1) * 2.91) % (Math.PI * 2)
    })

    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aWeight', new THREE.BufferAttribute(weights, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    return geo
  }, [countries])

  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: nodeVertex,
        fragmentShader: nodeFragment,
        uniforms: {
          uPixelRatio: { value: gl.getPixelRatio() },
          uTime: { value: 0 },
          uAnimate: { value: 1 },
          uSun: { value: sun },
          uDayColor: { value: new THREE.Color() },
          uNightColor: { value: new THREE.Color() },
          uOpacity: { value: 0.9 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: true,
        toneMapped: false,
      }),
    [gl, sun],
  )

  useEffect(() => {
    material.uniforms.uDayColor.value.set(look.nodeDay)
    material.uniforms.uNightColor.value.set(look.nodeNight)
    material.uniforms.uOpacity.value = theme === 'dark' ? 0.92 : 0.65
    material.uniforms.uAnimate.value = reduceMotion ? 0 : 1
    material.blending = theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [look, theme, material, reduceMotion])

  useEffect(() => () => { geometry.dispose(); material.dispose() }, [geometry, material])

  useFrame(state => {
    material.uniforms.uPixelRatio.value = gl.getPixelRatio()
    if (!reduceMotion) material.uniforms.uTime.value = state.clock.elapsedTime
  })

  if (countries.length === 0) return null
  return <points geometry={geometry} material={material} raycast={() => null} renderOrder={2} />
}

// --- selected country 3D signal spire -----------------------------------------------------------------------------

function SignalSpire({ latLon, color }: { latLon: LatLon; color: string }) {
  const { lineGeo, tipPos, ringTransform } = useMemo(() => {
    const base = toVector(...latLon, EARTH_RADIUS + 0.005)
    const tip = toVector(...latLon, EARTH_RADIUS + 0.16)
    const lineGeo = new THREE.BufferGeometry().setFromPoints([base, tip])
    const normal = base.clone().normalize()
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), normal)
    const ringPos = toVector(...latLon, EARTH_RADIUS + 0.01)
    return { lineGeo, tipPos: tip, ringTransform: { position: ringPos, quaternion: quat } }
  }, [latLon])

  useEffect(() => () => lineGeo.dispose(), [lineGeo])

  const lineObj = useMemo(
    () => new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9, toneMapped: false })),
    [lineGeo, color],
  )
  useEffect(() => () => { (lineObj.material as THREE.Material).dispose() }, [lineObj])

  return (
    <group>
      <primitive object={lineObj} raycast={() => null} />
      <mesh position={tipPos} raycast={() => null}>
        <sphereGeometry args={[0.026, 14, 14]} />
        <meshBasicMaterial color={color} toneMapped={false} />
      </mesh>
      <mesh position={ringTransform.position} quaternion={ringTransform.quaternion} raycast={() => null}>
        <ringGeometry args={[0.032, 0.048, 24]} />
        <meshBasicMaterial color={color} transparent opacity={0.75} side={THREE.DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  )
}

// --- atmospheric limb corona + soft twinkling starfield -----------------------------------------------------------

function Halo({ theme, sun }: { theme: ThemeMode; sun: THREE.Vector3 }) {
  const look = GLOBE_LOOK[theme]
  const material = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: haloVertex,
        fragmentShader: haloFragment,
        uniforms: {
          uColor: { value: new THREE.Color() },
          uSunColor: { value: new THREE.Color() },
          uSun: { value: sun },
          uStrength: { value: 0 },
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
    material.uniforms.uColor.value.set(look.halo)
    material.uniforms.uSunColor.value.set(look.twilight)
    material.uniforms.uStrength.value = look.haloStrength
    material.blending = theme === 'dark' ? THREE.AdditiveBlending : THREE.NormalBlending
    material.needsUpdate = true
  }, [look, theme, material])

  useEffect(() => () => material.dispose(), [material])

  return (
    <mesh material={material} scale={1.13} renderOrder={-1} raycast={() => null}>
      <sphereGeometry args={[EARTH_RADIUS, 64, 64]} />
    </mesh>
  )
}

function StarField({ theme, reduceMotion }: { theme: ThemeMode; reduceMotion: boolean }) {
  const look = GLOBE_LOOK[theme]
  const gl = useThree(s => s.gl)
  const points = useRef<THREE.Points>(null)

  const geometry = useMemo(() => {
    const count = 420
    const positions = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    const warms = new Float32Array(count)
    let seed = 2026
    const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
    for (let i = 0; i < count; i++) {
      const radius = 16 + rand() * 24
      const theta = rand() * Math.PI * 2
      const y = rand() * 2 - 1
      const ring = Math.sqrt(1 - y * y)
      positions[i * 3] = radius * ring * Math.cos(theta)
      positions[i * 3 + 1] = radius * y
      positions[i * 3 + 2] = radius * ring * Math.sin(theta)
      sizes[i] = 1.6 + rand() ** 2.4 * 5.2
      phases[i] = rand() * Math.PI * 2
      warms[i] = rand() > 0.7 ? 1 : rand() * 0.35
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
          uOpacity: { value: 0.85 },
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
    material.uniforms.uPixelRatio.value = gl.getPixelRatio()
    if (reduceMotion) return
    material.uniforms.uTime.value = state.clock.elapsedTime
    if (points.current) {
      const dt = Math.min(delta, 0.05)
      points.current.rotation.y += dt * 0.012
      points.current.rotation.x += dt * 0.0025
    }
  })

  return <points ref={points} geometry={geometry} material={material} raycast={() => null} />
}

// --- tilted equatorial orbit ring for 3D parallax depth ------------------------------------------------------------

function EquatorialOrbit({ theme }: { theme: ThemeMode }) {
  const look = GLOBE_LOOK[theme]
  const geo = useMemo(() => {
    const pts: THREE.Vector3[] = []
    const r = EARTH_RADIUS * 1.18
    for (let i = 0; i < 140; i++) {
      const a = (i / 140) * Math.PI * 2
      pts.push(new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r))
    }
    return new THREE.BufferGeometry().setFromPoints(pts)
  }, [])
  useEffect(() => () => geo.dispose(), [geo])

  return (
    <group rotation={[0.41, 0, 0.14]}>
      <lineLoop geometry={geo} raycast={() => null}>
        <lineBasicMaterial color={look.ring} transparent opacity={theme === 'dark' ? 0.22 : 0.28} toneMapped={false} />
      </lineLoop>
    </group>
  )
}

// --- calibrated astrolabe bezel: camera-facing tuning ring with 72 ticks & longitude vernier ----------------------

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

  const { ringGeo, outerRingGeo, ticksGeo } = useMemo(() => {
    const makeCircle = (r: number) => {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i < 180; i++) {
        const a = (i / 180) * Math.PI * 2
        pts.push(new THREE.Vector3(Math.cos(a) * r, Math.sin(a) * r, 0))
      }
      return new THREE.BufferGeometry().setFromPoints(pts)
    }
    const tickPts: THREE.Vector3[] = []
    for (let i = 0; i < RING_TICKS; i++) {
      const a = (i * 2 * Math.PI) / RING_TICKS
      const major = i % 6 === 0
      const cardinal = i % 18 === 0
      const length = cardinal ? 0.12 : major ? 0.075 : 0.036
      const r1 = RING_RADIUS - length
      tickPts.push(new THREE.Vector3(Math.cos(a) * r1, Math.sin(a) * r1, 0), new THREE.Vector3(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0))
    }
    return {
      ringGeo: makeCircle(RING_RADIUS),
      outerRingGeo: makeCircle(RING_RADIUS + 0.055),
      ticksGeo: new THREE.BufferGeometry().setFromPoints(tickPts),
    }
  }, [])

  useEffect(
    () => () => {
      ringGeo.dispose()
      outerRingGeo.dispose()
      ticksGeo.dispose()
    },
    [ringGeo, outerRingGeo, ticksGeo],
  )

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
        <lineBasicMaterial color={look.ring} transparent opacity={theme === 'dark' ? 0.44 : 0.5} toneMapped={false} />
      </lineLoop>
      <lineLoop geometry={outerRingGeo} raycast={() => null}>
        <lineBasicMaterial color={look.ring} transparent opacity={theme === 'dark' ? 0.14 : 0.2} toneMapped={false} />
      </lineLoop>
      <lineSegments geometry={ticksGeo} raycast={() => null}>
        <lineBasicMaterial color={look.ringMuted} transparent opacity={theme === 'dark' ? 0.58 : 0.65} toneMapped={false} />
      </lineSegments>
      <group ref={marker} rotation={[0, 0, angle.current]}>
        <mesh position={[RING_RADIUS + 0.055, 0, 0]} raycast={() => null}>
          <circleGeometry args={[0.044, 24]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[RING_RADIUS - 0.08, 0, 0]} raycast={() => null}>
          <planeGeometry args={[0.16, 0.014]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
    </group>
  )
}

// --- playing station 3D-to-screen projector (native DOM, zero React re-renders per frame) --------------------------

const _proj = new THREE.Vector3()
const _camDir = new THREE.Vector3()

function BeaconProjector({ code, onProject }: {
  code: string
  onProject: (x: number, y: number, opacity: number) => void
}) {
  const camera = useThree(s => s.camera)
  const size = useThree(s => s.size)
  const { position, normal } = useMemo(() => {
    const c = centroidOf(code)
    if (!c) return { position: null, normal: null }
    const pos = toVector(c[0], c[1], EARTH_RADIUS + 0.17)
    return { position: pos, normal: pos.clone().normalize() }
  }, [code])

  useEffect(() => () => onProject(0, 0, 0), [onProject])

  useFrame(() => {
    if (!position || !normal) { onProject(0, 0, 0); return }
    camera.updateMatrixWorld()
    _camDir.copy(camera.position).normalize()
    const facing = normal.dot(_camDir)
    const opacity = THREE.MathUtils.smoothstep(facing, 0.12, 0.32)
    if (opacity <= 0.001) { onProject(0, 0, 0); return }
    _proj.copy(position).project(camera)
    const x = (_proj.x * 0.5 + 0.5) * size.width
    const y = (-_proj.y * 0.5 + 0.5) * size.height
    onProject(x, y, opacity)
  })

  return null
}

// --- luminous parabolic signal arc from previous country to new destination ---------------------------------------

function SignalArc({ from, to, color, onDone }: { from: LatLon; to: LatLon; color: string; onDone: () => void }) {
  const age = useRef(0)
  const done = useRef(false)
  const pulse = useRef<THREE.Mesh>(null)
  const glow = useRef<THREE.Mesh>(null)

  const { curve, geometry, material, line } = useMemo(() => {
    const a = toVector(...from, 1)
    const b = toVector(...to, 1)
    const angle = a.angleTo(b)
    const rotation = new THREE.Quaternion().setFromUnitVectors(a, b)
    const step = new THREE.Quaternion()
    const pts = Array.from({ length: 72 }, (_, i) => {
      const t = i / 71
      return a.clone().applyQuaternion(step.identity().slerp(rotation, t)).multiplyScalar(EARTH_RADIUS + 0.016 + Math.sin(Math.PI * t) * Math.max(0.18, angle * 0.34))
    })
    const curve = new THREE.CatmullRomCurve3(pts)
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(160))
    const material = new THREE.LineDashedMaterial({ color, dashSize: 0.08, gapSize: 0.04, transparent: true, opacity: 1, depthWrite: false, toneMapped: false })
    const line = new THREE.Line(geometry, material)
    line.computeLineDistances()
    return { curve, geometry, material, line }
  }, [from, to, color])

  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.05)
    age.current += dt
    const count = geometry.attributes.position.count
    const drawn = Math.min(1, age.current / 0.85)
    geometry.setDrawRange(0, Math.max(2, Math.floor(count * drawn)))
    material.opacity = age.current > 1.3 ? Math.max(0, 1 - (age.current - 1.3) / 0.75) : 0.95
    const pos = curve.getPointAt(Math.min(1, age.current / 0.9))
    if (pulse.current) {
      pulse.current.position.copy(pos)
      ;(pulse.current.material as THREE.MeshBasicMaterial).opacity = material.opacity
    }
    if (glow.current) {
      glow.current.position.copy(pos)
      ;(glow.current.material as THREE.MeshBasicMaterial).opacity = material.opacity * 0.35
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
        <sphereGeometry args={[0.038, 12, 12]} />
        <meshBasicMaterial color={color} transparent toneMapped={false} />
      </mesh>
      <mesh ref={glow} raycast={() => null}>
        <sphereGeometry args={[0.09, 12, 12]} />
        <meshBasicMaterial color={color} transparent opacity={0.35} depthWrite={false} toneMapped={false} />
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
    const visibleHeight = Math.max(size.height - bottomInset - (compact ? 64 : 156), 180)
    const visibleWidth = Math.max(size.width - rightInset - (compact ? 16 : 64), 240)
    const diameter = compact ? 4.75 : 5.05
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

    viewBottom.current += (bottomInset - viewBottom.current) * kOffset
    viewRight.current += (rightInset - viewRight.current) * kOffset
    if (Math.abs(bottomInset - viewBottom.current) < 0.3) viewBottom.current = bottomInset
    if (Math.abs(rightInset - viewRight.current) < 0.3) viewRight.current = rightInset
    camera.setViewOffset(size.width, size.height, viewRight.current / 2, viewBottom.current / 2, size.width, size.height)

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
  const [hover, setHover] = useState<string | null>(null)
  const sun = useSunDirection()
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
    if (e.type === 'pointerout' || e.pointerType === 'touch') { setHover(null); onHover(null, 0, 0); return }
    const code = codeAt(e.point)
    setHover(prev => (prev === code ? prev : code))
    onHover(code, e.clientX, e.clientY)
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
      <Halo theme={theme} sun={sun} />
      <EquatorialOrbit theme={theme} />
      <Earth
        theme={theme}
        compact={compact}
        selected={selectedCode}
        hover={hover}
        sun={sun}
        beaconOn={Boolean(playing)}
        beaconPlaying={Boolean(playing?.isPlaying)}
        beaconDir={beaconDir}
        onPick={handlePick}
        onHover={handleHover}
        earthRef={earthRef}
      />
      <RadioConstellation countries={countries} theme={theme} sun={sun} reduceMotion={reduceMotion} />
      <AstrolabeRing theme={theme} selectedCode={selectedCode} reduceMotion={reduceMotion} />
      {selectedLatLon && <SignalSpire latLon={selectedLatLon} color={look.pin} />}
      {playing && pinLatLon && <BeaconProjector code={playing.code} onProject={onBeaconProject} />}
      {arc && <SignalArc key={arc.id} from={arc.from} to={arc.to} color={look.pin} onDone={() => setArc(null)} />}
    </>
  )
}
