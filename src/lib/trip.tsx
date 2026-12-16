import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { FEATURES } from '../config'
import { useAccessEvidence } from '../data/useAccessEvidence'
import type { EneInput } from './live/eneJoin'
import type { AccessEvidence } from './route/accessEvidence'
import { pilotCovers, stepFreeNote } from './tripAccess'
import { useTripPlan } from '../data/useTripPlan'
import type { StationsFile } from '../data/schema'
import type { ArrivalsSource } from './live/arrivals'
import type { TripJourney } from './route/plan'
import { useFocus } from './focus'
import type { Ground } from './projection'
import { useTrainSelection } from './trainSelection'
import { journeyKeys, reconcileOpened, tripSelection, type OpenedJourney, type TripSelection } from './tripSelection'
import { afterFocus, afterPick, fixEndOf } from './tripFix'
import { activeStepKey } from './tripSteps'
import { plannable, tripKey, type TripEnds, type TripPlanState } from './tripView'

export type TripEnd = keyof TripEnds

/**
 * A searched place an end was picked from: "120 Broadway" beside its nearest station. `ground` is the place's own scene
 * point (what the user searched for, never the location fix; null for "My location", which has none to draw), which the
 * walk between it and the end's station is drawn to. Planning reads `ends` only. Memory only: no URL, storage or log.
 */
export interface TripPlace {
  note: string
  ground: Ground | null
}

export interface TripPlaces {
  from: TripPlace | null
  to: TripPlace | null
}

interface TripValue {
  open: boolean
  ends: TripEnds
  places: TripPlaces
  plan: TripPlanState
  showLoading: boolean
  access: AccessEvidence | null
  setStepFree: (enabled: boolean) => void
  accessNote: string | null
  /** Opens or closes the panel; `start` opens it on new ends. */
  setOpen: (open: boolean) => void
  /** Sets both ends and their notes and opens the panel (a directions pick, `directionsTrip`); `fixStation` is the end
   *  station it filled from the location fix, if any. Equal ends keep the state's identity, so nothing replans. */
  start: (ends: TripEnds, places: TripPlaces, fixStation?: string | null) => void
  /** An end station filled from the location fix that the visitor has neither picked nor focused since; null for none. */
  fixStation: string | null
  /** Which end `fixStation` is: its interior and street files are not fetched for the trip until the visitor focuses or
   *  picks it, since the request would name the fix's nearest station. Null for none. */
  fixEnd: TripEnd | null
  /** Sets an end to a station; `place` is the searched place it is the nearest station to (any station pick clears it). */
  setEnd: (end: TripEnd, stationId: string, place?: TripPlace | null) => void
  swap: () => void
  retry: () => void
  /** Which view the panel shows (none, the list, or one journey's detail) and which journey is selected. */
  selection: TripSelection
  /** The journey the map draws: the opened one, else the first; null with no journeys. */
  selectedJourney: TripJourney | null
  /** Opens a journey (by `journeyKey`) as its own view. */
  openJourney: (key: string) => void
  /** Back from a journey to the list. */
  backToList: () => void
  /** Counts the times the opened journey dropped out of a refreshed plan; `remaining` is how many trips were left. */
  dropped: { seq: number; remaining: number }
  /** The "no longer offered" line shows: a drop in this plan, until the next settled refresh, 6 s, or the visitor opens or goes back. */
  dropNoteShown: boolean
  /** The key of the step (`TripStep.key`) the visitor pressed in the opened journey, while it still holds: the journey is open and its station is the focused one. */
  activeStep: string | null
  /** The lead of the active step's station (what `focusedId` is while it holds), else null. */
  activeStepLead: string | null
  /** A step was pressed: makes it the active step and flies to its station (`select`). */
  stepTo: (key: string, stationId: string) => void
  /** Counts the times the visitor ended the active step (Esc); a step that merely stopped holding does not count. */
  stepEnds: number
  /** Ends the active step only: its station stays focused, with its interior and path, and the camera stays where it is. */
  endStep: () => void
}

/** A step pressed in a journey's detail view, with the lead of its station (`focusedId` at the station while it holds). */
interface StoredStep {
  journeyKey: string | null
  key: string
  leadId: string
}

