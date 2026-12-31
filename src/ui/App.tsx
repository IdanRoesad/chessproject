import { useState } from 'react'
import type { SavedGame } from '../game/record'
import { AnalysisScreen } from './AnalysisScreen'
import { GamesScreen } from './GamesScreen'
import { HabitsScreen } from './HabitsScreen'
import { PlayScreen } from './PlayScreen'
import { ReplayScreen } from './ReplayScreen'
import { ReviewScreen, type BoardRequest, type OpenReview } from './ReviewScreen'
import { useEngineGame } from './useEngineGame'
import { useMatch } from './useMatch'
import { useStyle } from './useStyle'
import { WatchScreen } from './WatchScreen'

type View =
  | { name: 'play' }
  | { name: 'watch' }
  | { name: 'analysis' }
  | { name: 'review' }
  | { name: 'games' }
  | { name: 'habits' }
  | { name: 'replay'; game: SavedGame; ply?: number; from: 'games' | 'habits' }

export function App() {
  // Held here so the game in progress survives visits to other screens.
  const game = useEngineGame()
  const match = useMatch()
  const [style, setStyle] = useStyle()
  const [view, setView] = useState<View>({ name: 'play' })
  const [boardRequest, setBoardRequest] = useState<BoardRequest | null>(null)
  const [openReview, setOpenReview] = useState<OpenReview | null>(null)
  const show = (next: View) => {
    // An engine match should not run on unseen.
    if (next.name !== 'watch') match.pause()
    setView(next)
  }

  const section = view.name === 'replay' ? view.from : view.name

  return (
    <>
      <nav>
        <button aria-current={view.name === 'play'} onClick={() => show({ name: 'play' })}>
          Play
        </button>
        <button aria-current={view.name === 'watch'} onClick={() => show({ name: 'watch' })}>
          Engine vs engine
        </button>
        <button aria-current={view.name === 'analysis'} onClick={() => show({ name: 'analysis' })}>
          Analysis board
        </button>
        <button aria-current={view.name === 'review'} onClick={() => show({ name: 'review' })}>
          Game review
        </button>
        <button aria-current={section === 'games'} onClick={() => show({ name: 'games' })}>
          Saved games
        </button>
        <button aria-current={section === 'habits'} onClick={() => show({ name: 'habits' })}>
          Habits
        </button>
        <label className="choice setting">
          Moves written as
          <select value={style} onChange={(e) => setStyle(e.target.value === 'chess' ? 'chess' : 'plain')}>
            <option value="plain">Plain words</option>
            <option value="chess">Chess notation</option>
          </select>
        </label>
      </nav>

      <div hidden={view.name !== 'play'}>
        <PlayScreen
          game={game}
          active={view.name === 'play'}
          onReview={(saved) => setView({ name: 'replay', game: saved, from: 'games' })}
        />
      </div>

      {view.name === 'watch' && <WatchScreen match={match} />}

      {/* Kept mounted, so that the position being studied survives visits to other screens. */}
      <div hidden={view.name !== 'analysis'}>
        <AnalysisScreen active={view.name === 'analysis'} currentGame={game.moves} request={boardRequest} />
      </div>

      {/* Kept mounted, so that an analysis carries on while other screens are shown. */}
      <div hidden={view.name !== 'review'}>
        <ReviewScreen
          active={view.name === 'review'}
          open={openReview}
          onBoard={(request) => {
            setBoardRequest(request)
            show({ name: 'analysis' })
          }}
        />
      </div>

      {view.name === 'games' && (
        <GamesScreen
          onReview={(saved) => setView({ name: 'replay', game: saved, from: 'games' })}
          onResume={(saved) => {
            if (saved.id !== game.record?.id) game.resume(saved)
            setView({ name: 'play' })
          }}
          onDeleted={game.discard}
        />
      )}

      {view.name === 'habits' && (
        <HabitsScreen
          onShow={(saved, ply) => {
            // An imported game is shown where it was reviewed.
            if (saved.imported) {
              setOpenReview({ id: saved.id, ply })
              show({ name: 'review' })
            } else setView({ name: 'replay', game: saved, ply, from: 'habits' })
          }}
        />
      )}

      {view.name === 'replay' && (
        <ReplayScreen
          key={view.game.id}
          game={view.game}
          startPly={view.ply}
          backLabel={view.from === 'habits' ? 'Habits' : 'Saved games'}
          onBack={() => setView({ name: view.from } as View)}
        />
      )}
    </>
  )
}
