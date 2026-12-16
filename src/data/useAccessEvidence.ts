import { useMemo } from 'react'
import type { EneInput } from '../lib/live/eneJoin'
import { ACCESS_INTERIOR_IDS, buildAccessEvidence, type AccessEvidence } from '../lib/route/accessEvidence'
import { useInteriorModels } from './useStationInterior'

const NO_IDS: readonly string[] = []

/** A fixed batch independent of the trip's ends, transfer choices and location fix. */
export function useAccessEvidence(enabled: boolean, hasStreetLeg: boolean, ene: EneInput, nowS: number): AccessEvidence {
  const models = useInteriorModels(enabled && !hasStreetLeg ? ACCESS_INTERIOR_IDS : NO_IDS)
  return useMemo(() => buildAccessEvidence({
    interiors: new Map([...models].map(([id, model]) => [id, model.interior])),
    ene, nowS, hasStreetLeg,
  }), [models, ene, nowS, hasStreetLeg])
}
