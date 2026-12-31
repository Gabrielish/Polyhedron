import {
  Check,
  ClipboardPen,
  ClipboardPenLine,
  Info,
  ListTodo,
  NotebookPen,
  Pencil,
  Plus,
  Trash2,
  Undo2,
  X
} from 'lucide-react'
import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { ModalShell } from '@/components/shared/ModalShell'
import {
  getNotesStorageKey,
  NOTES_CHANGED_EVENT,
  readNotes,
  writeNotes,
  type NotesChangedDetail,
  type UserNote
} from '@/utils/notes'
import { renderSource } from '@/utils/renderSource'

function createNoteId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export const NotesButton = memo(function NotesButton({
  scope,
  entryKey,
  entryLabel,
  legacyScopes = [],
  globalNotes = false
}: {
  scope: string
  entryKey: string
  entryLabel?: string
  legacyScopes?: string[]
  globalNotes?: boolean
}): React.JSX.Element {
  const storageKey = getNotesStorageKey(scope, entryKey)
  const [notes, setNotes] = useState<UserNote[]>(() => {
    if (window.localStorage.getItem(storageKey) !== null) return readNotes(storageKey)
    for (const legacyScope of legacyScopes) {
      const legacyKey = getNotesStorageKey(legacyScope, entryKey)
      if (window.localStorage.getItem(legacyKey) === null) continue
      const migrated = readNotes(legacyKey)
      writeNotes(storageKey, migrated)
      return migrated
    }
    return readNotes(storageKey)
  })
  const [open, setOpen] = useState(false)

  useEffect(() => {
    const refresh = (event: Event) => {
      const detail = (event as CustomEvent<NotesChangedDetail>).detail
      if (event instanceof StorageEvent || detail?.key === storageKey) {
        setNotes(readNotes(storageKey))
      }
    }
    window.addEventListener(NOTES_CHANGED_EVENT, refresh)
    window.addEventListener('storage', refresh)
    return () => {
      window.removeEventListener(NOTES_CHANGED_EVENT, refresh)
      window.removeEventListener('storage', refresh)
    }
  }, [storageKey])

  const save = (next: UserNote[]) => {
    setNotes(next)
    writeNotes(storageKey, next)
  }

  const openCount = notes.filter((note) => !note.done).length
  const tooltip = notes.length
    ? notes.map((note) => `Note: ${note.text}`).join('\n')
    : 'Add note'
  const tooltipContent = notes.length ? (
    <span className="block space-y-0.5">
      {notes.map((note) => (
        <span key={note.id} className="block">
          <span className="font-semibold text-[color:var(--poly-accent)]">Note:</span>{' '}
          <span className="text-[var(--poly-fg,#e5e7eb)]">{note.text}</span>
        </span>
      ))}
    </span>
  ) : undefined

  const button = (
    <button
      type="button"
      aria-label={
        globalNotes
          ? openCount > 0
            ? `To-Do List (${openCount} open)`
            : 'To-Do List'
          : notes.length
            ? `Notes (${notes.length})`
            : 'Add note'
      }
      onClick={(event) => {
        event.stopPropagation()
        event.currentTarget.blur()
        setOpen(true)
      }}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center transition-colors focus:outline-none ${
        globalNotes
          ? 'h-8 min-w-8 gap-1.5 rounded-lg px-2 text-[11px] font-medium text-[var(--poly-fg-soft,#bcbdc5)] hover:bg-[var(--poly-surface-elevated,#232326)] hover:text-[var(--poly-fg,#ffffff)]'
          : `translate-row-ghost-btn h-[26px] w-[26px] rounded-full ${
              notes.length
                ? 'bg-[var(--poly-accent)]/14 text-[var(--poly-accent)] hover:bg-[var(--poly-accent)]/20'
                : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'
            }`
      }`}
    >
      {globalNotes ? (
        <ListTodo size={14.5} />
      ) : (
        <NotebookPen size={13} />
      )}
      {globalNotes && openCount > 0 && (
        <span className="min-w-3 text-center tabular-nums">{openCount}</span>
      )}
    </button>
  )

  return (
    <>
      {globalNotes ? (
        <AppTooltip
          label={openCount > 0 ? `To-Do List (${openCount} open)` : 'To-Do List'}
          placement="bottom"
          focusable={false}
        >
          {button}
        </AppTooltip>
      ) : (
        <AppTooltip label={tooltip} content={tooltipContent} focusable={false} multiline>
          {button}
        </AppTooltip>
      )}
      {open && (
        <NotesModal
          notes={notes}
          entryLabel={entryLabel}
          isTodoList={globalNotes}
          onChange={save}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  )
})

type NotesFilter = 'all' | 'open' | 'done'

function NotesModal({
  notes,
  entryLabel,
  isTodoList,
  onChange,
  onClose
}: {
  notes: UserNote[]
  entryLabel?: string
  isTodoList: boolean
  onChange: (notes: UserNote[]) => void
  onClose: () => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const [filter, setFilter] = useState<NotesFilter>('all')
  const [editingId, setEditingId] = useState<string | null>(null)
  const [editDraft, setEditDraft] = useState('')
  const [deletedUndo, setDeletedUndo] = useState<{ label: string; snapshot: UserNote[] } | null>(null)
  const undoTimerRef = useRef<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const editTextareaRef = useRef<HTMLTextAreaElement>(null)

  const openCount = notes.filter((note) => !note.done).length
  const doneCount = notes.length - openCount

  useEffect(() => {
    if (doneCount === 0 && filter !== 'all') setFilter('all')
  }, [doneCount, filter])

  useEffect(
    () => () => {
      if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    },
    []
  )

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = 140
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [draft])

  useLayoutEffect(() => {
    const textarea = editTextareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = 160
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [editDraft, editingId])

  const scheduleUndo = (label: string, snapshot: UserNote[]) => {
    setDeletedUndo({ label, snapshot })
    if (undoTimerRef.current !== null) window.clearTimeout(undoTimerRef.current)
    undoTimerRef.current = window.setTimeout(() => {
      setDeletedUndo(null)
      undoTimerRef.current = null
    }, 5500)
  }

  const add = () => {
    const text = draft.trim()
    if (!text) return
    onChange([{ id: createNoteId(), text }, ...notes])
    setDraft('')
    if (filter === 'done') setFilter('all')
  }

  const toggleDone = (id: string) => {
    onChange(
      notes.map((note) =>
        note.id === id
          ? note.done
            ? { id: note.id, text: note.text }
            : { id: note.id, text: note.text, done: true }
          : note
      )
    )
  }

  const startEdit = (note: UserNote) => {
    setEditingId(note.id)
    setEditDraft(note.text)
    window.requestAnimationFrame(() => {
      editTextareaRef.current?.focus()
      const len = note.text.length
      editTextareaRef.current?.setSelectionRange(len, len)
    })
  }

  const commitEdit = () => {
    if (!editingId) return
    const text = editDraft.trim()
    if (!text) {
      setEditingId(null)
      setEditDraft('')
      return
    }
    onChange(notes.map((note) => (note.id === editingId ? { ...note, text } : note)))
    setEditingId(null)
    setEditDraft('')
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditDraft('')
  }

  const removeNote = (note: UserNote) => {
    const snapshot = [...notes]
    onChange(notes.filter((item) => item.id !== note.id))
    if (editingId === note.id) cancelEdit()
    scheduleUndo(isTodoList ? 'Task removed' : 'Note removed', snapshot)
  }

  const clearCompleted = () => {
    if (doneCount === 0) return
    const snapshot = [...notes]
    onChange(notes.filter((note) => !note.done))
    scheduleUndo(
      doneCount === 1 ? '1 completed item cleared' : `${doneCount} completed items cleared`,
      snapshot
    )
  }

  const handleUndoDelete = () => {
    if (!deletedUndo) return
    if (undoTimerRef.current !== null) {
      window.clearTimeout(undoTimerRef.current)
      undoTimerRef.current = null
    }
    onChange(deletedUndo.snapshot)
    setDeletedUndo(null)
  }

  const visibleNotes = (() => {
    if (!isTodoList) return notes
    if (filter === 'open') return notes.filter((note) => !note.done)
    if (filter === 'done') return notes.filter((note) => note.done)
    return [...notes.filter((note) => !note.done), ...notes.filter((note) => note.done)]
  })()

  return (
    <ModalShell
      open
      title={
        <span className="inline-flex items-center gap-2">
          <span>{isTodoList ? 'To-Do List' : 'Notes'}</span>
          {!isTodoList && entryLabel !== undefined && (
            <AppTooltip
              label={`Entry: ${entryLabel.replace(/<[^>]*>/g, '')}`}
              content={
                <span className="text-[var(--poly-fg-soft,#d4d5dc)]">
                  {renderSource(entryLabel)}
                </span>
              }
              placement="bottom"
              focusable
              multiline
            >
              <span
                tabIndex={0}
                aria-label="Preview entry source"
                className="inline-flex h-5 w-5 cursor-help items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-[var(--poly-fg,#f1f1f1)] focus:outline-none"
              >
                <Info size={13.5} strokeWidth={1.85} />
              </span>
            </AppTooltip>
          )}
          {notes.length > 0 && (
            <span className="shrink-0 rounded-full border border-[var(--poly-border,#22222a)] bg-[var(--poly-surface,#131318)] px-2.5 py-0.5 text-[11px] font-medium tabular-nums text-[#8b8d98]">
              {isTodoList && doneCount > 0 ? `${openCount}/${notes.length}` : notes.length}
            </span>
          )}
        </span>
      }
      icon={
        isTodoList ? (
          <ListTodo size={16} strokeWidth={1.8} className="text-[#9a9ca8]" />
        ) : notes.length > 0 ? (
          <ClipboardPenLine size={16} strokeWidth={1.8} className="text-[#9a9ca8]" />
        ) : (
          <ClipboardPen size={16} strokeWidth={1.8} className="text-[#9a9ca8]" />
        )
      }
      sizeClassName={
        isTodoList
          ? 'max-h-[84vh] max-w-[740px] flex flex-col'
          : 'max-h-[78vh] max-w-[520px] flex flex-col'
      }
      contentClassName="!p-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      onClose={onClose}
    >
      {/* Compact inline add composer */}
      <div className="shrink-0 space-y-2.5 border-b border-[var(--poly-border,#1b1b22)] px-5 py-3.5">
        <form
          className="flex items-start gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            add()
          }}
        >
          <textarea
            ref={textareaRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault()
                add()
              }
            }}
            placeholder={
              isTodoList
                ? 'Add a task… (Enter to add)'
                : 'Write a note… (Enter to add)'
            }
            rows={1}
            autoFocus
            className="block min-h-[36px] flex-1 resize-none overflow-hidden rounded-xl border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 py-2 text-[13px] leading-snug text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
          />
          <button
            type="submit"
            disabled={!draft.trim()}
            className="inline-flex h-9 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[12px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Plus size={13.5} strokeWidth={2} />
            Add
          </button>
        </form>

        {isTodoList && doneCount > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Filter notes"
              className="inline-flex items-center gap-0.5 rounded-full border border-[var(--poly-border,#22242d)] bg-[var(--poly-surface-deep,#0b0c10)] p-0.5"
            >
              {(
                [
                  { id: 'all', label: `All (${notes.length})` },
                  { id: 'open', label: `Open (${openCount})` },
                  { id: 'done', label: `Done (${doneCount})` }
                ] as const
              ).map((tab) => {
                const active = filter === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`h-6 cursor-pointer rounded-full px-2.5 text-[11px] font-medium transition-colors ${
                      active
                        ? 'bg-[var(--poly-surface-elevated,#23252f)] text-[var(--poly-fg,#ffffff)]'
                        : 'text-[#838592] hover:text-[var(--poly-fg,#f1f1f1)]'
                    }`}
                  >
                    {tab.label}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={clearCompleted}
              className="inline-flex h-6.5 cursor-pointer items-center gap-1 rounded-full px-2.5 text-[11px] font-medium text-[#838592] transition-colors hover:bg-red-500/12 hover:text-red-400"
            >
              <Trash2 size={11.5} />
              Clear done
            </button>
          </div>
        )}
      </div>

      {/* Notes checklist with inline editing */}
      <div className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {visibleNotes.length === 0 ? (
          <div className="py-10 text-center text-[12.5px] text-[#7c7e8a]">
            {notes.length === 0
              ? isTodoList
                ? 'No tasks yet.'
                : 'No notes yet.'
              : filter === 'open'
                ? 'All tasks completed.'
                : 'No completed tasks yet.'}
          </div>
        ) : (
          <div className="divide-y divide-[var(--poly-border,#181920)] overflow-hidden rounded-2xl border border-[var(--poly-border,#1e1f27)] bg-[var(--poly-surface-deep,#0c0c10)]">
            {visibleNotes.map((note) => {
              const isEditingRow = editingId === note.id
              return (
                <div
                  key={note.id}
                  onDoubleClick={() => {
                    if (!isEditingRow) startEdit(note)
                  }}
                  className="group flex items-start gap-2.5 px-3.5 py-2.5 transition-colors hover:bg-[var(--poly-surface,#141419)]"
                >
                  {isEditingRow ? (
                    <div className="flex min-w-0 flex-1 items-start gap-1.5">
                      <textarea
                        ref={editTextareaRef}
                        value={editDraft}
                        onChange={(event) => setEditDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            commitEdit()
                          } else if (event.key === 'Escape') {
                            event.preventDefault()
                            event.stopPropagation()
                            cancelEdit()
                          }
                        }}
                        rows={1}
                        className="block min-h-[32px] flex-1 resize-none overflow-hidden rounded-lg border border-[var(--poly-border-strong,#3c3c48)] bg-[var(--poly-bg,#09090c)] px-2.5 py-1.5 text-[13px] leading-snug text-[var(--poly-fg,#f1f1f1)] outline-none"
                      />
                      <button
                        type="button"
                        aria-label="Save note"
                        onClick={commitEdit}
                        className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-emerald-400 transition-colors hover:bg-emerald-500/15"
                      >
                        <Check size={13.5} strokeWidth={2.2} />
                      </button>
                      <button
                        type="button"
                        aria-label="Cancel edit"
                        onClick={cancelEdit}
                        className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-[var(--poly-fg,#ffffff)]"
                      >
                        <X size={13.5} strokeWidth={2} />
                      </button>
                    </div>
                  ) : (
                    <>
                      {isTodoList && (
                        <button
                          type="button"
                          role="checkbox"
                          aria-checked={Boolean(note.done)}
                          aria-label={note.done ? 'Mark as not done' : 'Mark as done'}
                          onClick={() => toggleDone(note.id)}
                          style={
                            note.done
                              ? {
                                  borderColor: 'var(--poly-accent)',
                                  backgroundColor: 'var(--poly-accent)',
                                  color: 'var(--poly-accent-contrast, #0b0c10)'
                                }
                              : undefined
                          }
                          className={`mt-[3px] flex h-[17px] w-[17px] shrink-0 cursor-pointer items-center justify-center rounded-full border transition-colors ${
                            note.done
                              ? ''
                              : 'border-[var(--poly-border-strong,#353744)] bg-transparent hover:border-[var(--poly-accent)]'
                          }`}
                        >
                          {note.done && <Check size={11} strokeWidth={2.75} />}
                        </button>
                      )}
                      <div className="min-w-0 flex-1 py-0.5 text-[13px] leading-relaxed">
                        <span
                          className={`whitespace-pre-wrap break-words transition-colors ${
                            isTodoList && note.done
                              ? 'line-through text-[var(--poly-muted,#7c7e8a)] opacity-70'
                              : 'text-[var(--poly-fg,#e8e9ef)]'
                          }`}
                        >
                          {note.text}
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100">
                        <AppTooltip label="Edit" placement="top" focusable={false}>
                          <button
                            type="button"
                            aria-label="Edit note"
                            onClick={() => startEdit(note)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-[var(--poly-surface-elevated,#23232c)] hover:text-[var(--poly-fg,#ffffff)]"
                          >
                            <Pencil size={13} />
                          </button>
                        </AppTooltip>
                        <AppTooltip label="Delete" placement="top" focusable={false}>
                          <button
                            type="button"
                            aria-label="Delete note"
                            onClick={() => removeNote(note)}
                            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full text-[#7c7e8a] transition-colors hover:bg-red-500/14 hover:text-red-400"
                          >
                            <Trash2 size={13} />
                          </button>
                        </AppTooltip>
                      </div>
                    </>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Delete / Clear Undo bar */}
      {deletedUndo && (
        <div className="flex shrink-0 items-center justify-between gap-3 border-t border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0c0c10)] px-5 py-2.5 text-[12px]">
          <span className="inline-flex min-w-0 items-center gap-2 text-[#9a9ca8]">
            <Trash2 size={13} className="shrink-0 text-red-400" />
            <span className="truncate">{deletedUndo.label}</span>
          </span>
          <button
            type="button"
            onClick={handleUndoDelete}
            className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3 text-[11.5px] font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
          >
            <Undo2 size={12} strokeWidth={2} />
            Undo
          </button>
        </div>
      )}
    </ModalShell>
  )
}
