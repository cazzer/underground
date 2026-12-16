import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { StationInterior } from '../../src/data/stationSchema.ts'
import type { CatalogEquipment } from './catalogTypes.ts'
import { parseRise } from './riseParse.ts'
import type { AuthoredStation, StationSources } from './stationInputs.ts'
import { buildStationInterior } from './stationMerge.ts'

const read = (path: string): unknown => JSON.parse(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'))
const station = read('public/data/stations/Q05.json') as StationInterior

it('rebuilds the estimated 96 St island from the platform and equipment pins', () => {
  const input = read('data/stations/Q05.authored.json') as AuthoredStation
  const pin = read('data/stations/Q05.sources.json') as StationSources
  expect(buildStationInterior(input, pin)).toEqual(station)
  expect(station.approximate).toBe(true)
  expect(station.platforms).toHaveLength(1)
  expect(station.connectors.filter(c => c.kind === 'escalator')).toHaveLength(9)
})

it('uses the median metric equipment rise for each change of level', () => {
  const catalog = read('data/stations/catalog/equipment.json') as { rows: CatalogEquipment[] }
  const machines = catalog.rows.filter(r => r.stationId === '475' && r.kind === 'escalator')
  for (const [i, street] of [true, false].entries()) {
    const rises = machines.filter(r => r.streetAccess === street).map(r => {
      const rise = parseRise(r.rise!.replace(',', '')) // ES270–272 use 8,519mm with no space.
      if (!rise.ok) throw new Error(rise.reason)
      return rise.m
    }).sort((a, b) => a - b)
    expect(rises).toHaveLength(street ? 6 : 3)
    const median = (rises[Math.floor((rises.length - 1) / 2)]! + rises[Math.floor(rises.length / 2)]!) / 2
    const lower = station.levels[i + 1]!
    expect(lower.depthSource).toBe('ee-rise')
    expect(station.levels[i]!.y - lower.y).toBeCloseTo(median, 2)
  }
})
