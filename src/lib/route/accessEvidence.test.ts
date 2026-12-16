import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { EneOutage } from '../../data/realtime'
import type { StationInterior } from '../../data/stationSchema'
import { transferRoute } from '../interiorTransfer'
import { ENE_MAX_AGE_S, type EneInput } from '../live/eneJoin'
import { buildAccessEvidence, PILOT_STREET_ACCESS, pilotOutageKey } from './accessEvidence'

const interiors = new Map(['L06', 'L08', '635'].map((id) => [
  id, JSON.parse(readFileSync(`public/data/stations/${id}.json`, 'utf8')) as StationInterior,
]))
const nowS = 10000
const fresh: EneInput = {
  configured: true, snapshot: { version: 1, outages: [], dropped: 0, generatedAt: nowS },
  byCode: new Map(), failures: 0, schemaMismatch: false,
}
const build = (ene = fresh, extra: Partial<Parameters<typeof buildAccessEvidence>[0]> = {}) =>
  buildAccessEvidence({ interiors, ene, nowS, hasStreetLeg: false, ...extra })

describe('step-free evidence', () => {
  it('preserves the sourced street-to-platform paths from both committed models', () => {
    const { entry, exit, policy, transfer } = build()
    expect([...entry.keys()]).toEqual(['L08N', 'L08S', 'L03N', 'L03S'])
    expect([...exit.keys()]).toEqual([...entry.keys()])
    for (const path of PILOT_STREET_ACCESS) {
      const board = entry.get(path.stopId)!
      const alight = exit.get(path.stopId)!
      expect(board.connectorIds).toEqual(path.connectorIds)
      expect(alight.connectorIds).toEqual(path.connectorIds)
      expect(board.exit.entranceId).toBe(path.entranceId)
      expect(alight.exit.entranceId).toBe(path.entranceId)
      expect(policy.entryS.get(path.stopId)).toBe(Math.ceil(board.inStationS))
      expect(policy.exitS.get(path.stopId)).toBe(Math.ceil(alight.inStationS))
    }
    expect(entry.get('L03N')?.probable).toBe(true)
    expect(transfer.size).toBe(0)
    expect(policy.transferS.size).toBe(0)
  })

  it('rejects fresh closures, and treats missing, stale, mismatched or partial elevator data as unknown', () => {
    const outage: EneOutage = { code: 'EL358', reason: null, since: 0, returnAt: 10 }
    const closed = build({
      ...fresh, snapshot: { ...fresh.snapshot!, outages: [outage] },
      byCode: new Map([[outage.code, outage]]),
    })
    expect([...closed.entry.keys()]).toEqual(['L03N', 'L03S'])
    expect([...closed.exit.keys()]).toEqual(['L03N', 'L03S'])
    expect(closed.entryAvailability.get('L08N')).toEqual({ status: 'blocked' })
    expect(closed.exitAvailability.get('L08S')).toEqual({ status: 'blocked' })
    for (const ene of [
      { ...fresh, snapshot: null },
      { ...fresh, snapshot: { ...fresh.snapshot!, generatedAt: nowS - ENE_MAX_AGE_S - 1 } },
      { ...fresh, schemaMismatch: true },
      { ...fresh, byCode: null },
      { ...fresh, snapshot: { ...fresh.snapshot!, dropped: 1 } },
      { ...fresh, snapshot: { ...fresh.snapshot!, generatedAt: nowS + 300 } },
    ]) {
      const result = build(ene)
      expect(result.entry.size).toBe(0)
      expect(result.exit.size).toBe(0)
      expect(result.entryAvailability.get('L08N')).toEqual({ status: 'unknown', reason: 'elevator' })
      expect(result.exitAvailability.get('L08S')).toEqual({ status: 'unknown', reason: 'elevator' })
    }
  })

  it('keeps the policy key when unrelated citywide outages change', () => {
    const outage: EneOutage = { code: 'EL100', reason: null, since: 0, returnAt: null }
    const feed = (entries: EneOutage[]): EneInput => ({
      ...fresh, snapshot: { ...fresh.snapshot!, outages: entries },
      byCode: new Map(entries.map((entry) => [entry.code, entry])),
    })
    expect(pilotOutageKey(feed([outage]), nowS)).toBe(pilotOutageKey(fresh, nowS))
    expect(pilotOutageKey(feed([outage, { ...outage, code: 'EL358' }]), nowS)).toBe('EL358')
    expect(pilotOutageKey({ ...fresh, schemaMismatch: true }, nowS)).toBeNull()
  })

  it('requires the documented complete connector order and street entrance, and rejects outside walks', () => {
    const path = PILOT_STREET_ACCESS[0]!
    for (const change of [
      { connectorIds: ['EL359'] }, { connectorIds: ['EL359', 'EL358'] }, { entranceId: 'another-entrance' },
    ]) {
      expect(build(fresh, { streetEvidence: [{ ...path, ...change }] }).entry.size).toBe(0)
    }
    const absent = build(fresh, { interiors: new Map(), streetEvidence: [{ ...path, direction: 'entry' }] })
    expect(absent.entryAvailability.get(path.stopId)).toEqual({ status: 'unknown', reason: 'topology' })
    expect(absent.exitAvailability.has(path.stopId)).toBe(false)
    expect(build(fresh, { hasStreetLeg: true }).entry.size).toBe(0)
  })

  it('allows a documented, elevator-independent paid path with unknown status in its given direction', () => {
    const interior = interiors.get('L08')!
    const route = transferRoute(interior, 'L08N', 'L08S', { stepFree: true })
    if (!route || route === 'no-track') throw new Error('Expected a shared Bedford Av platform')
    expect(route.connectorIds).toEqual([])
    const options = {
      transferEvidence: [{
        file: 'L08', fromStop: 'L08N', toStop: 'L08S', connectorIds: [], areaIds: route.areaIds, source: 'test',
      }],
    }
    const { transfer, policy } = build({ ...fresh, snapshot: null }, options)
    expect(transfer.get('L08N')?.get('L08S')?.connectorIds).toEqual([])
    expect(policy.transferS.get('L08N')?.get('L08S')).toBe(Math.ceil(route.seconds))
    expect(transfer.has('L08S')).toBe(false)
  })
})
