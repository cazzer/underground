/** What the trip panel shows: the ends, the plan's states, messages and journey views. Pure; no fetch, React or storage. */
import type { RouteId, StationId } from '../data/schema'
import { routeSpokenName } from './labels'
import { DEPARTURE_NOW_UNDER_S, stationOfStop } from './live/arrivals'
import { clockNow } from './live/clock'
import { nyClockTime, stopEta, stopEtaSpoken } from './live/trainStops'
import type { PlaceWalkInfo, PlaceWalkInfos } from './placeWalk'
import type { OverlayCounts } from './route/overlay'
import type { TripJourney, TripRideLeg } from './route/plan'
import { isChangeWalk, transferLegKey } from './transferView'
import { journeyKey, journeyKeys } from './tripSelection'

export interface TripEnds {
  from: StationId | null
  to: StationId | null
}

/** Why a plan ran: new ends, the 30 s refresh or a new live snapshot (both silent), or the Retry button. */
export type TripTrigger = 'ends' | 'tick' | 'poll' | 'retry'

interface Settled {
  /** `tripKey` of the ends it answers. */
  key: string
  /** Counts runs the visitor caused (new ends, retry); a refresh keeps its predecessor's. */
  attempt: number
  trigger: TripTrigger
}

export type TripPlanState =
  | { status: 'idle' }
  | { status: 'loading'; key: string }
  /** `sameStation`: both ends are in one complex, so there is nothing to plan. */
  | ({ status: 'ready'; atS: number; journeys: TripJourney[]; sameStation?: boolean; overlay?: OverlayCounts | null } & Settled)
  | ({ status: 'noService'; date: string } & Settled)
  | ({ status: 'error'; message: string } & Settled)

export const tripKey = (from: StationId, to: StationId): string => `${from}>${to}`

/** A station pair worth planning: both set and different. */
export function plannable(ends: TripEnds): ends is { from: StationId; to: StationId } {
  return ends.from !== null && ends.to !== null && ends.from !== ends.to
}

/** Epoch seconds now: the live clock once a snapshot has set it, else the device clock (schedule only). */
export function tripNowS(source: { offsetS: number } | null, perfMs: number, dateMs: number): number {
  return source ? clockNow(source.offsetS, perfMs) : dateMs / 1000
}

const DATE_FORMAT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' })

/** "20261201" to "Tue, Dec 1". */
function formatDate(yyyymmdd: string): string {
  const [y, m, d] = [Number(yyyymmdd.slice(0, 4)), Number(yyyymmdd.slice(4, 6)), Number(yyyymmdd.slice(6, 8))]
  return DATE_FORMAT.format(new Date(Date.UTC(y, m - 1, d)))
}

/**
 * The line under the ends, or null when there is nothing to say (journeys are shown, or a plan is still quiet:
 * "Finding trips…" waits for `showLoading`, so a fast plan never flashes it). A plan for other ends counts as none.
 */
export function tripMessage(ends: TripEnds, plan: TripPlanState, showLoading: boolean): string | null {
  if (ends.from === null) return 'Choose a starting station'
  if (ends.to === null) return 'Choose a destination'
  if (ends.from === ends.to) return 'From and To are the same station'
  const current = plan.status !== 'idle' && plan.key === tripKey(ends.from, ends.to) ? plan : null
  if (current === null || current.status === 'loading') return showLoading ? 'Finding trips…' : null
  switch (current.status) {
    case 'noService':
      return `No timetable for ${formatDate(current.date)}. The schedule may be out of date.`
    case 'error':
      return "Couldn't load the timetable"
    case 'ready':
      if (current.sameStation) return 'From and To are the same station'
      return current.journeys.length === 0 ? 'No trip found between these stations' : null
  }
}

/** Soonest arrival first, then fewest transfers, then earliest departure. */
export function orderJourneys(journeys: readonly TripJourney[]): TripJourney[] {
  return [...journeys].sort((a, b) => a.arriveAt - b.arriveAt || a.transfers - b.transfers || a.departAt - b.departAt)
}

export interface TripNames {
  station: (id: StationId) => string
  /** The route's short name ("L", "4", "FX"). */
  route: (id: RouteId) => string
}

