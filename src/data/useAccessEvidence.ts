import { useEffect, useMemo, useState } from 'react'
import { ENE_MAX_AGE_S, eneNowS, type EneInput } from '../lib/live/eneJoin'
import { ACCESS_INTERIOR_IDS, buildAccessEvidence, knowsElevatorStatus, type AccessEvidence } from '../lib/route/accessEvidence'
import { useInteriorModels } from './useStationInterior'

const NO_IDS: readonly string[] = []

/** A fixed batch independent of the trip's ends, transfer choices and location fix. */
export function useAccessEvidence(
  enabled: boolean, hasStreetLeg: boolean, ene: EneInput, offsetS: number | null,
): AccessEvidence {
  const active = enabled && !hasStreetLeg
  const models = useInteriorModels(active ? ACCESS_INTERIOR_IDS : NO_IDS)
  const [, clockChanged] = useState(0)
  const nowS = eneNowS(offsetS, performance.now(), Date.now())
  const statusKnown = knowsElevatorStatus(ene, nowS)
  const generatedAt = ene.snapshot?.generatedAt
  useEffect(() => {
    if (!active || generatedAt === undefined) return
    const now = eneNowS(offsetS, performance.now(), Date.now())
    const delay = (generatedAt + ENE_MAX_AGE_S - now) * 1000 + 10
    if (delay <= 0) {
      clockChanged((n) => n + 1)
      return
    }
    const timer = window.setTimeout(() => clockChanged((n) => n + 1), delay)
    return () => window.clearTimeout(timer)
  }, [active, generatedAt, offsetS])

  // Snapshot time and outage wording change on polls even when every path stays available.
  const unavailable = statusKnown ? [...ene.byCode!.keys()].sort().join(',') : null
  return useMemo(() => buildAccessEvidence({
    interiors: new Map([...models].map(([id, model]) => [id, model.interior])),
    ene, nowS, hasStreetLeg,
  }), [models, unavailable, hasStreetLeg])
}
