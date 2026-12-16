/** Directions over the routed street graph, excluding the off-graph connectors at its ends. */
import type { Ground } from './projection'
import type { TripEnd } from './trip'
import type { TripRouteDraw } from './tripLineBuffers'

export interface WalkCue {
  instruction: string
  meters: number
}

export interface JourneyWalkCues {
  legs: ReadonlyMap<number, readonly WalkCue[]>
  places: Partial<Record<TripEnd, readonly WalkCue[]>>
}

const HEADINGS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest']
const WIGGLE_M = 3
const MIN_TURN_DEG = 35
const REVERSE_DEG = 150

/** Distance to the finite chord preserves genuine reversals, even on the same street. */
function chordDistance(point: Ground, from: Ground, to: Ground): number {
  const dx = to.x - from.x
  const dz = to.z - from.z
  const lengthSquared = dx * dx + dz * dz
  const fraction = lengthSquared === 0 ? 0 : ((point.x - from.x) * dx + (point.z - from.z) * dz) / lengthSquared
  const t = Math.min(1, Math.max(0, fraction))
  return Math.hypot(point.x - from.x - t * dx, point.z - from.z - t * dz)
}

function cueVertices(points: readonly Ground[]): number[] {
  const last = points.length - 1
  const keep = [0, last]
  const pending: [number, number][] = [[0, last]]
  while (pending.length > 0) {
    const [from, to] = pending.pop()!
    let furthest = WIGGLE_M
    let split = -1
    for (let i = from + 1; i < to; i++) {
      const distance = chordDistance(points[i]!, points[from]!, points[to]!)
      if (distance <= furthest) continue
      split = i
      furthest = distance
    }
    if (split < 0) continue
    keep.push(split)
    pending.push([from, split], [split, to])
  }
  return keep.sort((a, b) => a - b)
}

export function walkCues(points?: readonly Ground[]): WalkCue[] {
  if (!points || points.length < 2) return []
  const vertices = cueVertices(points)
  const cues: WalkCue[] = []
  let previous = 0
  for (let i = 1; i < vertices.length; i++) {
    const start = vertices[i - 1]!
    const end = vertices[i]!
    const a = points[start]!
    const b = points[end]!
    let meters = 0
    for (let j = start + 1; j <= end; j++) {
      meters += Math.hypot(points[j]!.x - points[j - 1]!.x, points[j]!.z - points[j - 1]!.z)
    }
    if (meters < WIGGLE_M || (a.x === b.x && a.z === b.z)) continue
    const heading = Math.atan2(b.x - a.x, a.z - b.z) * 180 / Math.PI
    const turn = ((heading - previous + 540) % 360) - 180
    const last = cues.at(-1)
    if (!last) cues.push({ instruction: `Head ${HEADINGS[(Math.round(heading / 45) + 8) % 8]}`, meters })
    else if (Math.abs(turn) < MIN_TURN_DEG) last.meters += meters
    else cues.push({ instruction: Math.abs(turn) >= REVERSE_DEG ? 'Turn around' : turn > 0 ? 'Turn right' : 'Turn left', meters })
    previous = heading
  }
  return cues
}

export function journeyWalkCues(route: TripRouteDraw | null): JourneyWalkCues {
  const legs = new Map<number, readonly WalkCue[]>()
  const places: JourneyWalkCues['places'] = {}
  if (route?.kind === 'trip' && !route.faint) {
    for (const walk of route.walks) {
      const cues = walk.sameComplex ? [] : walkCues(walk.streetPath)
      if (cues.length > 0) legs.set(walk.legIndex, cues)
    }
    for (const walk of route.placeWalks) {
      const cues = walk.estimated ? [] : walkCues(walk.streetPath)
      if (cues.length > 0) places[walk.end] = cues
    }
  }
  return { legs, places }
}
