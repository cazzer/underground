import { useRef } from 'react'
import { boardLineKey, type BoardLine } from '../lib/boardView'
import type { ExitLineView } from '../lib/exitView'
import { routeSpokenName } from '../lib/labels'
import type { PlaceWalkInfos } from '../lib/placeWalk'
import type { Network } from '../lib/network'
import type { TransferLineView } from '../lib/transferView'
import type { StationLayout } from '../data/interiorLoad'
import { journeyItinerary, type StepContext } from '../lib/tripSteps'
import type { JourneyView, LegView, RideLegView } from '../lib/tripView'
import type { JourneyWalkCues, WalkCue } from '../lib/walkCues'
import { RouteChip } from './RouteChip'
import { TripExitLine } from './TripExitLine'
import { TripStepButton } from './TripStepButton'
import { TripTransferLine } from './TripTransferLine'

interface ShowTrainProps {
  leg: RideLegView
  routeName: string
  /** The leg is live and the map draws its train. */
  drawn: boolean
  onShowTrain: (tripId: string) => void
}

/**
 * Once offered, the button stays: a poll that moves the train off the map leaves it as an aria-disabled no-op (the
 * station panel's arrival rows do the same), so focus is never dropped from under the visitor.
 */
function ShowTrain({ leg, routeName, drawn, onShowTrain }: ShowTrainProps) {
  const offered = useRef(false)
  if (drawn) offered.current = true
  if (!offered.current) return null
  return (
    <button
      type="button"
      aria-disabled={drawn ? undefined : true}
      aria-label={`Show train, ${routeName} to ${leg.headsign}`}
      aria-description={drawn ? undefined : "This train isn't on the map right now"}
      onClick={() => drawn && onShowTrain(leg.tripId)}
      className="-ml-2 inline-flex min-h-11 cursor-pointer items-center self-start px-2 text-sm underline hover:text-focus focus-visible:outline-2 focus-visible:outline-focus aria-disabled:cursor-default aria-disabled:text-ink-dim aria-disabled:no-underline aria-disabled:hover:text-ink-dim"
    >
      Show train
    </button>
  )
}

interface WalkDirectionsProps {
  cues?: readonly WalkCue[]
}

function WalkDirections({ cues }: WalkDirectionsProps) {
  if (!cues?.length) return null
  return (
    <ol aria-label="Street directions" className="list-decimal space-y-1 pl-5 pt-1">
      {cues.map((cue, index) => (
        <li key={index}>{cue.instruction} for about {Math.max(5, Math.round(cue.meters / 5) * 5)} meters</li>
      ))}
    </ol>
  )
}

interface LegProps {
  cues?: readonly WalkCue[]
  network: Network
  leg: LegView
  /** The ride says when it gets off (no Exit step follows it with the time), and where when `offPlace` names the station (a walk follows). */
  showOff: boolean
  offPlace: string | null
  /** The journey mixes live and scheduled trains, so a scheduled one says so. */
  mixed: boolean
  drawnKeys: ReadonlySet<string> | null
  onShowTrain: (tripId: string) => void
}

/** A ride (route, headsign, stops and when it gets off, Show train) or a walk; a change is a step, never a leg row. */
function Leg({ network, leg, showOff, offPlace, mixed, drawnKeys, onShowTrain, cues }: LegProps) {
  if (leg.kind === 'change') return null // unreachable: a change is always a step
  if (leg.kind === 'walk') {
    return (
      <li className="text-ink-dim">
        Walk to {leg.to} · {leg.minutes} min
        <WalkDirections cues={cues} />
      </li>
    )
  }
  const route = network.routeById.get(leg.routeId)
  return (
    <li>
      <p className="flex items-center gap-2">
        {route ? <RouteChip route={route} as="span" className="min-w-9 shrink-0 text-center" /> : <span>{leg.routeId}</span>}
        <span className="min-w-0">
          <span className="text-ink-dim">to</span> {leg.headsign}
          {mixed && !leg.live && <span className="text-ink-dim"> · scheduled</span>}
        </span>
      </p>
      <p className="text-sm text-ink-dim">
        {leg.stopsText}
        {showOff && ` · off ${leg.alight.clock}${offPlace !== null ? ` at ${offPlace}` : ''}`}
      </p>
      <ShowTrain leg={leg} routeName={route?.shortName ?? leg.routeId} drawn={leg.live && drawnKeys?.has(leg.tripId) === true} onShowTrain={onShowTrain} />
    </li>
  )
}

