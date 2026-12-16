interface IndoorDirectionsProps {
  cues?: readonly string[]
}

export function IndoorDirections({ cues }: IndoorDirectionsProps) {
  if (!cues?.length) return null
  return (
    <ol aria-label="Station directions" className="list-decimal space-y-1 pl-5 pt-1 text-sm text-ink-dim">
      {cues.map((cue, index) => <li key={index}>{cue}</li>)}
    </ol>
  )
}
