import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { StationInterior } from '../data/stationSchema'
import { routesFromStreet, routesToStreet } from './interiorGraph'

const station = JSON.parse(readFileSync('public/data/stations/Q05.json', 'utf8')) as StationInterior

it.each(['Q05N', 'Q05S'])('links %s to all four entrances and needs both elevators for step-free access', stop => {
  for (const routes of [routesFromStreet, routesToStreet]) {
    expect(routes(station, stop)?.map(r => r.exit.entranceId).sort()).toEqual(['94-ne', '94-sw', '95-west', '96-sw'])
    expect(routes(station, stop, { stepFree: true })?.map(r => r.connectorIds)).toEqual([['EL247', 'EL248']])
    for (const id of ['EL247', 'EL248']) {
      expect(routes(station, stop, { stepFree: true, closed: new Set([id]) })).toEqual([])
    }
  }
})
