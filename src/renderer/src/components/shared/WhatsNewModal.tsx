import { BookText, ChevronDown, FlaskConical, History, NotebookPen, ScanSearch, SlidersHorizontal, Sparkles, Swords } from 'lucide-react'
import { useState } from 'react'
import { ModalShell } from './ModalShell'

export function WhatsNewModal({ open, version, onClose }: { open: boolean; version: string; onClose: () => void }): React.JSX.Element | null {
  const [showPreviousRelease, setShowPreviousRelease] = useState(false)
  const releaseVersion = version || '1.0.3'
  return (
    <ModalShell
      open={open}
      title={`What's new in v${releaseVersion}`}
      description="Highlights from the latest Polyhedron release."
      sizeClassName="max-w-2xl"
      panelClassName="flex max-h-[min(720px,90vh)] flex-col"
      headerClassName="items-center"
      iconClassName="mt-0"
      descriptionClassName="mt-0"
      contentClassName="min-h-0 overflow-y-auto px-5 pb-5 pt-4"
      icon={<Sparkles size={21} />}
      onClose={onClose}
    >
      <div className="space-y-4">
        <section className="space-y-2.5">
          <h3 className="px-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--poly-accent)]">v{releaseVersion}</h3>
          <Feature
            icon={<ScanSearch size={17} />}
            title="Translation tools"
            description="Search with unordered words and Starts/Ends with. Review English overlap and other warnings in focused filters, highlight English terms, and remove approved entries from warning filters with confirmation."
          />
          <Feature
            icon={<SlidersHorizontal size={17} />}
            title="Customizable row controls"
            description="Reorder or hide translation controls from Settings. The layout applies in Translate, Dialogue Nodes and Game Data; Reveal in Translate is available for Game Data."
          />
          <Feature
            icon={<Swords size={17} />}
            title="Game Data and objectives"
            description="Added Tutorials, Inspiration and Beards, expanded Alchemy, and improved Add/Edit associations for missing titles and descriptions—including multiple descriptions per quest objective."
          />
          <Feature
            icon={<NotebookPen size={17} />}
            title="Notes and Drive sync"
            description="Keep notes on entries or add general workspace notes from the title bar. Notes can be edited and removed, show a count, and sync separately in polyhedron-notes.json."
          />
          <Feature
            icon={<History size={17} />}
            title="Change history"
            description="Review changes in a compact before-and-after view with readable text and colored Larian tags."
          />
          <Feature
            icon={<FlaskConical size={17} />}
            title="Alchemy details"
            description="Browse ingredients and extracts with category translations, recipe associations and game-style icons."
          />
        </section>

        <section className="overflow-hidden rounded-xl border border-[#2c2e37] bg-[#141416]">
          <button
            type="button"
            aria-expanded={showPreviousRelease}
            onClick={() => setShowPreviousRelease(value => !value)}
            className="flex w-full items-center justify-between gap-3 px-3.5 py-3 text-left text-sm font-medium text-neutral-200 transition-colors hover:bg-white/[0.03]"
          >
            <span>Previous release · v1.0.2</span>
            <ChevronDown size={16} className={`shrink-0 text-neutral-500 transition-transform ${showPreviousRelease ? 'rotate-180' : ''}`} />
          </button>
          {showPreviousRelease && (
            <div className="space-y-2.5 border-t border-[#2c2e37] p-3">
              <Feature
                icon={<ScanSearch size={17} />}
                title="Quick Search"
                description="Select text anywhere and right-click to find matching EN–RO entries. Exact match, Starts with, Ends with and content ID display are available in the search options."
              />
              <Feature
                icon={<Swords size={17} />}
                title="Game Data"
                description="Add existing Source entries to catalog records, create subfolders, and edit or remove entries from the context menu with a confirmation before deletion."
              />
              <Feature
                icon={<BookText size={17} />}
                title="Term Glossary"
                description="See how often a glossary term occurs in the loaded Source and jump to its matches in Translate with one click."
              />
            </div>
          )}
        </section>
      </div>
    </ModalShell>
  )
}

function Feature({ icon, title, description }: { icon: React.ReactNode; title: string; description: string }): React.JSX.Element {
  return (
    <section className="flex gap-3 rounded-xl border border-[#2c2e37] bg-[#1b1c21] px-3.5 py-3">
      <span className="mt-0.5 shrink-0 text-[var(--poly-accent)]">{icon}</span>
      <div className="min-w-0">
        <h3 className="text-sm font-medium text-neutral-100">{title}</h3>
        <p className="mt-1 text-xs leading-relaxed text-neutral-400">{description}</p>
      </div>
    </section>
  )
}
