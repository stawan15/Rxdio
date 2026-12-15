import { type ComponentRef, useEffect, useMemo, useRef, useState } from 'react'
import { type ThreeEvent, useFrame, useThree } from '@react-three/fiber'
import { Html, OrbitControls } from '@react-three/drei'
import * as THREE from 'three'
import { BORDERS, centroidOf, findCountryAt, latLonToXYZ, nearestCountry, xyzToLatLon, type LatLon } from '../../lib/geo'
import { subsolarPoint } from '../../lib/sun'
import { GLOBE_LOOK, type ThemeMode } from '../../theme'
import type { Country } from '../../services/radioApi'
import { EqBars } from '../EqBars'
import { countryTones } from '../../lib/mapColors'
import { mapFragment, vertex } from './shaders'

const EARTH_RADIUS = 2
const RING_RADIUS = 2.34
const Y_AXIS = new THREE.Vector3(0, 1, 0)

const toVector = (lat: number, lon: number, radius: number) => new THREE.Vector3(...latLonToXYZ(lat, lon, radius))
const hasBorder = (code: string) => BORDERS.some(b => b.code === code)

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
      // a few rings (Russia, Fiji, Antarctica) jump between +180 and -180: unwrap them, then draw a copy one map-width over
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
          // skip edges along the ±180° seam where polygons were cut, so no stray meridian line appears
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

/** Grayscale tone map: ocean = 0, land tone 0..3 = 0.2 / 0.4 / 0.6 / 0.8. Shader turns it into engraved hatch. */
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

/** Country outlines as a white-on-transparent coverage mask. */
function paintBorders(ctx: CanvasRenderingContext2D, w: number, h: number) {
  ctx.clearRect(0, 0, w, h)
  ctx.strokeStyle = '#ffffff'
  ctx.lineJoin = 'round'
  ctx.lineCap = 'round'
  ctx.lineWidth = Math.max(1.3, w / 2900)
  for (const { code } of BORDERS) ctx.stroke(pathsFor(code, w, h).stroke)
}

/** RGB masks on black: R = selected fill, G = hover (fill 0.57 + stroke 1.0), B = selected outline. */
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
  ctx.lineWidth = Math.max(3, w / 1200)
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

// --- the sphere ----------------------------------------------------------------------------------------------------

type EarthProps = {
  theme: ThemeMode
  compact: boolean
  selected: string
  hover: string | null
  beaconOn: boolean
  beaconPlaying: boolean
  beaconDir: THREE.Vector3
  onPick: (e: ThreeEvent<MouseEvent>) => void
  onHover: (e: ThreeEvent<PointerEvent>) => void
  earthRef: React.RefObject<THREE.Mesh | null>
}

function Earth({ theme, compact, selected, hover, beaconOn, beaconPlaying, beaconDir, onPick, onHover, earthRef }: EarthProps) {
  const look = GLOBE_LOOK[theme]
  const width = compact ? 2048 : 4096
  const tone = useCanvasTexture(width)
  const border = useCanvasTexture(width)
  const highlight = useCanvasTexture(compact ? 1024 : 2048)
  const sun = useMemo(() => new THREE.Vector3(), [])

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
          uTone0: { value: new THREE.Color() },
          uTone1: { value: new THREE.Color() },
          uTone2: { value: new THREE.Color() },
          uTone3: { value: new THREE.Color() },
          uHatch0: { value: new THREE.Color() },
          uHatch1: { value: new THREE.Color() },
          uHatch2: { value: new THREE.Color() },
          uHatch3: { value: new THREE.Color() },
          uHatchAlpha: { value: 0.45 },
          uHatchScale: { value: 1 },
          uBorderColor: { value: new THREE.Color() },
          uGraticuleColor: { value: new THREE.Color() },
          uGraticuleAlpha: { value: 0.09 },
          uSelected: { value: new THREE.Color() },
          uOutline: { value: new THREE.Color() },
          uHover: { value: new THREE.Color() },
          uRim: { value: new THREE.Color() },
          uNight: { value: 0.6 },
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
    u.uTone0.value.set(look.tones[0])
    u.uTone1.value.set(look.tones[1])
    u.uTone2.value.set(look.tones[2])
    u.uTone3.value.set(look.tones[3])
    u.uHatch0.value.set(look.hatches[0])
    u.uHatch1.value.set(look.hatches[1])
    u.uHatch2.value.set(look.hatches[2])
    u.uHatch3.value.set(look.hatches[3])
    u.uHatchAlpha.value = look.hatchAlpha
    u.uHatchScale.value = compact ? 0.5 : 1
    u.uBorderColor.value.set(look.border)
    u.uGraticuleColor.value.set(look.graticule)
    u.uGraticuleAlpha.value = look.graticuleAlpha
    u.uSelected.value.set(look.selected)
    u.uOutline.value.set(look.outline)
    u.uHover.value.set(look.hover)
    u.uRim.value.set(look.rim)
    u.uNight.value = look.night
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

  // the night half follows real UTC time
  useEffect(() => {
    const update = () => sun.set(...latLonToXYZ(...subsolarPoint(), 1))
    update()
    const id = setInterval(update, 60_000)
    return () => clearInterval(id)
  }, [sun])

  useFrame(state => {
    if (beaconOn && beaconPlaying) material.uniforms.uTime.value = state.clock.elapsedTime
  })

  return (
    <mesh ref={earthRef} material={material} onClick={onPick} onPointerMove={onHover} onPointerOut={onHover}>
      <sphereGeometry args={[EARTH_RADIUS, 96, 96]} />
    </mesh>
  )
}

