import { useEffect, useState } from 'react'
import { deletePosition, listPositions, savePosition } from '../storage/db'
import { nameOrDefault, type SavedPosition } from '../setup/saved'

interface Props {
  /** Changes whenever something was saved elsewhere, so that the list is read again. */
  version: number
  /** The saved position now on the board, if it came from here. */
  currentId: string | null
  onOpen: (position: SavedPosition) => void
  /** Called after a position was removed, with its id. */
  onDeleted: (id: string) => void
}

/** Positions saved from the analysis board: open, rename or delete them. */
export function SavedPositions({ version, currentId, onOpen, onDeleted }: Props) {
  const [positions, setPositions] = useState<SavedPosition[] | null>(null)
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null)
  const [confirming, setConfirming] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  const report = (reason: unknown) => setError(reason instanceof Error ? reason.message : String(reason))
  const reload = () => listPositions().then(setPositions, report)
  useEffect(() => void reload(), [version])

  const rename = async (position: SavedPosition, name: string) => {
    setRenaming(null)
    await savePosition({ ...position, name: nameOrDefault(name) })
    await reload()
  }

  const remove = async (id: string) => {
    setConfirming(null)
    await deletePosition(id)
    onDeleted(id)
    await reload()
  }

  return (
    <section className="card">
      <h2>Saved positions</h2>
      <p className="hint">Kept in this browser, apart from your games. They are not counted in Habits.</p>
      {error && <p className="status error">{error}</p>}
      {positions?.length === 0 && <p className="hint">Nothing saved yet.</p>}
      <ul className="saved">
        {positions?.map((position) => (
          <li key={position.id} className={position.id === currentId ? 'current' : undefined}>
            {renaming?.id === position.id ? (
              <form
                className="row"
                onSubmit={(e) => {
                  e.preventDefault()
                  rename(position, renaming.name).catch(report)
                }}
              >
                <input
                  autoFocus
                  aria-label="New name"
                  value={renaming.name}
                  onChange={(e) => setRenaming({ id: position.id, name: e.target.value })}
                />
                <button className="primary">Save name</button>
                <button type="button" onClick={() => setRenaming(null)}>
                  Cancel
                </button>
              </form>
            ) : (
              <>
                <strong>{position.name}</strong>
                <span className="hint">
                  {position.moves.length > 0 ? `${position.moves.length} moves tried · ` : ''}
                  {new Date(position.savedAt).toLocaleString()}
                </span>
                {position.notes && <span className="notes">{position.notes}</span>}
                <div className="row">
                  <button className="primary" onClick={() => onOpen(position)}>
                    Open
                  </button>
                  <button onClick={() => setRenaming({ id: position.id, name: position.name })}>Rename</button>
                  {confirming === position.id ? (
                    <>
                      <button className="danger" onClick={() => remove(position.id).catch(report)}>
                        Delete for good
                      </button>
                      <button onClick={() => setConfirming(null)}>Keep</button>
                    </>
                  ) : (
                    <button onClick={() => setConfirming(position.id)}>Delete</button>
                  )}
                </div>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
