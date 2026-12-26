import { BookText } from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useTranslationSession } from '@/context/TranslationSession'
import { CreatureGuideModal } from '@/features/translate/components/CreatureGuideModal'
import { TermGlossaryModal } from '@/features/translate/components/TermGlossaryModal'
import {
  getTermGlossaryStorageKey,
  loadTermGlossary,
  saveTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT,
  type TermGlossaryEntry
} from '@/utils/termGlossary'

export function TitleBarGlossaryButton(): React.JSX.Element | null {
  const session = useTranslationSession()
  const [glossaryOpen, setGlossaryOpen] = useState(false)
  const [creatureGuideOpen, setCreatureGuideOpen] = useState(false)

  const projectKey = session.storedPath ?? session.inputPath ?? session.modName ?? 'current'
  const glossaryKey = getTermGlossaryStorageKey(projectKey, session.sourceLang, session.targetLang)
  const [entries, setEntries] = useState<TermGlossaryEntry[]>(() => loadTermGlossary(glossaryKey))

  useEffect(() => {
    setEntries(loadTermGlossary(glossaryKey))
  }, [glossaryKey])

  useEffect(() => {
    const sync = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (!detail?.key || detail.key === glossaryKey) {
        setEntries(loadTermGlossary(glossaryKey))
      }
    }
    window.addEventListener(TERM_GLOSSARY_CHANGED_EVENT, sync)
    return () => window.removeEventListener(TERM_GLOSSARY_CHANGED_EVENT, sync)
  }, [glossaryKey])

  if (session.phase !== 'loaded') return null

  const updateEntries = (next: TermGlossaryEntry[]) => {
    setEntries(next)
    try {
      saveTermGlossary(glossaryKey, next)
    } catch {
      // Keep local state if storage is unavailable.
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setGlossaryOpen(true)}
        aria-label="Term Glossary"
        className="flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#15151a)] px-3 text-[12px] leading-none font-medium text-[#d4d5dc] transition-colors hover:bg-[var(--poly-surface-elevated,#212128)] hover:text-white"
      >
        <BookText size={13.5} strokeWidth={1.75} className="shrink-0 text-[#9a9ba6]" />
        <span>Glossary</span>
      </button>

      <TermGlossaryModal
        open={glossaryOpen}
        sourceLang={session.sourceLang}
        targetLang={session.targetLang}
        entries={entries}
        onChange={updateEntries}
        onOpenCreatureGuide={() => {
          setGlossaryOpen(false)
          setCreatureGuideOpen(true)
        }}
        onClose={() => setGlossaryOpen(false)}
      />

      <CreatureGuideModal
        open={creatureGuideOpen}
        targetLang={session.targetLang}
        termGlossary={entries}
        onSaveToGlossary={(entry, translation) => {
          const existing = entries.find(
            (item) => item.source.trim().toLocaleLowerCase() === entry.name.trim().toLocaleLowerCase()
          )
          const next = existing
            ? entries.map((item) => (item.id === existing.id ? { ...item, translation } : item))
            : [...entries, { id: `creature-${entry.id}`, source: entry.name, translation }]
          updateEntries(next)
          toast.success(`${entry.name} saved to Term Glossary`)
        }}
        onClose={() => setCreatureGuideOpen(false)}
      />
    </>
  )
}
