/**
 * Everything that decides a move's label. Edit and save: saved reviews are
 * labeled again from their stored evaluations, with no new analysis.
 *
 * "Points" are percentage points of winning chance (0 to 100).
 */
export const REVIEW_SETTINGS = {
  /**
   * Points lost against the computer's move. A move losing less than `excellent` is Excellent, less than
   * `inaccuracy` is Good; from `inaccuracy`, `mistake` and `blunder` up it gets that label.
   * The last three are also used by the Play, Saved games, Habits and Analysis board screens.
   */
  drop: { excellent: 2, inaccuracy: 5, mistake: 10, blunder: 15 },

  /** Great: the computer's move, when it is the only good one. */
  great: {
    /** The next best move must be at least this many points worse... */
    onlyMoveGap: 20,
    /** ...or this many, if it also turns a win into a draw, or a draw into a loss. */
    outcomeGap: 10,
    /** Winning chance from which a position counts as winning, and below which as losing. */
    winningFrom: 70,
    losingBelow: 30,
  },

  /** Brilliant: a sound sacrifice. */
  brilliant: {
    /** Most points the move may lose against the best move. */
    maxDrop: 2,
    /** Pawns' worth of material given up (knight or bishop 3, rook 5). 2 rules out single pawns. */
    minSacrifice: 2,
    /** Not Brilliant if another move already gave this winning chance. */
    alreadyWon: 75,
    /** The mover's winning chance after the move must be at least this. */
    minAfter: 45,
  },

  /** Labels that "Previous mistake" and "Next mistake" stop at. */
  stepThrough: ['mistake', 'blunder'],

  /** Search depth for a new review, and the choices offered. Higher is stronger and much slower. */
  depth: 16,
  depths: [12, 14, 16, 18, 20],
}
