import { ClipboardPen, ClipboardPenLine, NotebookPen, Pencil, Plus, Trash2 } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { AppTooltip } from '@/components/shared/AppTooltip'
import { ModalShell } from '@/components/shared/ModalShell'
import { getNotesStorageKey, NOTES_CHANGED_EVENT, readNotes, writeNotes, type NotesChangedDetail, type UserNote } from '@/utils/notes'
import { renderSource } from '@/utils/renderSource'

function createNoteId(): string {
  return typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2)}`
}

export function NotesButton({ scope, entryKey, entryLabel, legacyScopes = [], globalNotes = false }: {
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
  const tooltip = notes.length
    ? notes.map(note => `Note: ${note.text}`).join('\n')
    : 'Add note'
  const tooltipContent = notes.length ? (
    <span className="block space-y-0.5">
      {notes.map((note) => (
        <span key={note.id} className="block">
          <span className="font-semibold text-[color:var(--poly-accent)]">Note:</span>{' '}
          <span className="text-neutral-200">{note.text}</span>
        </span>
      ))}
    </span>
  ) : undefined

  const button = (
    <button
      type="button"
      aria-label={globalNotes ? `Notes (${notes.length})` : notes.length ? `Notes (${notes.length})` : 'Add note'}
      onClick={(event) => { event.stopPropagation(); setOpen(true) }}
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center transition-colors ${globalNotes
        ? 'h-8 min-w-8 gap-1.5 rounded-lg px-2 text-[11px] font-medium text-[#bcbdc5] hover:bg-[#232326] hover:text-white'
        : `translate-row-ghost-btn h-[26px] w-[26px] rounded-lg ${notes.length ? 'bg-[var(--poly-accent)]/14 text-[var(--poly-accent)] hover:bg-[var(--poly-accent)]/20' : 'text-[#7c7e8a] hover:bg-[var(--poly-surface-elevated,#202026)] hover:text-white'}`}`}
    >
      {globalNotes
        ? notes.length ? <ClipboardPenLine size={14} /> : <ClipboardPen size={14} />
        : <NotebookPen size={13} />}
      {globalNotes && notes.length > 0 && <span className="min-w-3 text-center tabular-nums">{notes.length}</span>}
    </button>
  )

  return (
    <>
      {globalNotes
        ? <AppTooltip label="Notes" placement="bottom" focusable={false}>{button}</AppTooltip>
        : <AppTooltip label={tooltip} content={tooltipContent} focusable={false} multiline>{button}</AppTooltip>}
      {open && <NotesModal notes={notes} entryLabel={entryLabel} onChange={save} onClose={() => setOpen(false)} />}
    </>
  )
}

function NotesModal({ notes, entryLabel, onChange, onClose }: {
  notes: UserNote[]
  entryLabel?: string
  onChange: (notes: UserNote[]) => void
  onClose: () => void
}): React.JSX.Element {
  const [draft, setDraft] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useLayoutEffect(() => {
    const textarea = textareaRef.current
    if (!textarea) return
    textarea.style.height = 'auto'
    const maxHeight = 160
    textarea.style.height = `${Math.min(textarea.scrollHeight, maxHeight)}px`
    textarea.style.overflowY = textarea.scrollHeight > maxHeight ? 'auto' : 'hidden'
  }, [draft])

  const add = () => {
    const text = draft.trim()
    if (!text) return
    onChange([...notes, { id: createNoteId(), text }])
    setDraft('')
  }
  const saveEdit = () => {
    const text = draft.trim()
    if (!editingId || !text) return
    onChange(notes.map(note => note.id === editingId ? { ...note, text } : note))
    setEditingId(null)
    setDraft('')
  }

  return (
    <ModalShell
      open
      title="Notes"
      description={(
        entryLabel === undefined
          ? 'Keep general notes for this workspace.'
          : <span>
              Keep notes for this{' '}
              <AppTooltip
                label={`Entry: ${entryLabel.replace(/<[^>]*>/g, '')}`}
                content={<span className="text-neutral-200">{renderSource(entryLabel)}</span>}
                focusable
                multiline
              >
                <span className="cursor-help text-neutral-500 underline decoration-dotted underline-offset-2 transition-colors hover:text-neutral-300">entry</span>
              </AppTooltip>.
            </span>
      )}
      icon={notes.length > 0 ? <ClipboardPenLine size={18} /> : <ClipboardPen size={18} />}
      sizeClassName="max-h-[85vh] max-w-2xl flex flex-col"
      contentClassName="!p-0 flex min-h-0 flex-1 flex-col overflow-hidden"
      onClose={onClose}
    >
      <div className="shrink-0 border-b border-[var(--poly-border,#1b1b22)] px-5 py-4">
        <form className="grid gap-2.5 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={event => { event.preventDefault(); editingId ? saveEdit() : add() }}>
          <label className="min-w-0 text-[11px] font-medium uppercase tracking-[0.06em] text-[#7c7d85]">
            {editingId ? 'Edit note' : 'New note'}
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={event => setDraft(event.target.value)}
              placeholder={editingId ? 'Edit note…' : 'Write a note…'}
              rows={1}
              className="mt-1.5 block min-h-9 w-full resize-none overflow-hidden rounded-xl border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#131317)] px-3.5 py-2 text-[13.5px] normal-case tracking-normal text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none transition-colors focus:border-[var(--poly-border-strong,#3c3c48)]"
              autoFocus
            />
          </label>
          <div className="flex gap-1.5">
            <button type="submit" disabled={!draft.trim()} className="inline-flex h-9 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45">
              {editingId ? <Pencil size={13} /> : <Plus size={14} />}
              {editingId ? 'Save' : 'Add'}
            </button>
            {editingId && <button type="button" onClick={() => { setEditingId(null); setDraft('') }} className="inline-flex h-9 cursor-pointer items-center rounded-full border border-[var(--poly-border,#24242b)] bg-transparent px-3.5 text-xs font-medium text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white">Cancel</button>}
          </div>
        </form>
      </div>
      <div className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto p-5">
        {notes.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--poly-border,#24242c)] px-4 py-10 text-center text-[13px] text-[#83858f]">
            No notes yet. Add your first note above.
          </div>
        ) : (
          <div className="divide-y divide-[var(--poly-border,#15151a)] overflow-hidden rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#0b0b0e)]">
            {notes.map((note) => (
              <div key={note.id} className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-[var(--poly-surface,#141419)]">
                <div className="min-w-0 flex-1 text-[13.5px]">
                  <span className="whitespace-pre-wrap break-words text-[var(--poly-fg,#f1f1f1)]">{note.text}</span>
                </div>
                <button type="button" aria-label="Edit note" onClick={() => { setEditingId(note.id); setDraft(note.text) }} className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full text-[#7c7d85] transition-colors hover:bg-white/[0.08] hover:text-white"><Pencil size={13.5} /></button>
                <button type="button" aria-label="Delete note" onClick={() => { onChange(notes.filter(item => item.id !== note.id)); if (editingId === note.id) { setEditingId(null); setDraft('') } }} className="flex h-7.5 w-7.5 cursor-pointer items-center justify-center rounded-full text-[#7c7d85] transition-colors hover:bg-red-500/12 hover:text-red-300"><Trash2 size={13.5} /></button>
              </div>
            ))}
          </div>
        )}
      </div>
    </ModalShell>
  )
}
