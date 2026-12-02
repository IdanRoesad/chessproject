export interface Candidate {
  /** Move in UCI form, e.g. "e2e4" or "e7e8q". */
  move: string
  /** Centipawns from the side to move's point of view. Mates map to about ±100000. */
  score: number
  multipv: number
  depth: number
  pv: string[]
}

export const MATE_SCORE = 100_000

/** Parses a UCI "info" line. Returns null for lines without a scored principal variation. */
export function parseInfoLine(line: string): Candidate | null {
  if (!line.startsWith('info ') || /\b(lowerbound|upperbound)\b/.test(line)) return null
  const score = line.match(/\bscore (cp|mate) (-?\d+)/)
  const pv = line.match(/ pv (.+)$/)
  if (!score || !pv) return null

  const value = Number(score[2])
  const moves = pv[1].trim().split(/\s+/)
  return {
    move: moves[0],
    score: score[1] === 'cp' ? value : value > 0 ? MATE_SCORE - value : -MATE_SCORE - value,
    multipv: Number(line.match(/\bmultipv (\d+)/)?.[1] ?? 1),
    depth: Number(line.match(/\bdepth (\d+)/)?.[1] ?? 0),
    pv: moves,
  }
}
