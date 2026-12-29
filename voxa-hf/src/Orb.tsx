import { useEffect, useRef, type MutableRefObject } from 'react'

type Energy = MutableRefObject<number>
const { sin, cos, PI } = Math
function orb(ctx: CanvasRenderingContext2D, t: number, energy: number) {
  // Work in a 400-unit square with the glass surface at radius 157.
  const c = ctx
  const size = c.canvas.width
  c.setTransform(size / 400, 0, 0, size / 400, size / 2, size / 2)
  c.clearRect(-200, -200, 400, 400)
  c.save()
  c.scale(1 + energy * 0.037, 1 + energy * 0.037)
  c.rotate(0.055 * sin(t * 0.84))
  const stops = (g: CanvasGradient, colors: string[]) => {
    colors.forEach((s, i) => g.addColorStop(i / (colors.length - 1), s))
    return g
  }
  const linear = (x: number, y: number, x2: number, y2: number, ...colors: string[]) =>
    stops(c.createLinearGradient(x, y, x2, y2), colors)
  const glow = (x: number, y: number, r: number, color: string) => {
    c.fillStyle = stops(c.createRadialGradient(x, y, 0, x, y, r), [color, color.slice(0, 7) + '00'])
    c.fillRect(-185, -185, 370, 370)
  }
  const r = 155
  const circle = () => {
    c.beginPath()
    c.arc(0, 0, r, 0, PI * 2)
    c.closePath()
  }
  circle()
  c.clip()
  c.fillStyle = linear(-78, -142, 63, 142, '#71cfff', '#9691ff', '#6738fa', '#5415dd', '#b867ff')
  c.fillRect(-160, -160, 320, 320)
  glow(-86, -77, 127, '#37ebff')
  glow(59, -104, 130, '#feb9ff')
  glow(70, 56, 120, '#ff6eda')
  glow(-80, 51, 110, '#100bbf')
  const a = sin(t) * 10 + energy * 30,
    b = cos(t * 1.3) * 12
  function silk(
    rotation: number,
    y: number,
    lift: number,
    drop: number,
    offset: number,
    width: number,
    fill: CanvasGradient,
    light: string,
    alpha: number,
  ) {
    c.save()
    c.rotate(rotation)
    const ribbon = (p: number) => {
      const q = p * width
      c.beginPath()
      c.moveTo(-196, y + q * 0.36)
      c.bezierCurveTo(-100, y + lift - q * 0.46, -33 + offset, y + lift + q * 1.35, 13 + offset, y + q * 0.63)
      c.bezierCurveTo(64 + offset, y + drop, 123, y + drop + q * 0.66, 201, y + q * 0.45)
    }
    ribbon(0)
    c.lineTo(190, 260)
    c.lineTo(-196, 260)
    c.closePath()
    c.globalAlpha = alpha
    c.fillStyle = fill
    c.fill()
    c.strokeStyle = light
    for (let i = 0; i <= 36; i++) {
      const p = i / 36
      ribbon(p * p)
      c.lineWidth = i === 0 ? 1.1 : 0.5
      c.globalAlpha = alpha * (i === 0 ? 0.48 : 0.16) * (1 - p * 0.6)
      c.stroke()
    }
    c.restore()
  }
  silk(
    -0.37,
    -49,
    70 + b,
    -100 + a,
    0,
    84,
    linear(-30, -120, 12, 56, '#fff6ff', '#6da6ff', '#792dff40'),
    '#ffffff',
    0.86,
  )
  silk(
    0.46,
    -58,
    -80 + a,
    80 + b,
    -18,
    80,
    linear(0, -123, 10, 12, '#78faff', '#5468ff', '#a263ff00'),
    '#ffffff',
    0.8,
  )
  silk(
    -0.7,
    -25,
    -85 + b,
    93 - a,
    2,
    83,
    linear(-125, -16, 130, 30, '#42e3ff', '#385bff', '#4624df', '#e464ffdd'),
    '#abeaff',
    0.88,
  )
  glow(55, -88, 110, '#ffa7fcba')
  silk(
    -0.28,
    -2,
    84 + a,
    -63 + b,
    -24,
    102,
    linear(-151, -16, 145, 32, '#3912ea', '#4221e4', '#7634f8', '#fa7bff'),
    '#e7d4ff',
    0.91,
  )
  silk(
    0.24,
    12,
    109 - a,
    -99 - b,
    0,
    76,
    linear(-140, 0, 149, 0, '#6defff', '#497aff', '#865aff', '#f89bff', '#ffddff'),
    '#ffffff',
    0.88,
  )
  silk(
    0.23,
    32,
    105 - a,
    -106 - b,
    2,
    92,
    linear(-120, -40, 124, 59, '#4839fa', '#461ad8', '#8425eb', '#e98cff'),
    '#ffcdff',
    0.9,
  )
  silk(
    -0.38,
    56,
    -96 - b,
    90 - a,
    3,
    100,
    linear(-130, 38, 105, 92, '#5fcaff', '#634aff', '#6325f8', '#e381ff'),
    '#cfcaff',
    0.7,
  )
  glow(-70, 104, 95, '#392aff')
  glow(-111, -20, 89, '#52ecffb0')
  glow(106, 57, 86, '#ff9ceeb0')
  glow(-41, -104, 92, '#cbeaffaa')
  // Internal reflection, Fresnel rim and two softbox highlights.
  c.fillStyle = stops(c.createRadialGradient(0, 0, 105, 0, 0, 156), [
    '#ffffff00',
    '#c5e4ff09',
    '#d4e8ff36',
    '#f9efff88',
    '#d9cdff56',
    '#ffffffe0',
  ])
  c.fillRect(-158, -158, 316, 316)
  c.lineWidth = 2.4
  c.strokeStyle = linear(
    -121,
    -120,
    120,
    104,
    '#ffffffef',
    '#8ffbfc44',
    '#ffffffb0',
    '#ffcaff24',
    '#fff6ffe0',
  )
  circle()
  c.stroke()
  c.rotate(-0.62)
  c.beginPath()
  c.ellipse(0, -116, 88, 31, 0, 0, PI * 2)
  c.fillStyle = linear(0, -148, 0, -85, '#ffffffb3', '#ffffff17', '#ffffff00')
  c.fill()
  c.beginPath()
  c.arc(0, 0, 149, -2.05, -0.67)
  c.strokeStyle = linear(-76, -154, 104, -126, '#ffffff00', '#fffffff0', '#ffffff00')
  c.lineWidth = 2.2
  c.stroke()
  c.beginPath()
  c.arc(0, 0, 144, 0.7, 2.95)
  c.strokeStyle = linear(-144, 98, 125, 51, '#ffffff00', '#d6eeffc9', '#ffffff00')
  c.lineWidth = 1.8
  c.stroke()
  c.restore()
}