interface TripProviderProps {
  stations: StationsFile
  /** The latest live snapshot's clock; null before one arrives (the trip then leaves by the device clock). */
  arrivals: ArrivalsSource | null
  ene: EneInput
  children: ReactNode
}

/** How long the visible "no longer offered" line stays. */
const DROP_NOTE_MS = 6000

const TripContext = createContext<TripValue | null>(null)

/**
 * The trip panel's state: whether it is open, its From and To, and the plan for them. Kept in memory for the
 * session (closing the panel keeps the ends); nothing goes to the URL, history or storage. It also holds which journey of
 * the plan is opened (reset when the panel closes), so the map and the panel agree on it.
 */
export function TripProvider({ stations, arrivals, ene, children }: TripProviderProps) {
  const [open, setOpenState] = useState(false)
  const [ends, setEnds] = useState<TripEnds>({ from: null, to: null })
  const [places, setPlaces] = useState<TripPlaces>({ from: null, to: null })
  const [opened, setOpened] = useState<OpenedJourney | null>(null)
  const [dropped, setDropped] = useState({ seq: 0, remaining: 0 })
  const [step, setStep] = useState<StoredStep | null>(null)
  const [stepEnds, setStepEnds] = useState(0)
  const [fixStation, setFixStation] = useState<string | null>(null)
  const { focusedId, select, membersOf } = useFocus()
  // Focusing the fix's station is the visitor's own look at it: from then on it counts as chosen (both are leads).
  useEffect(() => {
    if (afterFocus(fixStation, focusedId) !== fixStation) setFixStation(null)
  }, [fixStation, focusedId])
  const fixEnd = fixEndOf(ends, fixStation)
  const [dropNoteFor, setDropNoteFor] = useState<string | null>(null)
  const dropPlan = useRef<TripPlanState | null>(null)
  const sourceRef = useRef(arrivals)
  useEffect(() => {
    sourceRef.current = arrivals
  }, [arrivals])
  // A train panel or the gone notice in front of the trip panel: it stops refreshing until they go.
  const { selectedSummary, notice } = useTrainSelection()
  const [stepFree, setStepFree] = useState(false)
  const enabled = FEATURES.navigation && stepFree
  const hasStreetLeg = places.from !== null || places.to !== null || fixEnd !== null
  const coveredStations = pilotCovers(ends, membersOf)
  const evidence = useAccessEvidence(enabled && open && coveredStations, hasStreetLeg, ene, arrivals?.offsetS ?? null)
  const access = enabled ? evidence : null
  const accessNote = access && stepFreeNote(ends, hasStreetLeg, coveredStations, membersOf, access)
  const { plan, showLoading, retry } = useTripPlan(
    stations, ends, open && accessNote === null, selectedSummary !== null || notice !== null, sourceRef, arrivals?.snapshot ?? null, access?.policy ?? null,
  )

  const keys = useMemo(() => (plan.status === 'ready' ? journeyKeys(plan.journeys) : []), [plan])
  const planKey = plan.status === 'ready' ? plan.key : null
  const selection = useMemo(() => tripSelection(keys, planKey, opened), [keys, planKey, opened])
  const selectedJourney = plan.status === 'ready' ? (plan.journeys[selection.selectedIndex] ?? null) : null
  const activeStep = activeStepKey(step, selection.openedKey, focusedId)
  const activeStepLead = activeStep !== null ? (step?.leadId ?? null) : null
  // A stored step that no longer holds (another station focused, the journey closed) is dropped, so focusing that station
  // again later is the visitor's own and never counts as the step. `stepTo` sets the step and focus in one batch, so a
  // press never shows up here as not holding.
  useEffect(() => {
    if (step !== null && activeStep === null) setStep(null)
  }, [step, activeStep])

  // A settled plan keeps the opened journey, opens a lone one, or notes that the opened one left. The view itself is
  // derived (`tripSelection`), so a plan that drops it never flashes it; this only saves the result.
  useEffect(() => {
    if (plan.status !== 'ready') return
    const next = reconcileOpened(opened, plan.key, keys, plan.trigger)
    if (next.opened !== opened) setOpened(next.opened)
    if (next.dropped) {
      setDropped((d) => ({ seq: d.seq + 1, remaining: keys.length }))
      setDropNoteFor(plan.key)
      dropPlan.current = plan
    }
  }, [plan, keys, opened])

  // Other ends, whatever the plan's status: nothing stays opened from a pair the visitor left.
  const endsKey = plannable(ends) ? tripKey(ends.from, ends.to) : null
  useEffect(() => {
    setOpened((o) => (o !== null && o.planKey !== endsKey ? null : o))
  }, [endsKey])

  // The drop note lasts until the next settled refresh (a new plan object) or 6 s.
  useEffect(() => {
    if (dropPlan.current !== null && dropPlan.current !== plan) {
      dropPlan.current = null
      setDropNoteFor(null)
    }
  }, [plan])
  useEffect(() => {
    if (dropNoteFor === null) return
    const timer = window.setTimeout(() => setDropNoteFor(null), DROP_NOTE_MS)
    return () => window.clearTimeout(timer)
  }, [dropNoteFor])

  const setOpen = useCallback((next: boolean) => {
    setOpenState(next)
    if (!next) {
      setOpened(null)
      setStep(null)
      setDropNoteFor(null)
    }
  }, [])
  const openJourney = useCallback(
    (key: string) => {
      if (planKey === null) return
      setOpened({ planKey, key })
      setStep(null)
      setDropNoteFor(null)
    },
    [planKey],
  )
  const backToList = useCallback(() => {
    setOpened(null)
    setStep(null)
    setDropNoteFor(null)
  }, [])
  const openedKey = selection.openedKey
  const stepTo = useCallback(
    (key: string, stationId: string) => {
      // `select` focuses the group's lead, which `membersOf` lists first.
      setStep({ journeyKey: openedKey, key, leadId: membersOf(stationId)[0] ?? stationId })
      select(stationId)
    },
    [openedKey, membersOf, select],
  )
  const endStep = useCallback(() => {
    setStep(null)
    setStepEnds((n) => n + 1)
  }, [])
  const start = useCallback((next: TripEnds, notes: TripPlaces, fix: string | null = null) => {
    setEnds((e) => (e.from === next.from && e.to === next.to ? e : next))
    setFixStation(fix)
    setPlaces((p) => (p.from === notes.from && p.to === notes.to ? p : notes))
    setOpenState(true)
  }, [])
  const setEnd = useCallback((end: TripEnd, stationId: string, place: TripPlace | null = null) => {
    setEnds((e) => (e[end] === stationId ? e : { ...e, [end]: stationId }))
    // A pick is a choice; an end it replaces is no longer one (`fixEnd` is derived from the ends).
    setFixStation((f) => afterPick(f, stationId))
    setPlaces((p) => (p[end] === place ? p : { ...p, [end]: place }))
  }, [])
  const swap = useCallback(() => {
    setEnds((e) => ({ from: e.to, to: e.from }))
    setPlaces((p) => ({ from: p.to, to: p.from }))
  }, [])

  const value = useMemo<TripValue>(
    () => ({
      open,
      ends,
      places,
      plan,
      showLoading,
      access,
      accessNote,
      setStepFree,
      setOpen,
      start,
      setEnd,
      swap,
      retry,
      selection,
      selectedJourney,
      openJourney,
      backToList,
      dropped,
      dropNoteShown: dropNoteFor !== null && dropNoteFor === planKey && selection.view !== 'none',
      activeStep,
      activeStepLead,
      stepTo,
      stepEnds,
      endStep,
      fixStation,
      fixEnd,
    }),
    [access, accessNote, fixStation, fixEnd, stepEnds, activeStep, activeStepLead, stepTo, endStep, open, ends, places, plan, showLoading, setOpen, start, setEnd, swap, retry, selection, selectedJourney, openJourney, backToList, dropped, dropNoteFor, planKey],
  )
  return <TripContext.Provider value={value}>{children}</TripContext.Provider>
}

export function useTrip(): TripValue {
  const value = useContext(TripContext)
  if (!value) throw new Error('useTrip must be used inside <TripProvider>')
  return value
}
