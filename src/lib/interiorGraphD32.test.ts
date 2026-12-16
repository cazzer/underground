import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { StationInterior } from '../data/stationSchema'
import { routesFromStreet, routesToStreet } from './interiorGraph'

const station = JSON.parse(readFileSync('public/data/stations/D32.json', 'utf8')) as StationInterior

it.each([
  { stop: 'D32N', side: 'east', doors: ['east-door-1', 'east-door-2', 'east-ramp'], accessible: 'east-ramp' },
  { stop: 'D32S', side: 'west', doors: ['west-house'], accessible: 'west-house' },
])('keeps $stop access on the $side side of Avenue H', ({ stop, side, doors, accessible }) => {
  const platform = station.platforms.find(p => p.id === side)!
  expect(platform.tracks.map(t => t.stopId)).toEqual([stop])
  expect(routesFromStreet(station, stop)?.map(r => r.exit.entranceId).sort()).toEqual(doors)
  expect(routesToStreet(station, stop)?.map(r => r.exit.entranceId).sort()).toEqual([...doors, side + '-exit'].sort())
  for (const routes of [routesFromStreet, routesToStreet]) {
    const paths = routes(station, stop, { stepFree: true })!
    expect(paths.map(r => r.exit.entranceId)).toEqual([accessible])
    const kinds = paths[0]!.connectorIds.map(id => station.connectors.find(c => c.id === id)!.kind)
    expect(kinds).toContain('ramp')
  }
})