interface PlaceTime {
  stationId: StationId
  name: string
  clock: string
}
export interface RideLegView {
  kind: 'ride'
  routeId: RouteId
  tripId: string
  /** The leg's times are realtime predictions. */
  live: boolean
  /** The train's destination: the pattern's last stop, which may lie past where the rider gets off. */
  headsign: string
  board: PlaceTime
  alight: PlaceTime
  stopsText: string
}
/** A change of trains inside one station; `minutes` is null for a same-platform change (0 s). */
export interface ChangeLegView {
  kind: 'change'
  stationId: StationId
  name: string
  minutes: number | null
  /** `transferLegKey` of the change: the transfer line's key. */
  transferKey: string
}
export interface WalkLegView {
  kind: 'walk'
  /** The station it leaves. */
  from: string
  toStationId: StationId
  to: string
  minutes: number
}
export type LegView = RideLegView | ChangeLegView | WalkLegView

/** Where a journey's times come from: every train live, some, or none. */
export type JourneySource = 'live' | 'mixed' | 'scheduled'
const SOURCE_TEXT: Record<JourneySource, string> = { live: 'Live', mixed: 'Live and scheduled', scheduled: 'Scheduled' }

/** A journey's source by its ride legs (a walk-only journey has no train to be live). */
export function journeySource(j: TripJourney): JourneySource {
  const rides = j.legs.filter((l): l is TripRideLeg => l.kind === 'ride')
  const live = rides.filter((r) => r.live).length
  if (live === 0) return 'scheduled'
  return live === rides.length ? 'live' : 'mixed'
}

export interface JourneyView {
  /** Stable across refreshes: the trips it rides. */
  key: string
  streetTimes: boolean
  departClock: string
  /** "Now" or "4 min". */
  departAway: string
  arriveClock: string
  /** Whole minutes on the clock face, departure to arrival. */
  minutes: number
  transfersText: string
  routes: RouteId[]
  source: JourneySource
  sourceText: string
  legs: LegView[]
  /** The walks to and from a searched place, as the summary says them ("3 min walk first", "arrive about 1:04 on foot");
   *  empty with no place walk. They do not change the router's times above. */
  walkNotes: string[]
  spoken: string
}

const plural = (n: number, word: string): string => `${n} ${word}${n === 1 ? '' : 's'}`
const transfersTextOf = (n: number): string => (n === 0 ? 'No changes' : plural(n, 'change'))
const walkMinutes = (durationS: number): number => Math.max(1, Math.round(durationS / 60))
const aboutMin = (w: PlaceWalkInfo): string => `${w.estimated ? 'about ' : ''}${w.minutes} min`

/** The summary's words for the walks to and from a searched place: what shows (chips) and what is said. */
function placeWalkSummary(j: TripJourney, walks: PlaceWalkInfos): { notes: string[]; spoken: string } {
  const notes: string[] = []
  const said: string[] = []
  if (walks.from) {
    notes.push(`${aboutMin(walks.from)} walk first`)
    said.push(`Starts with a ${walks.from.estimated ? 'roughly ' : ''}${walks.from.minutes}-minute walk from ${walks.from.place}.`)
  }
  if (walks.to) {
    const clock = nyClockTime(j.arriveAt + walks.to.minutes * 60)
    notes.push(`arrive ${walks.to.estimated ? 'about' : 'at'} ${clock} on foot`)
    said.push(`Then a ${walks.to.estimated ? 'roughly ' : ''}${walks.to.minutes}-minute walk to ${walks.to.place}, arriving ${walks.to.estimated ? 'about' : 'at'} ${clock}.`)
  }
  return { notes, spoken: said.length > 0 ? `${said.join(' ')} ` : '' }
}

function legViews(j: TripJourney, names: TripNames): LegView[] {
  const at = (stop: string, time: number): PlaceTime => {
    const stationId = stationOfStop(stop)
    return { stationId, name: names.station(stationId), clock: nyClockTime(time) }
  }
  return j.legs.map((leg, i): LegView => {
    if (leg.kind === 'ride') {
      return {
        kind: 'ride',
        routeId: leg.routeId,
        tripId: leg.tripId,
        live: leg.live === true,
        headsign: names.station(stationOfStop(leg.terminalStop)),
        board: at(leg.boardStop, leg.departAt),
        alight: at(leg.alightStop, leg.arriveAt),
        stopsText: plural(leg.stops.length - 1, 'stop'),
      }
    }
    const toStationId = stationOfStop(leg.toStop)
    const next = j.legs[i + 1]
    // Platforms of one complex (same name, different station ids) are a change too (`isChangeWalk`): "Walk to 14
    // St-Union Sq" after getting off at 14 St-Union Sq would read as a mistake.
    if (isChangeWalk(leg, names.station) && j.legs[i - 1]?.kind === 'ride' && next?.kind === 'ride') {
      const minutes = leg.durationS > 0 ? walkMinutes(leg.durationS) : null
      return { kind: 'change', stationId: toStationId, name: names.station(toStationId), minutes, transferKey: transferLegKey(leg, next) }
    }
    return { kind: 'walk', from: names.station(stationOfStop(leg.fromStop)), toStationId, to: names.station(toStationId), minutes: walkMinutes(leg.durationS) }
  })
}

