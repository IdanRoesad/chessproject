import { useEffect, useState } from 'react'
import { outcomeText, playerNames, type SavedGame } from '../game/record'
import { deleteGame, listGames, loadAnalysis } from '../storage/db'
import { downloadPgn } from './exportPgn'

interface Props {
  onReview: (game: SavedGame) => void
  onResume: (game: SavedGame) => void
  onDeleted: (id: string) => void
}

export function GamesScreen({ onReview, onResume, onDeleted }: Props) {
  const [games, setGames] = useState<SavedGame[] | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const report = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason))

  useEffect(() => {
    listGames().then(setGames).catch(report)
  }, [])

  const remove = async (id: string) => {
    onDeleted(id)
    await deleteGame(id)
    setGames(await listGames())
  }

  return (
    <main>
      <section className="card games">
        <h2>Saved games</h2>
        <p className="hint">Games are stored in this browser. Export to PGN to keep a copy elsewhere.</p>
        {error && <p className="status error">{error}</p>}
        {games?.length === 0 && <p>No saved games yet. A game is saved once you make a move.</p>}
        <ul>
          {games?.map((game) => {
            const { white, black } = playerNames(game)
            const result = outcomeText(game)
            return (
              <li key={game.id}>
                <div>
                  <strong>
                    {white} vs {black}
                  </strong>
                  <div className="hint">
                    {result} · {Math.ceil(game.moves.length / 2)} moves ·{' '}
                    {new Date(game.createdAt).toLocaleString()}
                  </div>
                </div>
                <div className="row">
                  <button className="primary" onClick={() => onReview(game)}>
                    Review
                  </button>
                  {result === 'Unfinished' && <button onClick={() => onResume(game)}>Resume</button>}
                  <button
                    onClick={() => loadAnalysis(game.id).then((a) => downloadPgn(game, a.positions)).catch(report)}
                  >
                    Export PGN
                  </button>
                  {confirming === game.id ? (
                    <>
                      <button className="danger" onClick={() => remove(game.id).catch(report)}>
                        Delete for good
                      </button>
                      <button onClick={() => setConfirming(null)}>Keep</button>
                    </>
                  ) : (
                    <button onClick={() => setConfirming(game.id)}>Delete</button>
                  )}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
    </main>
  )
}
