import { describe, expect, it } from 'vitest'
import { journeyWalkCues, walkCues } from './walkCues'
import type { TripRouteDraw } from './tripLineBuffers'

const at = (x: number, z: number) => ({ x, z })

describe('street directions', () => {
  const streetPath = [at(0, 0), at(20, 0), at(20, 30), at(40, 30)]

  it('orders headings, right and left turns, and distances in travel direction', () => {
    expect(walkCues(streetPath)).toEqual([
      { instruction: 'Head east', meters: 20 },
      { instruction: 'Turn right', meters: 30 },
      { instruction: 'Turn left', meters: 20 },
    ])
    expect(walkCues([...streetPath].reverse())).toEqual([
      { instruction: 'Head west', meters: 20 },
      { instruction: 'Turn right', meters: 30 },
      { instruction: 'Turn left', meters: 20 },
    ])
  })

  it('preserves a reversal but suppresses small wiggles', () => {
    expect(walkCues([at(0, 0), at(10, 1), at(20, 0), at(0, 0)])).toEqual([
      { instruction: 'Head east', meters: 2 * Math.hypot(10, 1) },
      { instruction: 'Turn around', meters: 20 },
    ])
  })

  it('matches street cues by leg and end and omits fallback walks and snap connectors', () => {
    const from = at(0, 30)
    const to = at(40, 60)
    const path = [from, ...streetPath, to]
    const walk = { kind: 'walk' as const, from, to, fromStationId: 'A', toStationId: 'B', sameComplex: false }
    const route: TripRouteDraw = {
      kind: 'trip', key: 'trip', faint: false, rides: [], straights: [], suspended: [], marks: [], stations: [],
      frameStations: [], places: [],
      walks: [{ ...walk, legIndex: 2, path, streetPath }, { ...walk, legIndex: 4 }],
      placeWalks: [
        { end: 'from', from, to, path, streetPath, seconds: 80, estimated: true },
        { end: 'to', from, to, path, streetPath, seconds: 80, estimated: false },
      ],
    }
    expect(journeyWalkCues(route)).toEqual({
      legs: new Map([[2, walkCues(streetPath)]]),
      places: { to: walkCues(streetPath) },
    })
    expect(journeyWalkCues({ ...route, faint: true })).toEqual({ legs: new Map(), places: {} })
  })
})