/**
 * Confirmed step-free summaries include street departure and arrival. Standard ride summaries start at the first
 * train, and walk-only journeys begin with the walk.
 */
export function journeyView(j: TripJourney, nowS: number, names: TripNames, walks: PlaceWalkInfos | null = null): JourneyView {
  const rides = j.legs.filter((l): l is TripRideLeg => l.kind === 'ride')
  const departAt = j.access ? j.departAt : rides[0]?.departAt ?? j.departAt
  const eta = stopEta(departAt, nowS, DEPARTURE_NOW_UNDER_S)
  const minutes = Math.floor(j.arriveAt / 60) - Math.floor(departAt / 60)
  const routes = rides.map((r) => r.routeId)
  const transfersText = transfersTextOf(j.transfers)
  const arriveClock = nyClockTime(j.arriveAt)
  const source = journeySource(j)
  const via = routes.length > 0 ? `: ${routes.map((r) => routeSpokenName(names.route(r))).join(', then ')}` : ''
  const walk = walks === null ? null : placeWalkSummary(j, walks)
  const spoken =
    `Leaves ${stopEtaSpoken(eta)}. Arrives ${arriveClock}. ${plural(minutes, 'minute')}, ${transfersText.toLowerCase()}${via}. ` +
    `${walk?.spoken ?? ''}${SOURCE_TEXT[source]}.`
  return {
    key: journeyKey(j),
    streetTimes: j.access !== undefined,
    departClock: eta.clock,
    departAway: eta.away,
    arriveClock,
    minutes,
    transfersText,
    routes,
    source,
    sourceText: SOURCE_TEXT[source],
    legs: legViews(j, names),
    walkNotes: walk?.notes ?? [],
    spoken,
  }
}

/** The visible and spoken note for a constrained plan. */
export function stepFreePlanMessage(plan: TripPlanState, enabled: boolean, accessNote: string | null): string | null {
  if (!enabled) return null
  if (accessNote !== null) return accessNote
  if (plan.status !== 'ready' || plan.sameStation) return null
  return plan.journeys.length === 0
    ? 'No confirmed step-free trip is available now.'
    : 'Step-free paths use estimated station geometry.'
}

/** What the live region says for a settled plan: the count and the first journey, or the message. */
export function tripAnnouncement(ends: TripEnds, plan: TripPlanState, views: readonly JourneyView[], stepFreeMessage: string | null = null): string {
  const first = views[0]
  if (plan.status !== 'ready' || !first) return stepFreeMessage ?? tripMessage(ends, plan, false) ?? ''
  const summary = `${plural(views.length, 'trip')}. First arrives ${first.arriveClock}, ${plural(first.minutes, 'minute')}, ${first.transfersText.toLowerCase()}.`
  return stepFreeMessage === null ? summary : `${summary} ${stepFreeMessage}`
}

/** Names one visitor-caused run; null while a plan is not settled. */
export function tripAnnounceId(plan: TripPlanState): string | null {
  return plan.status === 'idle' || plan.status === 'loading' ? null : `${plan.key}#${plan.attempt}`
}

/** A settled plan the visitor asked for and has not heard yet; a refresh stays silent. */
export function shouldAnnounceTrip(plan: TripPlanState, lastAnnouncedId: string | null): boolean {
  const id = tripAnnounceId(plan)
  return id !== null && id !== lastAnnouncedId && plan.status !== 'idle' && plan.status !== 'loading' && plan.trigger !== 'tick' && plan.trigger !== 'poll'
}

/** Names for the views from the map's station and route tables. */
export function tripNamesOf(network: {
  stationById: ReadonlyMap<string, { name: string }>
  routeById: ReadonlyMap<string, { shortName: string }>
}): TripNames {
  return {
    station: (id) => network.stationById.get(id)?.name ?? id,
    route: (id) => network.routeById.get(id)?.shortName ?? id,
  }
}

/** The journeys of a ready plan as views; none otherwise. */
export function planViews(plan: TripPlanState, nowS: number, names: TripNames, placeWalks: { key: string; walks: PlaceWalkInfos } | null = null): JourneyView[] {
  if (plan.status !== 'ready') return []
  const keys = journeyKeys(plan.journeys)
  // The place walks are those of the one journey the map draws, so only it says them.
  return plan.journeys.map((j, i) => ({ ...journeyView(j, nowS, names, placeWalks !== null && placeWalks.key === keys[i] ? placeWalks.walks : null), key: keys[i]! }))
}
