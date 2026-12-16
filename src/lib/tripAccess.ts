import type { StationId, StopId } from '../data/schema'
import { stationOfStop } from './live/arrivals'
import { PILOT_STREET_ACCESS, type AccessEvidence, type PathAvailability } from './route/accessEvidence'
import { plannable, type TripEnds } from './tripView'

type MembersOf = (id: StationId) => readonly StationId[]
const PILOT_STATIONS = new Set(PILOT_STREET_ACCESS.map(({ stopId }) => stationOfStop(stopId)))

export function pilotCovers(ends: TripEnds, membersOf: MembersOf): boolean {
  return plannable(ends) && [ends.from, ends.to].every((id) => membersOf(id).some((member) => PILOT_STATIONS.has(member)))
}

function endIssue(states: ReadonlyMap<StopId, PathAvailability>, members: readonly StationId[]): string | null {
  const statuses = [...states].filter(([stopId]) => members.includes(stationOfStop(stopId))).map(([, status]) => status)
  if (statuses.some(({ status }) => status === 'confirmed')) return null
  if (statuses.length > 0 && statuses.every(({ status }) => status === 'blocked')) return 'An elevator outage blocks the verified path.'
  if (statuses.some((state) => state.status === 'unknown' && state.reason === 'elevator')) return 'Current elevator status is unknown.'
  return 'The step-free station path could not be verified.'
}

export function stepFreeNote(
  ends: TripEnds, hasStreetLeg: boolean, covered: boolean, membersOf: MembersOf, access: AccessEvidence,
): string | null {
  if (hasStreetLeg) return 'Step-free street routes are unverified. Choose two subway stations.'
  if (!plannable(ends)) return 'Step-free routing covers Bedford Av and the L at Union Sq.'
  if (!covered) return 'Step-free routing covers only Bedford Av and the L at Union Sq.'
  const entry = endIssue(access.entryAvailability, membersOf(ends.from))
  if (entry) return `From station: ${entry}`
  const exit = endIssue(access.exitAvailability, membersOf(ends.to))
  return exit ? `To station: ${exit}` : null
}