function waves(c: CanvasRenderingContext2D, w: number, h: number, t: number, e: number) {
  c.clearRect(0, 0, w, h)
  const gradient = c.createLinearGradient(0, 0, w, 0)
  ;['#9982fd00', '#8795fd', '#7677ff', '#ae75f9', '#ef8dec', '#ae7bfc', '#a992ff00'].forEach((color, i) =>
    gradient.addColorStop(i / 6, color),
  )
  c.strokeStyle = gradient
  const points = Math.min(160, Math.floor(w / 4))
  const amplitude = Math.min(h * 0.19, w * 0.083) * (1 + e * 0.35)
  for (let j = 0; j < 37; j++) {
    const k = j / 36
    c.beginPath()
    for (let i = 0; i <= points; i++) {
      const x = i / points
      const a = x * PI * 4.8 + 0.42 * sin(t * 0.7)
      const y =
        h * 0.53 +
        amplitude *
          (sin(a - 2.1 + k * 1.75) * sin(x * PI) * 0.94 +
            cos(a * 1.56 + k * 2 + t * 0.36) * 0.29 +
            sin(a * 0.69 - t * 0.37) * (0.72 - k) * 0.7)
      if (!i) c.moveTo(x * w, y)
      else c.lineTo(x * w, y)
    }
    c.lineWidth = 0.75
    c.globalAlpha = 0.115 + 0.09 * cos(k * 4 + t * 0.36) ** 2
    c.stroke()
  }
  c.globalAlpha = 1
}

export function Orb({ level, active }: { level: Energy; active: boolean }) {
  const sphere = useRef<HTMLCanvasElement>(null),
    wave = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const glass = sphere.current!,
      back = wave.current!
    const c = glass.getContext('2d')!,
      d = back.getContext('2d')!
    const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0,
      last = 0,
      energy = 0,
      t = 0,
      w = 0,
      h = 0
    const paint = (ms: number) => {
      if (!reduce) frame = requestAnimationFrame(paint)
      if (ms - last < (active ? 48 : 64) && last) return
      t += Math.min(0.08, (ms - last) / 1000) * (0.55 + energy * 1.7)
      last = ms
      energy += (level.current - energy) * 0.28
      level.current *= 0.86
      orb(c, t, energy)
      waves(d, w, h, t, energy)
    }
    const resize = () => {
      const scale = Math.min(devicePixelRatio || 1, active ? 1.25 : 2)
      w = back.clientWidth
      h = back.clientHeight
      back.width = w * scale
      back.height = h * scale
      d.scale(scale, scale)
      glass.width = glass.height = Math.min(900, glass.clientWidth * Math.max(scale, active ? 1.2 : 1.6))
      cancelAnimationFrame(frame)
      last = 0
      paint(0)
    }
    const observer = new ResizeObserver(resize)
    observer.observe(back)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [active, level])
  return (
    <div className="visual" aria-hidden="true">
      <canvas ref={wave} className="waves" />
      <div className="halo" />
      <canvas ref={sphere} className="sphere" />
    </div>
  )
}
