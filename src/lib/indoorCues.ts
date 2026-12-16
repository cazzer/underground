/** Connector directions for the same station path and traversal the map draws. */
import type { Connector, StationInterior } from '../data/stationSchema'
import { connectorContext, STEP_RISE_M } from './interiorGeometry'
import { walkOf, type StationPathChoice } from './interiorPathWalk'
import { endpointArea } from './interiorGraph'

const CONNECTOR_LABEL: Record<Connector['kind'], string> = {
  stair: 'Take the stairs',
  escalator: 'Take the escalator',
  elevator: 'Take the elevator',
  ramp: 'Take the ramp',
  walkway: 'Follow the passageway',
}

export function indoorCues(interior: StationInterior, choice: StationPathChoice): readonly string[] {
  if (choice.connectorIds.length === 0) return []
  // Plan endpoints use real level heights. The drawing's y scale only exaggerates their vertical separation.
  const ctx = connectorContext(interior, { yScale: 1, stepRise: STEP_RISE_M, colorOf: () => [0, 0, 0] })
  const { pieces } = walkOf(interior, choice, ctx)
  const board = choice.kind === 'board'
  if (board) pieces.reverse()
  return pieces.flatMap((piece) => {
    if (piece.kind !== 'connector') return []
    const { c } = piece
    const from = board ? piece.toLevel : piece.fromLevel
    const to = board ? piece.fromLevel : piece.toLevel
    const rise = ctx.realY(to) - ctx.realY(from)
    const direction = rise > 0 ? ' up' : rise < 0 ? ' down' : ''
    const level = interior.levels[to]!
    // The level names can be shared by slabs on either side of a same-level passage.
    const arrive = endpointArea(interior, board ? piece.fromEnd : piece.toEnd)
    const name = interior.slabs.find((slab) => slab.id === arrive)?.name ?? level.name
    const target = level.kind === 'street' ? 'street level' : `the ${name}`
    return [`${CONNECTOR_LABEL[c.kind]}${direction} to ${target}`]
  })
}

export function describeIndoorPath(interior: StationInterior, choice: StationPathChoice): readonly string[] {
  try {
    return indoorCues(interior, choice)
  } catch (err) {
    console.error(`Couldn't describe the ${choice.kind} path at ${interior.stationId}`, err)
    return []
  }
}
