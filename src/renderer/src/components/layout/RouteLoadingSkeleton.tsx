import { useTranslationSession } from '@/context/TranslationSession'
import { cn } from '@/lib/utils'

function Shimmer({ className }: { className: string }): React.JSX.Element {
  return <div className={cn('poly-shimmer rounded-xl', className)} />
}

function StatusRingsSkeleton(): React.JSX.Element {
  return (
    <div className="flex shrink-0 items-center gap-1.5">
      <Shimmer className="h-3.5 w-3.5 rounded-full" />
      <Shimmer className="h-3.5 w-3.5 rounded-full" />
      <Shimmer className="h-3.5 w-3.5 rounded-full" />
      <Shimmer className="h-3.5 w-3.5 rounded-full" />
    </div>
  )
}

function SessionProgressSkeleton(): React.JSX.Element {
  return (
    <div className="ml-auto flex shrink-0 items-center gap-2">
      <Shimmer className="h-6 w-16 rounded-full" />
      <span className="h-4 w-px bg-[var(--poly-border,#22222a)]" aria-hidden="true" />
      <div className="flex items-center gap-2 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-2.5 py-1">
        <Shimmer className="h-2 w-16 rounded-full" />
        <Shimmer className="h-3 w-11 rounded-md" />
        <Shimmer className="hidden h-3 w-20 rounded-md sm:block" />
      </div>
    </div>
  )
}

function FieldCardSkeleton({
  tall = false,
  withSpeaker = false
}: {
  tall?: boolean
  withSpeaker?: boolean
}): React.JSX.Element {
  return (
    <div className="rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-4">
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2">
        <div className="flex min-w-0 flex-col">
          <div className="mb-1.5 flex h-6 items-center gap-2">
            {withSpeaker ? (
              <Shimmer className="h-5 w-24 rounded-full" />
            ) : (
              <Shimmer className="h-2.5 w-24 rounded-md" />
            )}
          </div>
          <div
            className={cn(
              'flex flex-1 flex-col justify-center gap-2 rounded-xl bg-[var(--poly-bg,#0b0b0f)] px-3.5 py-3',
              tall ? 'min-h-[68px]' : 'min-h-[42px]'
            )}
          >
            <Shimmer className="h-3.5 w-4/5 rounded-md" />
            {tall && <Shimmer className="h-3.5 w-3/5 rounded-md" />}
          </div>
        </div>
        <div className="flex min-w-0 flex-col">
          <div className="mb-1.5 flex h-6 items-center justify-between gap-2">
            <Shimmer className="h-2.5 w-28 rounded-md" />
            <Shimmer className="h-5 w-5 rounded-full" />
          </div>
          <div
            className={cn(
              'flex flex-1 flex-col justify-center gap-2 rounded-xl border border-[var(--poly-border,#1e1e25)] bg-[var(--poly-bg,#0b0b0f)] px-3.5 py-3',
              tall ? 'min-h-[68px]' : 'min-h-[42px]'
            )}
          >
            <Shimmer className="h-3.5 w-3/4 rounded-md" />
            {tall && <Shimmer className="h-3.5 w-1/2 rounded-md" />}
          </div>
        </div>
      </div>
      <div className="mt-2.5 grid min-h-6 grid-cols-1 items-center gap-x-3.5 gap-y-2 md:grid-cols-2">
        <div className="flex items-center justify-end">
          <Shimmer className="h-6 w-6 rounded-full" />
        </div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1">
            {Array.from({ length: 5 }, (_, idx) => (
              <Shimmer key={idx} className="h-6 w-6 rounded-full" />
            ))}
          </div>
          <div className="inline-flex h-[26px] items-center gap-1 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-bg,#0b0b0f)] px-1.5">
            {Array.from({ length: 4 }, (_, idx) => (
              <Shimmer key={idx} className="h-4 w-4 rounded-full" />
            ))}
          </div>
        </div>
      </div>
    </div>
  )
}

