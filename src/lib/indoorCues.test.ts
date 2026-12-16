import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { StationInterior } from '../data/stationSchema'
import { complexFixture, without } from './complexFixture'
import { quickestEntry, quickestExit } from './exitChoice'
import { indoorCues } from './indoorCues'
import { chooseTransfer } from './interiorTransfer'

describe('indoor cues', () => {
  it('reverses a way in, including the direction and destination of each connector', () => {
    const interior = without(complexFixture(), 'st-t', 'st-tu', 'st-street-t', 'st-street-u')
    const input = { interior, stopId: 'T01N' }
    const exit = quickestExit(input)
    const entry = quickestEntry(input)
    if (exit.kind !== 'exit' || entry.kind !== 'board') throw new Error('Expected a path both ways')
    expect(indoorCues(interior, exit)).toEqual([
      'Take the elevator up to the T mezzanine',
      'Take the elevator up to street level',
    ])
    expect(indoorCues(interior, entry)).toEqual([
      'Take the elevator down to the T mezzanine',
      'Take the elevator down to the T platform',
    ])
  })

  it('names the destination mezzanine of a same-level transfer passage in route order', () => {
    const interior = without(complexFixture(), 'st-tu')
    const transfer = chooseTransfer({ interior, fromStop: 'U01N', toStop: 'T01N' })
    if (transfer.kind !== 'transfer') throw new Error(transfer.reason)
    expect(indoorCues(interior, transfer)).toEqual([
      'Take the stairs up to the U mezzanine',
      'Follow the passageway to the T mezzanine',
      'Take the stairs down to the T platform',
    ])
  })

  it('describes the direct Union Square stair and omits a same-platform transfer', () => {
    const interior = JSON.parse(readFileSync('public/data/stations/635.json', 'utf8')) as StationInterior
    const transfer = chooseTransfer({ interior, fromStop: 'L03N', toStop: 'R20N' })
    const across = chooseTransfer({ interior, fromStop: 'L03N', toStop: 'L03N' })
    if (transfer.kind !== 'transfer' || across.kind !== 'transfer') throw new Error('Expected both transfers')
    expect(indoorCues(interior, transfer)).toEqual(['Take the stairs up to the Lexington and Broadway platforms'])
    expect(indoorCues(interior, across)).toEqual([])
  })
})
