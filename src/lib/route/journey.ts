import { NO_TIME, type Journey, type Labels, type Leg, type RideLeg, type RouteAccessPolicy, type Timetable, type WalkLeg } from './types'

function walkLeg(tt: Timetable, from: number, to: number, startS: number, durationS: number): WalkLeg {
  const { stopIds, stationOfStop } = tt.stops
  return {
    kind: 'walk',
    fromStop: stopIds[from]!,
    toStop: stopIds[to]!,
    sameStation: stationOfStop[from] === stationOfStop[to],
    startS,
    durationS,
    endS: startS + durationS,
  }
}

/** The ride that left you at stop `p` in round `r`, board to alight. */
function rideLeg(tt: Timetable, labels: Labels, r: number, p: number): RideLeg {
  const idx = r * labels.nStops + p
  const pat = tt.patterns[labels.arrPat[idx]!]!
  const trip = labels.arrTrip[idx]!
  const boardPos = labels.arrBoardPos[idx]!
  const arriveS = labels.arrT[idx]!
  const n = pat.stops.length
  let alightPos = -1
  for (let i = boardPos + 1; i < n && alightPos < 0; i++) {
    if (pat.stops[i] === p && pat.arr[trip * n + i] === arriveS) alightPos = i
  }
  if (alightPos < 0) throw new Error(`no alight position for stop ${tt.stops.stopIds[p]} in pattern ${pat.key}`)
  const { stopIds } = tt.stops
  return {
    kind: 'ride',
    routeId: pat.routeIds[trip]!,
    tripId: pat.tripIds[trip]!,
    patternKey: pat.key,
    boardStop: stopIds[pat.stops[boardPos]!]!,
    alightStop: stopIds[p]!,
    stops: Array.from(pat.stops.subarray(boardPos, alightPos + 1), (s) => stopIds[s]!),
    departS: pat.dep[trip * n + boardPos]!,
    arriveS,
    live: pat.live[trip] === 1,
  }
}

/** Round 0: a walk from an origin stop to the target stop. */
function walkOnly(tt: Timetable, labels: Labels): Leg[] {
  const q = labels.targetStop[0]!
  return [walkLeg(tt, labels.readyFrom[q]!, q, labels.departS, labels.readyT[q]! - labels.departS)]
}

/** Round k: follow the labels back from the target stop. Walks are anchored at their start (the arrival or the
 *  query time); the wait for the next ride is the gap after them. */
function rides(tt: Timetable, labels: Labels, k: number): Leg[] {
  const n = labels.nStops
  const legs: Leg[] = []
  let p = labels.targetStop[k]!
  let r = k
  if (labels.egressTo[p]! >= 0) legs.push(walkLeg(tt, p, labels.egressTo[p]!, labels.arrT[r * n + p]!, labels.egressS[p]!))
  for (;;) {
    const ride = rideLeg(tt, labels, r, p)
    legs.push(ride)
    const board = tt.patterns[labels.arrPat[r * n + p]!]!.stops[labels.arrBoardPos[r * n + p]!]!
    const at = (r - 1) * n + board
    const from = labels.readyFrom[at]!
    if (from === -1) break
    const fromRound = labels.readyRound[at]!
    const startS = fromRound === 0 ? labels.departS : labels.arrT[fromRound * n + from]!
    legs.push(walkLeg(tt, from, board, startS, labels.readyT[at]! - startS))
    if (fromRound === 0) break
    p = from
    r = fromRound
  }
  return legs.reverse()
}

const legStart = (leg: Leg): number => (leg.kind === 'ride' ? leg.departS : leg.startS)

/** `a` is no worse than `b` on both axes and better on one. */
const dominates = (a: Journey, b: Journey): boolean =>
  a.arriveS <= b.arriveS && a.transfers <= b.transfers && (a.arriveS < b.arriveS || a.transfers < b.transfers)

/** One journey per round that beat every earlier round, minus any that another dominates (a walk and a single
 *  ride both count 0 transfers): ascending transfers, descending arrival. */
export function journeys(tt: Timetable, labels: Labels, policy?: RouteAccessPolicy): Journey[] {
  const all: Journey[] = []
  for (let k = 0; k <= labels.rounds; k++) {
    if (labels.targetS[k]! >= NO_TIME) continue
    const legs = k === 0 ? walkOnly(tt, labels) : rides(tt, labels, k)
    const first = legs[0]!
    const access = policy && first.kind === 'ride'
      ? { entryS: policy.entryS.get(first.boardStop)!, exitS: labels.egressS[labels.targetStop[k]!]! }
      : undefined
    const rideCount = legs.filter((l) => l.kind === 'ride').length
    all.push({
      departS: legStart(first) - (access?.entryS ?? 0),
      arriveS: labels.targetS[k]!,
      ...(access && { access }),
      transfers: Math.max(0, rideCount - 1),
      legs,
    })
  }
  return all.filter((j) => !all.some((other) => dominates(other, j)))
}