// --- the astrolabe bezel: a camera-facing tuning ring with degree ticks and a moving signal marker ----------------

function markerAngle(code: string) {
  const lon = centroidOf(code)?.[1] ?? 0
  return Math.PI + (lon / 180) * Math.PI
}

const RING_DEGREES = Array.from({ length: 12 }, (_, i) => i * 30)
const RING_LABEL_COLOR: Record<ThemeMode, string> = { dark: '#39e6ff', light: '#ff4d24' }

function AstrolabeRing({ theme, selectedCode, reduceMotion, compact }: { theme: ThemeMode; selectedCode: string; reduceMotion: boolean; compact: boolean }) {
  const look = GLOBE_LOOK[theme]
  const camera = useThree(s => s.camera)
  const group = useRef<THREE.Group>(null)
  const marker = useRef<THREE.Group>(null)
  const angle = useRef(markerAngle(selectedCode))
  const target = useRef(angle.current)

  const { ringGeo, innerGeo, sweepGeo, ticksGeo } = useMemo(() => {
    const circle = (radius: number) => {
      const pts: THREE.Vector3[] = []
      for (let i = 0; i < 192; i++) {
        const a = (i / 192) * Math.PI * 2
        pts.push(new THREE.Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0))
      }
      return new THREE.BufferGeometry().setFromPoints(pts)
    }
    const tickPts: THREE.Vector3[] = []
    for (let i = 0; i < 72; i++) {
      const a = (i * 5 * Math.PI) / 180
      const length = i % 9 === 0 ? 0.15 : i % 3 === 0 ? 0.09 : 0.045
      const r1 = RING_RADIUS - length
      tickPts.push(new THREE.Vector3(Math.cos(a) * r1, Math.sin(a) * r1, 0), new THREE.Vector3(Math.cos(a) * RING_RADIUS, Math.sin(a) * RING_RADIUS, 0))
    }
    return {
      ringGeo: circle(RING_RADIUS),
      innerGeo: circle(RING_RADIUS - 0.13),
      sweepGeo: circle(RING_RADIUS - 0.062),
      ticksGeo: new THREE.BufferGeometry().setFromPoints(tickPts),
    }
  }, [])

  const sweepLine = useMemo(() => {
    const material = new THREE.LineBasicMaterial({ color: look.pin, transparent: true, opacity: 0.9, toneMapped: false })
    return new THREE.Line(sweepGeo, material)
  }, [sweepGeo, look.pin])

  // degree numbers painted into one transparent texture on a plane facing the camera (cheaper than 12 DOM portals)
  const labelPlane = (RING_RADIUS + 0.34) * 2
  const labelTexture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = 1024
    const ctx = canvas.getContext('2d')
    if (!ctx) return null
    ctx.clearRect(0, 0, 1024, 1024)
    ctx.fillStyle = RING_LABEL_COLOR[theme]
    ctx.font = '600 15px "IBM Plex Mono", ui-monospace, monospace'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const radiusPx = ((RING_RADIUS + 0.19) / labelPlane) * 1024
    for (const d of RING_DEGREES) {
      const a = (d * Math.PI) / 180
      ctx.fillText(String(d).padStart(3, '0'), 512 + Math.cos(a) * radiusPx, 512 - Math.sin(a) * radiusPx)
    }
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    return texture
  }, [theme, labelPlane])

  useEffect(
    () => () => {
      ringGeo.dispose()
      innerGeo.dispose()
      sweepGeo.dispose()
      ticksGeo.dispose()
      ;(sweepLine.material as THREE.Material).dispose()
      labelTexture?.dispose()
    },
    [ringGeo, innerGeo, sweepGeo, ticksGeo, sweepLine, labelTexture],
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
    const count = sweepGeo.attributes.position.count
    const fraction = (((angle.current % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) / (Math.PI * 2)
    sweepGeo.setDrawRange(0, Math.max(2, Math.floor(count * fraction)))
  }) // priority 0: after the camera rig and controls, before R3F's automatic render

  return (
    <group ref={group}>
      <lineLoop geometry={ringGeo}>
        <lineBasicMaterial color={look.ring} transparent opacity={0.9} toneMapped={false} />
      </lineLoop>
      <lineLoop geometry={innerGeo}>
        <lineBasicMaterial color={look.ring} transparent opacity={0.35} toneMapped={false} />
      </lineLoop>
      <lineSegments geometry={ticksGeo}>
        <lineBasicMaterial color={look.ringMuted} transparent opacity={1} toneMapped={false} />
      </lineSegments>
      {/* longitude sweep arc from 000 to the selected marker */}
      <primitive object={sweepLine} />
      <group ref={marker} rotation={[0, 0, angle.current]}>
        <mesh position={[RING_RADIUS, 0, 0]}>
          <circleGeometry args={[0.06, 20]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[RING_RADIUS + 0.1, 0, 0]}>
          <planeGeometry args={[0.12, 0.02]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
        <mesh position={[RING_RADIUS - 0.1, 0, 0]}>
          <planeGeometry args={[0.1, 0.016]} />
          <meshBasicMaterial color={look.pin} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      </group>
      {!compact && labelTexture && (
        <mesh>
          <planeGeometry args={[labelPlane, labelPlane]} />
          <meshBasicMaterial map={labelTexture} transparent depthWrite={false} toneMapped={false} side={THREE.DoubleSide} />
        </mesh>
      )}
    </group>
  )
}

// --- the selected country when it has no outline in the border data (islands, microstates) -----------------------

function CentroidMark({ latLon, color }: { latLon: LatLon; color: string }) {
  const position = useMemo(() => toVector(...latLon, EARTH_RADIUS + 0.01), [latLon])
  return (
    <mesh position={position}>
      <sphereGeometry args={[0.038, 16, 16]} />
      <meshBasicMaterial color={color} toneMapped={false} />
    </mesh>
  )
}

// --- the playing station's label, pinned to its centroid with a short leader line ---------------------------------

function BeaconLabel({ code, name, isPlaying, color, earthRef }: {
  code: string
  name: string
  isPlaying: boolean
  color: string
  earthRef: React.RefObject<THREE.Mesh | null>
}) {
  const position = useMemo(() => {
    const c = centroidOf(code)
    return c ? toVector(c[0], c[1], EARTH_RADIUS + 0.01) : null
  }, [code])
  if (!position) return null
  return (
    <Html position={position} occlude={[earthRef as React.RefObject<THREE.Object3D>]} zIndexRange={[10, 0]} style={{ pointerEvents: 'none' }}>
      {/* Screen-space stem: stays upright and readable even when the camera flies straight at the station. */}
      <div className="flex flex-col items-center" style={{ transform: 'translate(-50%, calc(-100% - 8px))' }}>
        <div className="flex max-w-[260px] items-center gap-2.5 whitespace-nowrap rounded-lg border border-border bg-surface-raised px-3 py-2 shadow-panel">
          <EqBars playing={isPlaying} />
          <span className="truncate font-sans text-[0.84rem] font-semibold leading-tight text-foreground">{name}</span>
          <span className="font-mono text-[0.6rem] font-semibold uppercase tracking-[0.14em] text-foreground-muted">{code}</span>
        </div>
        <span aria-hidden="true" className="h-4 w-[2px]" style={{ background: color }} />
        <span aria-hidden="true" className="size-2 rounded-full" style={{ background: color }} />
      </div>
    </Html>
  )
}

// --- a dashed signal trace from the previous country to the new one, with a travelling packet -----------------------

function SignalArc({ from, to, color, onDone }: { from: LatLon; to: LatLon; color: string; onDone: () => void }) {
  const age = useRef(0)
  const done = useRef(false)
  const pulse = useRef<THREE.Mesh>(null)

  const { curve, geometry, material, line } = useMemo(() => {
    const a = toVector(...from, 1)
    const b = toVector(...to, 1)
    const angle = a.angleTo(b)
    const rotation = new THREE.Quaternion().setFromUnitVectors(a, b)
    const step = new THREE.Quaternion()
    const pts = Array.from({ length: 64 }, (_, i) => {
      const t = i / 63
      return a.clone().applyQuaternion(step.identity().slerp(rotation, t)).multiplyScalar(EARTH_RADIUS + 0.012 + Math.sin(Math.PI * t) * angle * 0.28)
    })
    const curve = new THREE.CatmullRomCurve3(pts)
    const geometry = new THREE.BufferGeometry().setFromPoints(curve.getPoints(140))
    const material = new THREE.LineDashedMaterial({ color, dashSize: 0.075, gapSize: 0.05, transparent: true, opacity: 1, depthWrite: false, toneMapped: false })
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
    const drawn = Math.min(1, age.current / 0.9)
    geometry.setDrawRange(0, Math.max(2, Math.floor(count * drawn)))
    material.opacity = age.current > 1.25 ? Math.max(0, 1 - (age.current - 1.25) / 0.75) : 1
    if (pulse.current) {
      pulse.current.position.copy(curve.getPointAt(Math.min(1, age.current / 0.95)))
      ;(pulse.current.material as THREE.MeshBasicMaterial).opacity = material.opacity
    }
    if (age.current > 2 && !done.current) {
      done.current = true
      onDone()
    }
  })

  return (
    <>
      <primitive object={line} />
      <mesh ref={pulse}>
        <sphereGeometry args={[0.036, 12, 12]} />
        <meshBasicMaterial color={color} transparent toneMapped={false} />
      </mesh>
    </>
  )
}

// --- camera -------------------------------------------------------------------------------------------------------

const _cur = new THREE.Vector3()
const _rotation = new THREE.Quaternion()
const _step = new THREE.Quaternion()

/** Orbit controls plus: fly-to, a fast scan spin, and fit-to-visible-area (above the bottom sheet). The globe never drifts on its own. */
function CameraRig({ focus, inset, reduceMotion, spin, compact }: { focus: { latLon: LatLon; key: number }; inset: number; reduceMotion: boolean; spin: boolean; compact: boolean }) {
  const camera = useThree(s => s.camera) as THREE.PerspectiveCamera
  const size = useThree(s => s.size)
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null)
  const flight = useRef<THREE.Vector3 | null>(null)
  const fitting = useRef(true)
  const fitDistance = useRef(7)
  const viewInset = useRef(inset)

  useEffect(() => {
    const t = Math.tan((camera.fov * Math.PI) / 360)
    const visibleHeight = Math.max(size.height - inset, 160)
    // desktop leaves room for the degree numbers outside the astrolabe ring; compact hides them
    const diameter = compact ? 4.85 : 5.25
    const byHeight = (diameter * size.height) / (visibleHeight * 2 * t)
    const byWidth = diameter / (2 * t * (size.width / size.height))
    fitDistance.current = Math.max(byHeight, byWidth, 5.1) * 1.03
    fitting.current = true
    if (controls.current) controls.current.maxDistance = Math.max(10, fitDistance.current * 1.5)
  }, [camera, size.width, size.height, inset, compact])

  useEffect(() => {
    flight.current = toVector(...focus.latLon, 1)
    fitting.current = true
  }, [focus])

  useEffect(() => () => camera.clearViewOffset(), [camera])

  useFrame((_, delta) => {
    const ctrl = controls.current
    if (!ctrl) return
    const dt = Math.min(delta, 0.05)
    const k = reduceMotion ? 1 : 1 - Math.exp(-dt * 3)

    // keep the globe centered in the area not covered by the sheet
    viewInset.current += (inset - viewInset.current) * (reduceMotion ? 1 : 1 - Math.exp(-dt * 8))
    if (Math.abs(inset - viewInset.current) < 0.3) viewInset.current = inset
    camera.setViewOffset(size.width, size.height, 0, viewInset.current / 2, size.width, size.height)

    // Scan spins the globe until a station (and its country) arrives, then the fly-to takes over
    if (spin && !reduceMotion && !flight.current) {
      fitting.current = false
      _rotation.setFromAxisAngle(Y_AXIS, dt * 4.4)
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
    }

    ctrl.rotateSpeed = THREE.MathUtils.clamp((camera.position.length() - EARTH_RADIUS) * 0.16, 0.25, 0.8)
  }, -2) // before drei's controls.update() so orientation is resolved in the same frame

  return (
    <OrbitControls
      ref={controls}
      enablePan={false}
      enableDamping
      dampingFactor={0.07}
      minDistance={4.4}
      maxDistance={24}
      onStart={() => { flight.current = null; fitting.current = false }}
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
  reduceMotion: boolean
  compact: boolean
  spin: boolean
  onSelectCountry: (code: string) => void
  onHover: (code: string | null, x: number, y: number) => void
}

export function GlobeScene({ theme, countries, selectedCode, focusKey, playing, bottomInset, reduceMotion, compact, spin, onSelectCountry, onHover }: GlobeSceneProps) {
  const earthRef = useRef<THREE.Mesh>(null)
  const [hover, setHover] = useState<string | null>(null)
  const pin = GLOBE_LOOK[theme].pin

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
    if (e.delta > 6) return // it was a drag
    const code = codeAt(e.point)
    if (!code) return
    e.stopPropagation()
    navigator.vibrate?.(8)
    onSelectCountry(code)
  }

  // a flying signal trace from the previous country to the new one
  const [arc, setArc] = useState<{ id: number; from: LatLon; to: LatLon } | null>(null)
  const previous = useRef(selectedCode)
  useEffect(() => {
    const from = centroidOf(previous.current)
    const to = centroidOf(selectedCode)
    previous.current = selectedCode
    if (from && to && !reduceMotion && from !== to) setArc(a => ({ id: (a?.id ?? 0) + 1, from, to }))
  }, [selectedCode, reduceMotion])

  const pinLatLon = playingCode ? centroidOf(playingCode) : undefined
  // the pin/leader uses the same ink as the shader beacon: contrast ink off-selection, flipped on-selection
  const look = GLOBE_LOOK[theme]
  const pinColor = playingCode === selectedCode ? look.beaconSelected : look.beacon

  return (
    <>
      <CameraRig focus={focus} inset={bottomInset} reduceMotion={reduceMotion} spin={spin} compact={compact} />
      <Earth
        theme={theme}
        compact={compact}
        selected={selectedCode}
        hover={hover}
        beaconOn={Boolean(playing)}
        beaconPlaying={Boolean(playing?.isPlaying)}
        beaconDir={beaconDir}
        onPick={handlePick}
        onHover={handleHover}
        earthRef={earthRef}
      />
      <AstrolabeRing theme={theme} selectedCode={selectedCode} reduceMotion={reduceMotion} compact={compact} />
      {selectedLatLon && !hasBorder(selectedCode) && <CentroidMark latLon={selectedLatLon} color={pin} />}
      {playing && pinLatLon && <BeaconLabel code={playing.code} name={playing.name} isPlaying={playing.isPlaying} color={pinColor} earthRef={earthRef} />}
      {arc && <SignalArc key={arc.id} from={arc.from} to={arc.to} color={pin} onDone={() => setArc(null)} />}
    </>
  )
}
