import { Pencil, Search, Trash2, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { DeleteModConfirm } from '@/components/mods/DeleteModConfirm'
import { RenameModModal } from '@/features/translate/components/RenameModModal'
import { useManageMods } from '@/hooks/useManageMods'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type { DeleteModResult, ModInfo, ModWithPriority } from '@/types'
import { normalizeSearchText } from '@/utils/search'

export function ManageModsPage({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { t } = useAppTranslation('mods')
  const { mods, loading, refetch } = useManageMods()
  const [searchQuery, setSearchQuery] = useState('')
  const [deleteTarget, setDeleteTarget] = useState<string | null>(null)
  const [renameTarget, setRenameTarget] = useState<ModWithPriority | null>(null)
  const query = normalizeSearchText(searchQuery.trim())

  const filteredMods = useMemo(
    () =>
      mods
        .filter((mod) => !query || normalizeSearchText(mod.name).includes(query))
        .sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })),
    [mods, query]
  )

  const handleRename = async (mod: ModInfo, nextName: string) => {
    await window.api.mod.rename({ modName: mod.name, nextName })
    await refetch()
    toast.success(`Renamed project to ${nextName}`)
  }

  const handleDeleteConfirmed = (_result: DeleteModResult) => {
    setDeleteTarget(null)
    void refetch()
  }

  if (embedded) {
    return (
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
              All Projects
            </h3>
            <p className="mt-0.5 text-[12px] text-[#83858f]">
              Rename or remove translation projects stored in your workspace.
            </p>
          </div>
          <div className="manage-mod-search relative flex h-8.5 w-52 shrink-0 items-center gap-2 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#121216)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
            <Search size={13} className="shrink-0 text-[#7c7d85]" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t('searchPlaceholder')}
              className="manage-mod-search-input min-w-0 flex-1 border-0 bg-transparent pr-4 text-[12.5px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-2.5 cursor-pointer text-[#7c7d85] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
          {loading ? (
            <div className="px-4 py-8 text-center text-[13px] text-[#83858f]">Loading projects…</div>
          ) : filteredMods.length === 0 ? (
            <div className="px-4 py-8 text-center text-[13px] text-[#83858f]">
              {query ? 'No projects match your search.' : 'No projects yet.'}
            </div>
          ) : (
            filteredMods.map((mod) => (
              <div
                key={mod.name}
                className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5"
              >
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                    {mod.name}
                  </div>
                  <p className="mt-0.5 text-[12px] text-[#83858f]">
                    {(mod.totalStrings ?? 0).toLocaleString()} entries
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setRenameTarget(mod)}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-3.5 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                  >
                    <Pencil size={12} />
                    <span>Rename</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(mod.name)}
                    title={`Delete ${mod.name}`}
                    aria-label={`Delete ${mod.name}`}
                    className="inline-flex h-8.5 w-8.5 cursor-pointer items-center justify-center rounded-full border border-transparent text-[#7c7d85] transition-colors hover:border-red-500/25 hover:bg-red-500/10 hover:text-red-300"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        <RenameModModal
          mod={renameTarget}
          onClose={() => setRenameTarget(null)}
          onRename={handleRename}
        />

        <DeleteModConfirm
          open={deleteTarget !== null}
          modName={deleteTarget}
          onClose={() => setDeleteTarget(null)}
          onConfirmed={handleDeleteConfirmed}
        />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex items-center justify-between gap-4 border-b border-[var(--poly-border,#15151a)] px-5 py-3.5">
        <h2 className="text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">Manage projects</h2>
        <span className="font-mono text-[11px] text-[#7c7d85]">
          {filteredMods.length} {filteredMods.length === 1 ? 'Project' : 'Projects'}
        </span>
      </header>

      <div className="polyhedron-scroll min-h-0 flex-1 overflow-y-auto p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">All projects</h2>
            <p className="mt-0.5 text-xs text-[#83858f]">
              Manage project names and remove projects you no longer need.
            </p>
          </div>
          <div className="manage-mod-search relative flex h-8.5 w-52 shrink-0 items-center gap-2 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#121216)] px-3 transition-colors focus-within:border-[var(--poly-border-strong,#3c3c48)]">
            <Search size={13} className="shrink-0 text-[#7c7d85]" />
            <input
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder={t('searchPlaceholder')}
              className="manage-mod-search-input min-w-0 flex-1 border-0 bg-transparent pr-5 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] outline-none focus:border-0 focus:outline-none focus:ring-0"
            />
            {searchQuery && (
              <button
                type="button"
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => setSearchQuery('')}
                aria-label="Clear search"
                className="absolute right-3 cursor-pointer text-[#7c7d85] transition-colors hover:text-[var(--poly-fg,#f1f1f1)]"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        <div className="overflow-hidden rounded-xl border border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface,#101014)]">
          {loading ? (
            <div className="px-4 py-8 text-center text-sm text-[#83858f]">Loading projects…</div>
          ) : filteredMods.length === 0 ? (
            <div className="px-4 py-10 text-center text-sm text-[#83858f]">
              {query ? 'No projects match your search.' : 'No projects yet.'}
            </div>
          ) : (
            filteredMods.map((mod) => (
              <div
                key={mod.name}
                className="flex items-center gap-3 border-b border-[var(--poly-border,#191920)] px-4 py-3 last:border-b-0 transition-colors hover:bg-[var(--poly-surface-elevated,#18181f)]"
              >
                <span className="flex h-8.5 w-8.5 shrink-0 items-center justify-center rounded-lg bg-[var(--poly-surface-elevated,#1c1c23)] text-xs font-semibold text-[#bcbdc5]">
                  {mod.name.charAt(0).toUpperCase()}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-[var(--poly-fg,#f1f1f1)]">{mod.name}</p>
                  <p className="text-xs text-[#83858f]">
                    {(mod.totalStrings ?? 0).toLocaleString()} entries
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setRenameTarget(mod)}
                  title="Edit project name"
                  className="cursor-pointer rounded-full p-2 text-[#8b8d98] transition-colors hover:bg-white/10 hover:text-white"
                >
                  <Pencil size={14} />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(mod.name)}
                  title="Delete project"
                  className="cursor-pointer rounded-full p-2 text-[#8b8d98] transition-colors hover:bg-red-500/15 hover:text-red-400"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            ))
          )}
        </div>
      </div>

      <RenameModModal
        mod={renameTarget}
        onClose={() => setRenameTarget(null)}
        onRename={handleRename}
      />
      <DeleteModConfirm
        open={deleteTarget != null}
        modName={deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirmed={handleDeleteConfirmed}
      />
    </div>
  )
}
