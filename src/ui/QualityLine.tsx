import { isStillWinning, type MoveGrade } from '../analysis/grade'
import { qualityName, qualitySymbol } from '../explain/notation'
import { useStyle } from './useStyle'

/** `whose` names the mover: "Your", "White's" or "Black's". */
export function QualityLine({ grade, whose }: { grade: MoveGrade; whose: string }) {
  const [style] = useStyle()
  // A weaker move that keeps a clear win is not called a mistake here.
  const gentle = grade.quality !== 'best' && grade.quality !== 'good' && isStillWinning(grade.after)
  const quality = gentle ? 'good' : grade.quality
  return (
    <p className="line">
      <span className={`mark ${quality}`}>{qualitySymbol(quality, style)}</span>{' '}
      <strong>{gentle ? 'Good, but there was better' : qualityName(quality, style)}</strong>. {whose} winning chances: {Math.round(grade.before)}% →{' '}
      {Math.round(grade.after)}%
    </p>
  )
}