export interface JourneyLegsProps {
  network: Network
  view: JourneyView
  drawnKeys: ReadonlySet<string> | null
  onShowTrain: (tripId: string) => void
  exits: ReadonlyMap<string, ExitLineView> | null
  transfers: ReadonlyMap<string, TransferLineView> | null
  /** What the station's interior is (null until the station index is ready): a step says where there is none. */
  layoutOf: (stationId: string) => StationLayout
  /** The way in at the From station, by `boardLineKey` of a journey's first ride: shown under the first Board step. */
  boards: ReadonlyMap<string, BoardLine> | null
  /** The trip end filled from the location fix and not yet picked or focused: its step says to tap it. */
  fixPending: 'from' | 'to' | null
  /** The walks to and from the searched places of the ends, for the journey the map draws: they bracket its rows. */
  placeWalks: PlaceWalkInfos
  walkCues: JourneyWalkCues
  /** The pressed step's key while it holds. */
  activeStep: string | null
  /** A step was pressed: flies to its station and makes it the active step. */
  onStep: (key: string, stationId: string) => void
}

/**
 * The journey as an itinerary in travel order: a Board step, the ride, a Change step per change, the next ride, the Exit
 * step. A step is a button that flies to its station, with the way through it (the change's transfer line, the exit line)
 * beside the button, never inside it.
 */
export function JourneyLegs({ network, view, drawnKeys, onShowTrain, exits, transfers, layoutOf, boards, fixPending, placeWalks, walkCues, activeStep, onStep }: JourneyLegsProps) {
  // Keyed by the first ride and the station it boards at, so a journey that walks to another station first finds none.
  const firstRide = view.legs.find((l): l is RideLegView => l.kind === 'ride')
  const board = firstRide ? (boards?.get(boardLineKey(firstRide.tripId, firstRide.board.stationId)) ?? null) : null
  const ctx: StepContext = {
    streetTimes: view.streetTimes,
    layoutOf,
    routeName: (id) => network.routeById.get(id)?.shortName ?? id,
    routeSpoken: (id) => routeSpokenName(network.routeById.get(id)?.shortName ?? id),
    hasBoardPath: board?.kind === 'path',
    hasExitPath: (tripId) => exits?.has(tripId) === true,
    hasTransferPath: (key) => transfers?.has(key) === true,
    fixPending,
    noWayIn: board?.kind === 'no-entrance',
    placeWalks,
  }
  const rows = journeyItinerary(view.legs, ctx)
  const firstBoard = rows.find((r) => r.kind === 'step' && r.step.kind === 'board')
  return (
    <ol className="flex flex-col gap-2 pb-3 pl-1 text-sm">
      {rows.map((row) => {
        if (row.kind === 'place') {
          return (
            <li key={`place:${row.end}`} className="text-ink-dim">
              <span aria-hidden="true">{row.text}</span>
              <span className="sr-only">{row.spoken}</span>
              <WalkDirections cues={walkCues.places[row.end]} />
            </li>
          )
        }
        if (row.kind === 'leg') {
          return <Leg key={`leg:${row.index}`} network={network} leg={row.leg} cues={walkCues.legs.get(row.index)} showOff={row.showOff} offPlace={row.offPlace} mixed={view.source === 'mixed'} drawnKeys={drawnKeys} onShowTrain={onShowTrain} />
        }
        const { step } = row
        const transfer = step.transferKey !== null ? transfers?.get(step.transferKey) : undefined
        const exit = step.tripId !== null ? exits?.get(step.tripId) : undefined
        return (
          <li key={step.key}>
            <TripStepButton step={step} active={activeStep === step.key} onPress={onStep} />
            {row === firstBoard && board?.kind === 'path' && <TripExitLine view={board.view} />}
            {transfer && <TripTransferLine view={transfer} />}
            {exit && <TripExitLine view={exit} />}
          </li>
        )
      })}
    </ol>
  )
}
