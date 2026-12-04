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
      className={`inline-flex shrink-0 cursor-pointer items-center justify-center rounded transition-colors ${globalNotes
        ? 'h-8 min-w-8 gap-1.5 px-2 text-[11px] font-medium text-neutral-500 hover:bg-white/5 hover:text-neutral-200'
        : `h-6 w-6 border ${notes.length ? 'border-[var(--poly-accent)]/30 bg-[var(--poly-accent)]/5 text-[var(--poly-accent)] hover:border-[var(--poly-accent)]/60' : 'border-[#1f2329] bg-[#131518] text-neutral-500 hover:border-[#2a2f37] hover:text-neutral-200'}`}`}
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
      <div className="shrink-0 border-b border-[#2a2c34] p-5">
        <form className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end" onSubmit={event => { event.preventDefault(); editingId ? saveEdit() : add() }}>
          <label className="min-w-0 text-xs font-semibold uppercase tracking-[0.08em] text-neutral-500">
            {editingId ? 'Edit note' : 'New note'}
            <textarea
              ref={textareaRef}
              value={draft}
              onChange={event => setDraft(event.target.value)}
              placeholder={editingId ? 'Edit note…' : 'Write a note…'}
              rows={1}
              className="mt-1.5 block min-h-10 w-full resize-none overflow-hidden rounded-lg border border-[#34343e] bg-[#0f1013] px-3 py-2 text-sm normal-case tracking-normal text-neutral-100 outline-none transition focus:border-amber-500/70"
              autoFocus
            />
          </label>
          <div className="flex gap-2">
            <button type="submit" disabled={!draft.trim()} className="accent-solid-button inline-flex h-10 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40">
              {editingId ? <Pencil size={15} /> : <Plus size={16} />}
              {editingId ? 'Save' : 'Add'}
            </button>
            {editingId && <button type="button" onClick={() => { setEditingId(null); setDraft('') }} className="h-10 rounded-lg border border-[#34343e] px-3 text-sm text-neutral-400 transition hover:text-white">Cancel</button>}
          </div>
        </form>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-5 pt-3">
        {notes.map((note) => (
          <div key={note.id} className="flex items-center gap-3 rounded-xl border border-[#2c2e37] bg-[#1b1c21] px-3 py-2.5">
            <div className="min-w-0 flex-1 text-sm">
              <span className="whitespace-pre-wrap break-words font-medium text-neutral-100">{note.text}</span>
            </div>
            <button type="button" aria-label="Edit note" onClick={() => { setEditingId(note.id); setDraft(note.text) }} className="rounded-md p-1.5 text-neutral-500 transition hover:bg-white/5 hover:text-white"><Pencil size={15} /></button>
            <button type="button" aria-label="Delete note" onClick={() => { onChange(notes.filter(item => item.id !== note.id)); if (editingId === note.id) { setEditingId(null); setDraft('') } }} className="rounded-md p-1.5 text-neutral-500 transition hover:bg-red-500/10 hover:text-red-300"><Trash2 size={15} /></button>
          </div>
        ))}
        {notes.length === 0 && <div className="rounded-xl border border-dashed border-[#34343e] px-4 py-10 text-center text-sm text-neutral-500">No notes yet. Add your first note above.</div>}
      </div>
    </ModalShell>
  )
}
