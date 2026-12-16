/** Only explicitly sourced paths with known availability may seed the constrained router. */
import type { StopId } from '../../data/schema'
import type { StationInterior } from '../../data/stationSchema'
import type { InStationRoute } from '../interiorGraph'
import { quickestEntry, quickestExit, type BoardChoice, type ExitChoice } from '../exitChoice'
import { chooseTransfer, type TransferChoice } from '../interiorTransfer'
import { eneFresh, type EneInput } from '../live/eneJoin'
import type { RouteAccessPolicy } from './types'

interface PathEvidence {
  file: string
  connectorIds: readonly string[]
  source: string
}

export interface StreetAccessEvidence extends PathEvidence {
  stopId: StopId
  entranceId: string
  /** Both directions list connectors from platform to street. */
  direction: 'entry' | 'exit' | 'both'
}

export interface TransferAccessEvidence extends PathEvidence {
  fromStop: StopId
  toStop: StopId
  /** Paid areas in travel order, including both platforms. */
  areaIds: readonly string[]
}

const MTA_STATIONS = 'https://www.mta.info/accessibility/stations'
const EQUIPMENT_INDEX = 'public/data/stations/equipment.json'

export const PILOT_STREET_ACCESS: readonly StreetAccessEvidence[] = [
  ...['L08N', 'L08S'].map((stopId): StreetAccessEvidence => ({
    file: 'L08', stopId, entranceId: 'bedford-ne-elevator',
    connectorIds: ['EL358', 'EL359'], direction: 'both',
    source: `${MTA_STATIONS}; ${EQUIPMENT_INDEX} EL358/EL359`,
  })),
  ...['L03N', 'L03S'].map((stopId): StreetAccessEvidence => ({
    file: '635', stopId, entranceId: 'e-zeckendorf-14',
    connectorIds: ['EL218', 'EL217'], direction: 'both',
    source: `${MTA_STATIONS}; https://www.mta.info/document/88326#page=3; ${EQUIPMENT_INDEX} EL218`,
  })),
]

// 1 Av E&E names EL292 for 8 Av and EL293 for Canarsie, but the pinned E&E coordinates
// and the model's street links place those codes on the opposite sides of 14th St.
const PILOT_TRANSFERS: readonly TransferAccessEvidence[] = []
export const ACCESS_INTERIOR_IDS = [...new Set([...PILOT_STREET_ACCESS, ...PILOT_TRANSFERS].map((path) => path.file))]

interface AccessEvidenceInput {
  interiors: ReadonlyMap<string, StationInterior>
  ene: EneInput
  nowS: number
  /** A searched place or My Location requires a street leg whose curb ramps we cannot verify. */
  hasStreetLeg: boolean
  streetEvidence?: readonly StreetAccessEvidence[]
  transferEvidence?: readonly TransferAccessEvidence[]
}

export interface AccessEvidence {
  policy: RouteAccessPolicy
  entry: ReadonlyMap<StopId, BoardChoice>
  exit: ReadonlyMap<StopId, ExitChoice>
  transfer: ReadonlyMap<StopId, ReadonlyMap<StopId, TransferChoice>>
}

const sameChain = (actual: readonly string[], approved: readonly string[]): boolean =>
  actual.length === approved.length && actual.every((id, i) => id === approved[i])

/** Limit search to the documented connectors so a faster unverified alternative cannot hide the documented path. */
function pathClosures(interior: StationInterior, path: PathEvidence, live: EneInput['byCode']): Set<string> {
  return new Set(interior.connectors.filter((c) =>
    !path.connectorIds.includes(c.id) || (c.kind === 'elevator' && (live === null || live.has(c.id))),
  ).map((c) => c.id))
}

function keepFaster<K, V>(choices: Map<K, V>, key: K, choice: V, seconds: (value: V) => number): void {
  const current = choices.get(key)
  if (current === undefined || seconds(choice) < seconds(current)) choices.set(key, choice)
}

export function buildAccessEvidence(input: AccessEvidenceInput): AccessEvidence {
  const { interiors, ene, nowS, hasStreetLeg, streetEvidence = PILOT_STREET_ACCESS, transferEvidence = PILOT_TRANSFERS } = input
  const entry = new Map<StopId, BoardChoice>()
  const exit = new Map<StopId, ExitChoice>()
  const transfer = new Map<StopId, Map<StopId, TransferChoice>>()
  const transferS = new Map<StopId, Map<StopId, number>>()
  const policy = { entryS: new Map<StopId, number>(), exitS: new Map<StopId, number>(), transferS }
  const result = { policy, entry, exit, transfer }
  if (hasStreetLeg) return result

  const live = ene.configured && !ene.schemaMismatch && ene.snapshot?.dropped === 0 && eneFresh(ene.snapshot, nowS)
    ? ene.byCode : null
  for (const path of streetEvidence) {
    const interior = interiors.get(path.file)
    if (interior?.stationId !== path.file) continue
    const opts = {
      interior, stopId: path.stopId, stepFree: true, closed: pathClosures(interior, path, live),
      acceptRoute: (route: InStationRoute) =>
        route.exit.entranceId === path.entranceId && sameChain(route.connectorIds, path.connectorIds),
    }
    if (path.direction !== 'exit') {
      const board = quickestEntry(opts)
      if (board.kind === 'board') keepFaster(entry, path.stopId, board, (choice) => choice.totalS)
    }
    if (path.direction !== 'entry') {
      const alight = quickestExit(opts)
      if (alight.kind === 'exit') keepFaster(exit, path.stopId, alight, (choice) => choice.totalS)
    }
  }

  for (const path of transferEvidence) {
    const interior = interiors.get(path.file)
    if (interior?.stationId !== path.file) continue
    const { fromStop, toStop } = path
    const choice = chooseTransfer({ interior, fromStop, toStop, stepFree: true, closed: pathClosures(interior, path, live) })
    if (choice.kind !== 'transfer' || !choice.stepFree || choice.paidAssumed ||
        !sameChain(choice.connectorIds, path.connectorIds) || !sameChain(choice.areaIds, path.areaIds)) continue
    const choices = transfer.get(fromStop) ?? new Map<StopId, TransferChoice>()
    keepFaster(choices, toStop, choice, (value: TransferChoice) => value.inStationS)
    transfer.set(fromStop, choices)
  }
  for (const [stop, choice] of entry) policy.entryS.set(stop, Math.ceil(choice.totalS))
  for (const [stop, choice] of exit) policy.exitS.set(stop, Math.ceil(choice.totalS))
  for (const [fromStop, choices] of transfer) {
    transferS.set(fromStop, new Map([...choices].map(([toStop, choice]) => [toStop, Math.ceil(choice.inStationS)])))
  }
  return result
}
