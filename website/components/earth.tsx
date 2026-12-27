'use client'

import { geoEquirectangular, geoGraticule, geoOrthographic, geoPath } from 'd3-geo'
import { animate } from 'motion'
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { feature } from 'topojson-client'
import type { GeometryCollection, Topology } from 'topojson-specification'
import { default as land } from 'world-atlas/land-110m.json'

export interface Place {
  lon: number
  lat: number
  label: string
}

const atlas = land as Topology<{ land: GeometryCollection }>
const continents = feature(atlas, atlas.objects.land)
const grid = geoGraticule().step([15, 15])()
const center = 320
const radius = 284
const degrees = Math.PI / 180

// Sample equal distances along parallels, then project the points onto the visible hemisphere.
function landDots() {
  const mask = document.createElement('canvas')
  mask.width = 1440
  mask.height = 720
  const ctx = mask.getContext('2d')!
  const flat = geoEquirectangular()
    .translate([720, 360])
    .scale(720 / Math.PI)
  geoPath(flat, ctx)(continents)
  ctx.fill()
  const pixels = ctx.getImageData(0, 0, 1440, 720).data
  const dots: number[][] = []
  for (let lat = -89; lat <= 89; lat += 1.08) {
    const step = 1.08 / Math.cos(lat * degrees)
    const y = Math.floor((90 - lat) * 4)
    for (let lon = -180; lon < 180; lon += step) {
      const x = Math.floor((lon + 180) * 4)
      if (pixels[(y * 1440 + x) * 4 + 3]! > 128) dots.push([lon, lat])
    }
  }
  return { type: 'MultiPoint' as const, coordinates: dots }
}

function drawScale(ctx: CanvasRenderingContext2D) {
  ctx.save()
  ctx.translate(center, center)
  ctx.strokeStyle = '#26251e73'
  for (let tick = 0; tick < 180; tick++) {
    ctx.beginPath()
    ctx.lineWidth = tick % 45 === 0 ? 1.6 : 0.8
    ctx.moveTo(radius + 9, 0)
    ctx.lineTo(radius + (tick % 45 === 0 ? 28 : tick % 5 === 0 ? 17 : 12), 0)
    ctx.stroke()
    ctx.rotate(2 * degrees)
  }
  ctx.restore()
}

function drawPoint(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  name: string,
  fontSize: number,
  fontFamily: string,
) {
  const blue = '#174acb'
  const lineY = y - 58
  ctx.font = `500 ${fontSize}px ${fontFamily}`
  const width = ctx.measureText(name).width + 22
  const labelX = Math.min(x + 76, 632 - width)
  ctx.beginPath()
  ctx.moveTo(x, y)
  ctx.lineTo(Math.min(x + 58, labelX - 10), lineY)
  ctx.lineTo(labelX, lineY)
  ctx.lineWidth = 4
  ctx.strokeStyle = '#dfdedb'
  ctx.stroke()
  ctx.lineWidth = 1.7
  ctx.strokeStyle = blue
  ctx.stroke()
  ctx.fillStyle = blue
  const height = fontSize + 16
  ctx.fillRect(labelX, lineY - height / 2, width, height)
  ctx.fillStyle = '#fff'
  ctx.textBaseline = 'middle'
  ctx.fillText(name, labelX + 11, lineY - 1)
  for (const [size, color] of [
    [14, '#fff'],
    [12, blue],
    [10, '#fff'],
    [7, blue],
  ] as const) {
    ctx.beginPath()
    ctx.arc(x, y, size, 0, 2 * Math.PI)
    ctx.fillStyle = color
    ctx.fill()
  }
}

export function Earth({ place }: { place: Place }) {
  const canvas = useRef<HTMLCanvasElement>(null)
  const dots = useRef<ReturnType<typeof landDots> | null>(null)
  const camera = useRef({ lon: place.lon - 45, lat: place.lat - 14 })
  const reduced = useReducedMotion()

  useEffect(() => {
    const element = canvas.current!
    const ctx = element.getContext('2d')!
    const fontFamily = getComputedStyle(element).fontFamily
    const terrain = (dots.current ??= landDots())
    const projection = geoOrthographic().scale(radius).translate([center, center])
    const path = geoPath(projection, ctx).pointRadius(1.85)
    const start = camera.current
    const delta = ((((place.lon - 14 - start.lon + 540) % 360) + 360) % 360) - 180
    let progress = 0
    let fontSize = 18
    ctx.setTransform(2, 0, 0, 2, 0, 0)
    function render(value: number) {
      progress = value
      const lon = start.lon + progress * delta
      const lat = start.lat + (place.lat - 5 - start.lat) * progress
      camera.current = { lon, lat }
      projection.rotate([-lon, -lat])
      ctx.clearRect(0, 0, center * 2, center * 2)
      drawScale(ctx)
      ctx.beginPath()
      path({ type: 'Sphere' })
      ctx.strokeStyle = '#26251e80'
      ctx.lineWidth = 1
      ctx.stroke()
      ctx.beginPath()
      path(grid)
      ctx.strokeStyle = '#192b502e'
      ctx.lineWidth = 0.85
      ctx.stroke()
      ctx.beginPath()
      path(terrain)
      ctx.fillStyle = '#223e7c'
      ctx.fill()
      if (progress > 0.85) {
        const position = projection([place.lon, place.lat])!
        ctx.save()
        ctx.globalAlpha = (progress - 0.85) / 0.15
        drawPoint(ctx, position[0], position[1], place.label, fontSize, fontFamily)
        ctx.restore()
      }
    }
    const resize = new ResizeObserver(([entry]) => {
      if (!entry || !entry.contentRect.width) return
      // Preserve a readable label when the 640-unit globe shrinks on phones.
      fontSize = Math.max(18, Math.min(32, (12 * 640) / entry.contentRect.width))
      render(progress)
    })
    resize.observe(element)
    const controls = reduced
      ? null
      : animate(0, 1, { duration: 0.68, ease: [0.2, 0.7, 0.2, 1], onUpdate: render })
    if (reduced) render(1)
    return () => {
      resize.disconnect()
      controls?.stop()
    }
  }, [place, reduced])

  return (
    <canvas
      ref={canvas}
      width={1280}
      height={1280}
      role="img"
      aria-label={place.label + ' 城市位置示意'}
      className="aspect-square w-full"
    />
  )
}
