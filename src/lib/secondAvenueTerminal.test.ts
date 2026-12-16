import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { RoutesFile, ShapesFile, StationsFile, TripIndexFile } from '../data/schema'
import type { PackedDepthsFile, StationInterior } from '../data/stationSchema'
import { createBandView } from './bandOffset'
import { RAIL_DROP_M } from './interiorGeometry'
import { consistFor } from './live/consist'
import { createTrackPoint, trackPointInto } from './live/trackPoint'
import { buildNetwork } from './network'
import { bandNetwork } from './networkBands'
import { toGround } from './projection'
import { positionAlongShape } from './realtime/position'
import { buildShapeGeometries } from './realtime/shapeGeometry'
import { alignSecondAvenueTerminal } from './secondAvenueTerminal'
import { TRACK_OFFSET_M } from './trackOffset'
import { rideSpan, stopStations } from './tripSpans'

const read = (name: string): unknown => JSON.parse(readFileSync('public/data/' + name + '.json', 'utf8'))
const station = read('stations/Q05') as StationInterior
const stations = read('stations') as StationsFile
const shapes = read('shapes') as ShapesFile
const index = read('trip-index') as TripIndexFile
const network = buildNetwork(stations, read('routes') as RoutesFile, shapes, TRACK_OFFSET_M, read('station-depths') as PackedDepthsFile, 2)
const drawn = bandNetwork(network)
const live = buildShapeGeometries(shapes, index, stations, TRACK_OFFSET_M, drawn.shapeById)
const origin = toGround(station.anchor)
const terminal = [...live.values()].filter(g => g.stops.some(id => id === 'Q05N' || id === 'Q05S'))

it('covers every 96 St pattern and leaves the marker at the published station point', () => {
  expect(new Set(terminal.map(g => g.stops.find(id => id.startsWith('Q05'))))).toEqual(new Set(['Q05N', 'Q05S']))
  expect(new Set(network.platformSpans.get('Q05')!.keys())).toEqual(new Set(terminal.map(g => g.shapeId)))
  expect(network.stationById.get('Q05')!.pos).toEqual(toGround(stations.stations.find(s => s.id === 'Q05')!))
})

it.each(terminal)('draws $shapeId on its rail, with train and ride stopping near the middle', geometry => {
  const shape = drawn.shapeById.get(geometry.shapeId)!
  const north = shape.direction === 'N'
  const stopId = 'Q05' + shape.direction
  const span = network.platformSpans.get('Q05')!.get(shape.id)!
  const path = station.platforms[0]!.tracks.find(t => t.stopId === stopId)!.path
  const railY = 2 * (station.levels.find(l => l.kind === 'platform')!.y - RAIL_DROP_M)
  // Sample the real banded line at full depth with no screen-space spread.
  const at = (d: number) => trackPointInto(geometry, d, createBandView(), createTrackPoint())
  for (const [i, distance] of [span.d0, span.d1].entries()) {
    const p = at(distance)
    const [x, z] = path[i]!
    expect(Math.hypot(p.x - origin.x - x, p.z - origin.z - z)).toBeLessThan(1)
    expect(Math.abs(p.y - railY)).toBeLessThan(0.11)
  }
  const stopped = positionAlongShape({ geometry, stopId, status: 'STOPPED_AT', arrivals: [], segments: {}, now: 0 })
  if (!stopped.ok) throw new Error(stopped.reason)
  const { cars, pitchM } = consistFor(shape.routeId)
  const half = cars * pitchM / 2
  expect(stopped.distance - half).toBeGreaterThanOrEqual(span.d0)
  expect(stopped.distance + half).toBeLessThanOrEqual(span.d1)
  expect(Math.abs(at(stopped.distance).y - railY)).toBeLessThan(0.11)
  const stops = north ? geometry.stops.slice(-2) : geometry.stops.slice(0, 2)
  const leg = rideSpan({ routeId: shape.routeId, stops }, 0, { shapes: [shape], stopStations: stopStations(network.stations) })
  if (leg.kind !== 'ride') throw new Error('Missing 96 St ride')
  expect(north ? leg.d1 : leg.d0).toBeCloseTo(stopped.distance)
  expect(geometry.stopDistances.at(north ? -1 : 0)).toBe(stopped.distance)
  expect(geometry.stopDistances).toEqual([...geometry.stopDistances].sort((a, b) => a - b))

  // The approach crosses the join and the whole descent without a jump or a reversal.
  const from = north ? span.d1 - 800 : span.d0
  let previous = at(from)
  for (let i = 1; i <= 80; i++) {
    const p = at(from + 10 * i)
    expect(Math.hypot(p.x - previous.x, p.y - previous.y, p.z - previous.z)).toBeLessThan(10.2)
    expect((p.z - previous.z) * (north ? -1 : 1)).toBeGreaterThan(0)
    previous = p
  }
})

it('leaves a short or wrong-way approach alone when the feed changes', () => {
  const end = toGround({ lat: 40.78347, lon: -73.94766 })
  for (const dz of [40, -500]) {
    const points = [{ x: end.x - dz * 0.55, z: end.z + dz }, end]
    expect(alignSecondAvenueTerminal([...points], 'N')).toEqual(points)
  }
})