function ReferenceHeaderSkeleton({
  tabWidths,
  splitAt,
  iconButtonCount = 2
}: {
  tabWidths: number[]
  splitAt?: number
  iconButtonCount?: number
}): React.JSX.Element {
  return (
    <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)]">
      {/* Row 1: Search + icon toggles + All/Untranslated/Translated + All statuses + Saved/Progress */}
      <div className="flex flex-wrap items-center gap-2.5 px-5 py-2.5">
        <Shimmer className="h-8 w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0 rounded-full" />
        <div className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1.5">
          {Array.from({ length: iconButtonCount }, (_, idx) => (
            <Shimmer key={idx} className="h-5.5 w-5.5 rounded-full" />
          ))}
        </div>
        <div className="inline-flex h-8 shrink-0 items-center gap-1 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] px-1.5">
          <Shimmer className="h-5.5 w-14 rounded-full" />
          <Shimmer className="h-5.5 w-24 rounded-full" />
          <Shimmer className="h-5.5 w-20 rounded-full" />
        </div>
        <Shimmer className="hidden h-8 w-34 shrink-0 rounded-full xl:block" />
        <SessionProgressSkeleton />
      </div>

      {/* Row 2: Category tabs + right panel/wiki toggle pill */}
      <div className="flex items-center gap-2 border-t border-[var(--poly-border,#17171e)] px-5 py-1.5">
        <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-hidden">
          {tabWidths.map((width, index) => (
            <div key={index} className="flex shrink-0 items-center gap-1.5">
              {splitAt === index && (
                <span
                  className="mx-1 h-4 w-px shrink-0 bg-[var(--poly-border-strong,#262630)]"
                  aria-hidden="true"
                />
              )}
              <div
                className={cn(
                  'flex h-7 items-center rounded-full px-2.5',
                  index === 0 &&
                    'border border-[var(--poly-border-strong,#2e303a)] bg-[var(--poly-surface-elevated,#1f2028)]'
                )}
              >
                <div style={{ width }} className="poly-shimmer h-3 rounded-md" />
              </div>
            </div>
          ))}
        </div>
        <div className="inline-flex h-7 shrink-0 items-center gap-1 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-surface,#131317)] px-1.5">
          <Shimmer className="h-4.5 w-4.5 rounded-full" />
          <Shimmer className="h-4.5 w-4.5 rounded-full" />
        </div>
      </div>
    </header>
  )
}

