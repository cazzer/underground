import { readFileSync } from 'node:fs'
import { expect, it } from 'vitest'
import type { StationInterior } from '../../src/data/stationSchema.ts'

const file = new URL('../../public/data/stations/S03.json', import.meta.url)
const station = JSON.parse(readFileSync(file, 'utf8')) as StationInterior

it('serves both Park Pl shuttle directions on one reversible track', () => {
  expect(station.platforms).toHaveLength(1)
  const { tracks } = station.platforms[0]!
  expect(tracks.map(t => t.stopId)).toEqual(['S03N', 'S03S'])
  expect(tracks[0]!.path).toEqual([...tracks[1]!.path].reverse())
  expect(tracks[0]!.path[0]![1]).toBeGreaterThan(tracks[0]!.path.at(-1)![1])
})

it('links the Park Pl stair and Prospect Pl ramp to the same estimated platform-level landing', () => {
  expect(station.approximate).toBe(true)
  expect(station.levels.map(l => l.kind)).toEqual(['platform', 'street'])
  const house = station.slabs[0]!
  expect(house.approximate).toBe(true)
  expect(house.level).toBe(station.platforms[0]!.level)
  for (const [id, kind] of [['park-pl', 'stair'], ['prospect-pl', 'ramp']]) {
    const entrance = station.entrances.find(e => e.id === id)!
    const run = station.connectors.find(c => entrance.connectors.includes(c.id))
    expect(run).toMatchObject({
      kind, lower: { level: 'street', x: entrance.x, z: entrance.z },
      upper: { level: house.level, area: house.id },
    })
  }
  expect(station.connectors.find(c => c.kind === 'walkway')).toMatchObject({
    lower: { area: house.id }, upper: { area: station.platforms[0]!.id },
  })
})
