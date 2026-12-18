/** 96 St on Second Avenue. The GTFS shape ends near mid-platform, but the station marker is
 *  104 m farther north. Keep that marker for the street map and use the boarding point for rides. */
import type { Direction, StopId } from '../data/schema.ts'
import { toGround, type Ground } from './projection.ts'

// Q05.authored.json anchor. Center the 183 m consist on the 186 m platform.
const BOARDING = toGround({ lat: 40.7834526, lon: -73.9476952 })
const JOIN_M = 200

/** OSM ways 817371316 and 813742009 from catalog/osm-tracks.json, in travel order.
 *  The Q05 data test checks these against the authored island without fetching its interior at startup. */
const RAIL = {
  N: [toGround({ lat: 40.7826981, lon: -73.9481728 }), toGround({ lat: 40.7841611, lon: -73.9471057 })],
  S: [toGround({ lat: 40.7842067, lon: -73.9472178 }), toGround({ lat: 40.7827445, lon: -73.9482844 })],
} as const

export function boardingPoint(stop: StopId, station: Ground): Ground {
  return stop === 'Q05N' || stop === 'Q05S' ? BOARDING : station
}

/** Splice the rail onto the offset approach. Only accept a long terminal segment arriving
 *  from the southwest within 5° of the rail. A changed feed fails the alignment test for review. */
export function alignSecondAvenueTerminal(line: Ground[], direction: Direction): Ground[] {
  if (line.length < 2) return line
  const north = direction === 'N'
  const end = line.at(north ? -1 : 0)!
  if (Math.hypot(end.x - BOARDING.x, end.z - BOARDING.z) > 15) return line
  const adjacent = line.at(north ? -2 : 1)!
  const dx = adjacent.x - end.x
  const dz = adjacent.z - end.z
  const length = Math.hypot(dx, dz)
  if (length <= JOIN_M) return line
  const [a, b] = RAIL[direction]
  const rx = north ? a.x - b.x : b.x - a.x
  const rz = north ? a.z - b.z : b.z - a.z
  if ((dx * rx + dz * rz) / (length * Math.hypot(rx, rz)) < Math.cos(5 * Math.PI / 180)) return line

  const join = { x: end.x + dx * JOIN_M / length, z: end.z + dz * JOIN_M / length }
  if (north) line.splice(-1, 1, join, a, b)
  else line.splice(0, 1, a, b, join)
  return line
}