function SkeletonShell({
  label,
  children,
  className
}: {
  label: string
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label={`Loading ${label}`}
      className={cn(
        'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--poly-bg,#070709)]',
        className
      )}
    >
      <div className="poly-loading-bar shrink-0" />
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

/* ── 1. Translate Page Skeleton ────────────────────────────────────────────────── */
function TranslateSkeleton(): React.JSX.Element {
  const rowWidths = [
    ['w-4/5', 'w-3/5', 'w-3/4'],
    ['w-3/5', 'w-2/5', 'w-1/2'],
    ['w-11/12', 'w-3/4', 'w-4/5'],
    ['w-2/3', 'w-1/3', 'w-3/5'],
    ['w-5/6', 'w-1/2', 'w-2/3'],
    ['w-3/4', 'w-2/5', 'w-3/4']
  ]
  return (
    <SkeletonShell label="Translate">
      <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)]">
        {/* Row 1: Status tabs + Saved / Progress */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--poly-border,#17171d)] px-5 py-2">
          <div className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] px-1.5">
            <Shimmer className="h-5 w-16 rounded-full" />
            <Shimmer className="h-5 w-24 rounded-full" />
            <Shimmer className="h-5 w-24 rounded-full" />
            <Shimmer className="h-5 w-24 rounded-full" />
            <Shimmer className="h-5 w-20 rounded-full" />
          </div>
          <SessionProgressSkeleton />
        </div>
        {/* Row 2: Search + Filters + Pagination */}
        <div className="flex flex-wrap items-center gap-2.5 px-5 py-2">
          <Shimmer className="h-8 w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0 rounded-full" />
          <Shimmer className="h-8 w-22 rounded-full" />
          <Shimmer className="hidden h-8 w-20 rounded-full sm:block" />
          <div className="ml-auto flex items-center gap-2">
            <Shimmer className="h-4 w-28 rounded-md" />
            <Shimmer className="h-7 w-16 rounded-full" />
          </div>
        </div>
      </header>

      {/* Two-column Translation Grid matching side-by-side table rows */}
      <div className="min-h-0 flex-1 overflow-hidden">
        {rowWidths.map(([src1, src2, tgt], index) => (
          <div
            key={index}
            className="grid grid-cols-1 border-b border-[var(--poly-border,#18181f)] md:grid-cols-2"
          >
            {/* Source column */}
            <div className="flex flex-col justify-between gap-3 border-b border-[var(--poly-border,#18181f)] px-5 py-3.5 md:border-b-0 md:border-r">
              <div className="space-y-2">
                <Shimmer className={cn('h-3.5 rounded-md', src1)} />
                <Shimmer className={cn('h-3.5 rounded-md', src2)} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <Shimmer className="h-5.5 w-24 rounded-full" />
                <Shimmer className="h-6 w-6 rounded-full" />
              </div>
            </div>
            {/* Translation column */}
            <div className="flex flex-col justify-between gap-2.5 px-5 py-3.5">
              <div className="flex min-h-[42px] items-center rounded-xl border border-[var(--poly-border,#1e1e25)] bg-[var(--poly-surface,#121216)] px-3.5 py-2.5">
                <Shimmer className={cn('h-3.5 rounded-md', tgt)} />
              </div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1">
                  {Array.from({ length: 5 }, (_, i) => (
                    <Shimmer key={i} className="h-6 w-6 rounded-full" />
                  ))}
                  <Shimmer className="ml-1 hidden h-6 w-36 rounded-full sm:block" />
                </div>
                <div className="inline-flex h-[26px] items-center gap-1 rounded-full border border-[var(--poly-border,#222229)] bg-[var(--poly-surface,#111116)] px-1.5">
                  {Array.from({ length: 4 }, (_, i) => (
                    <Shimmer key={i} className="h-4 w-4 rounded-full" />
                  ))}
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </SkeletonShell>
  )
}

/* ── 2. Consistency Page Skeleton ──────────────────────────────────────────────── */
function ConsistencySkeleton(): React.JSX.Element {
  return (
    <SkeletonShell label="Consistency">
      <header className="app-page-header shrink-0 border-b border-[var(--poly-border,#1b1b22)] bg-[var(--poly-surface-deep,#0a0a0d)]">
        {/* Row 1: All / Issues / Untranslated / Unverified + Saved/Progress */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--poly-border,#17171d)] px-5 py-2">
          <div className="inline-flex h-7.5 items-center gap-1 rounded-full border border-[var(--poly-border,#222228)] bg-[var(--poly-bg,#0e0e11)] px-1.5">
            <Shimmer className="h-5 w-16 rounded-full" />
            <Shimmer className="h-5 w-20 rounded-full" />
            <Shimmer className="h-5 w-24 rounded-full" />
            <Shimmer className="h-5 w-24 rounded-full" />
          </div>
          <SessionProgressSkeleton />
        </div>
        {/* Row 2: Search + Min occurrences + Sort + group counter */}
        <div className="flex flex-wrap items-center gap-2 px-5 py-2">
          <Shimmer className="h-8 w-[clamp(360px,38vw,560px)] min-w-45 max-w-full shrink-0 rounded-full" />
          <Shimmer className="h-8 w-36 shrink-0 rounded-full" />
          <Shimmer className="h-8 w-40 shrink-0 rounded-full" />
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <Shimmer className="h-3.5 w-24 rounded-md" />
            <Shimmer className="h-7 w-16 rounded-full" />
          </div>
        </div>
      </header>

      {/* Stacked consistency group cards */}
      <div className="min-h-0 flex-1 space-y-3 overflow-hidden px-5 py-4">
        {Array.from({ length: 4 }, (_, index) => (
          <div
            key={index}
            className="overflow-hidden rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)]"
          >
            {/* Group header */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--poly-border,#181820)] px-4 py-3">
              <div className="flex min-w-0 flex-1 items-center gap-2.5">
                <Shimmer className="h-4 w-4 shrink-0 rounded-md" />
                <Shimmer
                  className={cn('h-4 rounded-md', index % 2 === 0 ? 'w-72' : 'w-56')}
                />
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <Shimmer className="h-5.5 w-22 rounded-full" />
                <Shimmer className="h-5.5 w-20 rounded-full" />
              </div>
            </div>
            {/* Variant rows */}
            <div className="divide-y divide-[var(--poly-border,#16161d)]">
              {Array.from({ length: 2 }, (_, vIdx) => (
                <div
                  key={vIdx}
                  className="flex items-center justify-between gap-3 px-4 py-2.5"
                >
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <Shimmer className="h-5 w-8 shrink-0 rounded-full" />
                    <Shimmer
                      className={cn('h-3.5 rounded-md', vIdx === 0 ? 'w-64' : 'w-48')}
                    />
                  </div>
                  <Shimmer className="h-7 w-24 shrink-0 rounded-full" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </SkeletonShell>
  )
}

/* ── 3. Dialogue Nodes Page Skeleton ───────────────────────────────────────────── */
function DialogueNodesSkeleton(): React.JSX.Element {
  const sidebarRows = [
    { isFolder: true, w: 'w-32' },
    { isFolder: false, w: 'w-44' },
    { isFolder: false, w: 'w-52' },
    { isFolder: false, w: 'w-40' },
    { isFolder: false, w: 'w-48' },
    { isFolder: true, w: 'w-36' },
    { isFolder: false, w: 'w-44' },
    { isFolder: false, w: 'w-56' },
    { isFolder: false, w: 'w-36' },
    { isFolder: false, w: 'w-48' },
    { isFolder: true, w: 'w-28' },
    { isFolder: false, w: 'w-44' }
  ]
  return (
    <SkeletonShell label="Dialogue Nodes">
      <ReferenceHeaderSkeleton
        tabWidths={[52, 38, 44, 38, 44, 38, 40, 72, 46, 56]}
        splitAt={6}
        iconButtonCount={3}
      />
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)]">
        {/* Left dialogue tree sidebar */}
        <aside className="hidden min-w-0 flex-col border-r border-[var(--poly-border,#1b1b22)] p-3 lg:flex">
          <div className="space-y-1">
            {sidebarRows.map((row, index) => (
              <div
                key={index}
                className={cn(
                  'flex h-7 items-center justify-between gap-2 rounded-lg px-2',
                  !row.isFolder && 'pl-6',
                  index === 2 && 'bg-[var(--poly-surface-elevated,#1d1d26)]'
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  {row.isFolder && <Shimmer className="h-3 w-3 shrink-0 rounded-sm" />}
                  <Shimmer className={cn('h-3 rounded-md', row.w)} />
                </div>
                {row.isFolder ? (
                  <Shimmer className="h-3 w-6 rounded-md" />
                ) : (
                  <StatusRingsSkeleton />
                )}
              </div>
            ))}
          </div>
        </aside>

        {/* Right dialogue nodes list */}
        <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-4">
          <div className="flex items-center gap-2 px-0.5">
            <Shimmer className="h-4 w-4 rounded-md" />
            <Shimmer className="h-4.5 w-60 rounded-md" />
            <Shimmer className="h-5 w-14 rounded-full" />
            <Shimmer className="h-5 w-20 rounded-full" />
          </div>
          <div className="space-y-3 overflow-hidden">
            <FieldCardSkeleton withSpeaker tall />
            <FieldCardSkeleton withSpeaker />
            <FieldCardSkeleton withSpeaker tall />
          </div>
        </main>
      </div>
    </SkeletonShell>
  )
}

/* ── 4. Game Data Page Skeleton ────────────────────────────────────────────────── */
function GameDataSkeleton(): React.JSX.Element {
  const sidebarRows = [
    { header: true, w: 'w-36' },
    { header: false, w: 'w-44' },
    { header: false, w: 'w-52' },
    { header: false, w: 'w-36' },
    { header: false, w: 'w-48' },
    { header: false, w: 'w-40' },
    { header: true, w: 'w-40' },
    { header: false, w: 'w-44' },
    { header: false, w: 'w-52' },
    { header: false, w: 'w-36' },
    { header: false, w: 'w-48' },
    { header: false, w: 'w-44' }
  ]
  return (
    <SkeletonShell label="Game Data">
      <ReferenceHeaderSkeleton
        tabWidths={[52, 62, 46, 44, 56, 42, 82, 56, 66, 66, 58, 72]}
        splitAt={9}
        iconButtonCount={2}
      />
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)]">
        {/* Left categorized list */}
        <aside className="hidden min-w-0 flex-col border-r border-[var(--poly-border,#1b1b22)] p-3 lg:flex">
          <div className="space-y-1">
            {sidebarRows.map((row, index) =>
              row.header ? (
                <div
                  key={index}
                  className={cn(
                    'flex items-center justify-between px-2 py-1.5',
                    index > 0 && 'mt-3'
                  )}
                >
                  <Shimmer className={cn('h-2.5 rounded-md', row.w)} />
                  <Shimmer className="h-2.5 w-5 rounded-md" />
                </div>
              ) : (
                <div
                  key={index}
                  className={cn(
                    'flex h-7 items-center justify-between gap-2 rounded-lg px-2.5',
                    index === 1 && 'bg-[var(--poly-surface-elevated,#1d1d26)]'
                  )}
                >
                  <Shimmer className={cn('h-3 rounded-md', row.w)} />
                  <StatusRingsSkeleton />
                </div>
              )
            )}
          </div>
        </aside>

        {/* Right detail pane: Title + Description cards + Wiki surface */}
        <main className="grid min-w-0 flex-1 grid-rows-[minmax(280px,0.52fr)_minmax(0,0.48fr)] gap-3 overflow-hidden p-4">
          <section className="space-y-3 overflow-hidden px-0.5">
            <div className="flex items-center gap-2">
              <Shimmer className="h-4 w-4 rounded-md" />
              <Shimmer className="h-4.5 w-48 rounded-md" />
              <Shimmer className="h-5 w-16 rounded-full" />
              <Shimmer className="h-5 w-20 rounded-full" />
            </div>
            <FieldCardSkeleton />
            <FieldCardSkeleton tall />
          </section>
          <div className="flex min-h-0 flex-col gap-3 overflow-hidden rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface-deep,#0a0a0d)] p-5">
            <Shimmer className="h-5 w-44 rounded-lg" />
            <div className="space-y-2">
              <Shimmer className="h-3 w-full rounded-md" />
              <Shimmer className="h-3 w-11/12 rounded-md" />
              <Shimmer className="h-3 w-3/4 rounded-md" />
            </div>
          </div>
        </main>
      </div>
    </SkeletonShell>
  )
}

/* ── 5. Spells Page Skeleton ───────────────────────────────────────────────────── */
function SpellsSkeleton(): React.JSX.Element {
  const spellWidths = ['w-32', 'w-40', 'w-28', 'w-44', 'w-36', 'w-32', 'w-40', 'w-36', 'w-28', 'w-44']
  return (
    <SkeletonShell label="Spells">
      <ReferenceHeaderSkeleton
        tabWidths={[48, 56, 86, 56, 58, 96]}
        iconButtonCount={2}
      />
      <div className="grid min-h-0 flex-1 grid-cols-1 overflow-hidden lg:grid-cols-[minmax(350px,0.76fr)_minmax(0,1.24fr)]">
        {/* Left spell catalog with icons */}
        <aside className="hidden min-w-0 flex-col border-r border-[var(--poly-border,#1b1b22)] p-2 lg:flex">
          <div className="mb-1.5 flex items-center justify-between px-2 py-1">
            <Shimmer className="h-2.5 w-16 rounded-md" />
            <Shimmer className="h-2.5 w-8 rounded-md" />
          </div>
          <div className="mb-1 flex items-center gap-1.5 px-2 py-1">
            <Shimmer className="h-3 w-3 rounded-sm" />
            <Shimmer className="h-3 w-20 rounded-md" />
          </div>
          <div className="space-y-0.5">
            {spellWidths.map((w, index) => (
              <div
                key={index}
                className={cn(
                  'flex h-8 items-center justify-between gap-2 rounded-lg px-2',
                  index === 0 && 'bg-[var(--poly-surface-elevated,#1d1d26)]'
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2">
                  <Shimmer className="h-5 w-5 shrink-0 rounded-md" />
                  <Shimmer className={cn('h-3 rounded-md', w)} />
                </div>
                <StatusRingsSkeleton />
              </div>
            ))}
          </div>
        </aside>

        {/* Right spell detail: Spell icon + title + badges + Preview + Title/Description cards */}
        <main className="flex min-w-0 flex-1 flex-col gap-3 overflow-hidden p-4">
          <div className="flex flex-wrap items-center gap-2 px-0.5">
            <Shimmer className="h-8 w-8 shrink-0 rounded-xl" />
            <Shimmer className="h-5 w-40 rounded-md" />
            <Shimmer className="h-5 w-24 rounded-full" />
            <Shimmer className="h-5 w-16 rounded-full" />
            <Shimmer className="h-5 w-12 rounded-full" />
            <Shimmer className="h-5 w-20 rounded-full" />
            <Shimmer className="ml-auto h-7.5 w-22 rounded-full" />
          </div>
          <FieldCardSkeleton />
          <FieldCardSkeleton tall />
        </main>
      </div>
    </SkeletonShell>
  )
}

/* ── Dialogue Graph & Node Loading Skeletons (used inside DialogueNodesPage) ──── */
export function DialogueGraphSkeleton(): React.JSX.Element {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading dialogue graph"
      className="flex h-full w-full flex-col bg-[var(--poly-bg,#070709)]/90"
    >
      <div className="poly-loading-bar shrink-0" />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-md flex-col items-center gap-3">
          <div className="flex w-52 items-center gap-2 rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] p-3">
            <Shimmer className="h-2.5 w-2.5 shrink-0 rounded-full" />
            <Shimmer className="h-3 w-36 rounded-md" />
          </div>
          <div className="h-5 w-px bg-[var(--poly-border,#23232b)]" />
          <div className="grid w-full grid-cols-2 gap-3">
            <div className="space-y-2 rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] p-3">
              <Shimmer className="h-2.5 w-16 rounded-full" />
              <Shimmer className="h-3 w-full rounded-md" />
            </div>
            <div className="space-y-2 rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] p-3">
              <Shimmer className="h-2.5 w-20 rounded-full" />
              <Shimmer className="h-3 w-5/6 rounded-md" />
            </div>
          </div>
          <div className="h-5 w-px bg-[var(--poly-border,#23232b)]" />
          <div className="flex w-56 items-center gap-2 rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)] p-3">
            <Shimmer className="h-2.5 w-2.5 shrink-0 rounded-full" />
            <Shimmer className="h-3 w-40 rounded-md" />
          </div>
        </div>
      </div>
    </div>
  )
}

export function DialogueNodeLoadingSkeleton(): React.JSX.Element {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading dialogue node"
      className="flex h-full flex-col gap-3 bg-[var(--poly-bg,#070709)]/92 p-4"
    >
      <div className="poly-loading-bar shrink-0 rounded-full" />
      <FieldCardSkeleton withSpeaker tall />
      <FieldCardSkeleton withSpeaker />
    </div>
  )
}

function IdleWorkspaceSkeleton(): React.JSX.Element {
  return (
    <SkeletonShell label="Workspace">
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-md flex-col items-center gap-4">
          <Shimmer className="h-11 w-48 rounded-xl" />
          <Shimmer className="h-4 w-36 rounded-md" />
          <Shimmer className="h-3.5 w-64 rounded-md" />
          <div className="mt-1 flex items-center gap-2">
            <Shimmer className="h-9 w-32 rounded-full" />
            <Shimmer className="h-9 w-36 rounded-full" />
          </div>
          <div className="mt-4 w-full space-y-2 rounded-2xl border border-[var(--poly-border,#1c1c23)] bg-[var(--poly-surface,#101014)] p-3">
            <Shimmer className="h-9 w-full rounded-xl" />
            <Shimmer className="h-9 w-full rounded-xl" />
          </div>
        </div>
      </div>
    </SkeletonShell>
  )
}

export function RouteLoadingSkeleton({ pathname }: { pathname: string }): React.JSX.Element {
  const session = useTranslationSession()

  if (pathname === '/' || session.phase !== 'loaded') {
    return <IdleWorkspaceSkeleton />
  }

  if (pathname === '/consistency') return <ConsistencySkeleton />
  if (pathname === '/dialogues') return <DialogueNodesSkeleton />
  if (pathname === '/game-data') return <GameDataSkeleton />
  if (pathname === '/spells') return <SpellsSkeleton />
  return <TranslateSkeleton />
}
