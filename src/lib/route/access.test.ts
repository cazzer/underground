import { describe, expect, it } from 'vitest'
import { route } from './raptor'
import { fixtureTimetable, m } from './timetableFixture'
import type { RouteAccessPolicy } from './types'

const tt = fixtureTimetable()

function policy(overrides: Partial<RouteAccessPolicy> = {}): RouteAccessPolicy {
  return { entryS: new Map([['101N', 0]]), exitS: new Map([['104N', 0]]), transferS: new Map(), ...overrides }
}

describe('platform access policy', () => {
  it('keeps the slower through train when the faster connection is blocked', () => {
    const constrained = route(tt, ['101'], ['104'], m(0), { access: policy() })
    expect(constrained.map((j) => [j.arriveS, j.transfers])).toEqual([[m(12), 0]])
    expect(constrained[0]?.legs[0]).toMatchObject({ stops: ['101N', '102N', '103N', '104N'] })
    expect(route(tt, ['101'], ['104'], m(0)).at(-1)?.arriveS).toBe(m(10.5))
  })

  it('uses directed platform paths and preserves the timetable minimum', () => {
    const exitS = new Map([['S01S', 0]])
    const forward = new Map([['104N', new Map([['S03S', 1]])]])
    const reverse = new Map([['S03S', new Map([['104N', 1]])]])
    const js = route(tt, ['101'], ['S01'], m(0), { access: policy({ exitS, transferS: forward }) })
    expect(js[0]?.legs[1]).toMatchObject({ kind: 'walk', fromStop: '104N', toStop: 'S03S', durationS: 240 })
    expect(js[0]?.arriveS).toBe(m(34.5))
    expect(route(tt, ['101'], ['S01'], m(0), { access: policy({ exitS, transferS: reverse }) })).toEqual([])
  })

  it('applies policy change time when it exceeds the timetable minimum', () => {
    const transferS = new Map([['102N', new Map([['102N', 241]])]])
    expect(route(tt, ['101'], ['104'], m(0), { access: policy({ transferS }) }).map((j) => j.arriveS)).toEqual([m(12)])
  })

  it('misses an otherwise boardable train and keeps access separate from train times', () => {
    const entryS = new Map([['101N', 1]])
    const exitS = new Map([['103N', 17]])
    const [j] = route(tt, ['101'], ['103'], m(0), { access: policy({ entryS, exitS }) })
    expect(j).toMatchObject({ departS: m(1) - 1, arriveS: m(5.5) + 17, access: { entryS: 1, exitS: 17 } })
    expect(j?.legs[0]).toMatchObject({ kind: 'ride', departS: m(1), arriveS: m(5.5) })
  })

  it('selects the slower alighting stop when it gives a faster street arrival', () => {
    const exitS = new Map([['103N', 500], ['104N', 0]])
    const [j] = route(tt, ['101'], ['103', '104'], m(0), { access: policy({ exitS }) })
    expect(j?.legs[0]).toMatchObject({ kind: 'ride', alightStop: '104N' })
    expect(j?.arriveS).toBe(m(12))
  })

  it('requires direct endpoint evidence even when a platform transfer exists', () => {
    const transferS = new Map([['104N', new Map([['S03S', 240]])]])
    const exitS = new Map([['S03S', 0]])
    expect(route(tt, ['101'], ['S03'], m(0), { access: policy({ exitS, transferS }) })).toEqual([])
    expect(route(tt, ['104'], ['S01'], m(0), {
      access: policy({ entryS: new Map([['104N', 0]]), exitS: new Map([['S01S', 0]]), transferS }),
    })).toEqual([])
    expect(route(tt, ['101'], ['104'], m(0), { access: policy({ entryS: new Map() }) })).toEqual([])
    expect(route(tt, ['101'], ['104'], m(0), { access: policy({ exitS: new Map() }) })).toEqual([])
  })
})
