import { useState } from 'react'
import type { SavedGame } from '../game/record'
import { GamesScreen } from './GamesScreen'
import { PlayScreen } from './PlayScreen'
import { ReplayScreen } from './ReplayScreen'
import { useEngineGame } from './useEngineGame'

type View = { name: 'play' } | { name: 'games' } | { name: 'replay'; game: SavedGame }

export function App() {
  // Held here so the game in progress survives visits to other screens.
  const game = useEngineGame()
  const [view, setView] = useState<View>({ name: 'play' })

  return (
    <>
      <nav>
        <button aria-current={view.name === 'play'} onClick={() => setView({ name: 'play' })}>
          Play
        </button>
        <button aria-current={view.name !== 'play'} onClick={() => setView({ name: 'games' })}>
          Saved games
        </button>
      </nav>

      <div hidden={view.name !== 'play'}>
        <PlayScreen game={game} onReview={(saved) => setView({ name: 'replay', game: saved })} />
      </div>

      {view.name === 'games' && (
        <GamesScreen
          onReview={(saved) => setView({ name: 'replay', game: saved })}
          onResume={(saved) => {
            if (saved.id !== game.record?.id) game.resume(saved)
            setView({ name: 'play' })
          }}
          onDeleted={game.discard}
        />
      )}

      {view.name === 'replay' && (
        <ReplayScreen key={view.game.id} game={view.game} onBack={() => setView({ name: 'games' })} />
      )}
    </>
  )
}
