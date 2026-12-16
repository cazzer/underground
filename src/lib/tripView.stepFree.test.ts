import { describe, expect, it } from 'vitest'
import type { TripJourney } from './route/plan'
import { journeyView, stepFreePlanMessage, tripAnnouncement, type TripNames, type TripPlanState } from './tripView'

// 8:12 in New York.
const BOARD_AT = Date.UTC(2027, 0, 15, 13, 12) / 1000
const names: TripNames = {
  station: (id) => id === 'L08' ? 'Bedford Av' : 'Union Sq',
  route: (id) => id,
}

describe('step-free trip views', () => {
  it('uses street departure and arrival only for step-free summaries, retaining the train times on the ride', () => {
    const journey: TripJourney = {
      departAt: BOARD_AT - 120,
      arriveAt: BOARD_AT + 480,
      transfers: 0,
      legs: [{
        kind: 'ride', routeId: 'L', tripId: 'trip', patternKey: 'p', boardStop: 'L08N', alightStop: 'L03N',
        terminalStop: 'L03N', live: false, stops: ['L08N', 'L03N'], departAt: BOARD_AT, arriveAt: BOARD_AT + 480,
      }],
    }
    const now = BOARD_AT - 240
    const standard = journeyView(journey, now, names)
    const stepFree = journeyView({
      ...journey, arriveAt: BOARD_AT + 540, access: { entryS: 120, exitS: 60 },
    }, now, names)
    expect(standard).toMatchObject({ departClock: '8:12', departAway: '4 min', arriveClock: '8:20', minutes: 8 })
    expect(stepFree).toMatchObject({ departClock: '8:10', departAway: '2 min', arriveClock: '8:21', minutes: 11 })
    expect(stepFree.spoken).toBe('Leaves 8:10, in 2 minutes. Arrives 8:21. 11 minutes, no changes: L. Scheduled.')
    expect(stepFree.legs).toEqual(standard.legs)
  })

  it('uses the visible step-free reason in the announcement instead of the generic empty message', () => {
    const ends = { from: 'A', to: 'B' }
    const plan: TripPlanState = { status: 'ready', key: 'A>B', attempt: 1, trigger: 'ends', atS: BOARD_AT, journeys: [] }
    const empty = stepFreePlanMessage(plan, true, null)
    expect(tripAnnouncement(ends, plan, [], empty)).toBe('No confirmed step-free trip is available now.')
    const note = 'Step-free street routes are unverified. Choose two subway stations.'
    expect(tripAnnouncement(ends, plan, [], stepFreePlanMessage(plan, true, note))).toBe(note)
    expect(stepFreePlanMessage(plan, false, note)).toBeNull()
  })
})
