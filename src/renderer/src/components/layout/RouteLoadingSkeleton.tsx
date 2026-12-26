import { useTranslationSession } from '@/context/TranslationSession'
import { cn } from '@/lib/utils'

function Shimmer({ className }: { className: string }): React.JSX.Element {
  return <div className={cn('poly-shimmer rounded-xl', className)} />
}

function Surface({
  children,
  className
}: {
  children: React.ReactNode
  className?: string
}): React.JSX.Element {
  return (
    <div
      className={cn(
        'rounded-2xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-surface,#121216)]/85',
        className
      )}
    >
      {children}
    </div>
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
        'flex h-full min-h-0 flex-1 flex-col overflow-hidden bg-[var(--poly-bg,#0c0c0f)]',
        className
      )}
    >
      <div className="poly-loading-bar shrink-0" />
      <div className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  )
}

function MinimalToolbar(): React.JSX.Element {
  return (
    <div className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--poly-border,#23232b)] px-4 py-2.5">
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <Shimmer className="h-8 w-full max-w-[300px] rounded-full" />
        <Shimmer className="hidden h-7 w-24 rounded-full sm:block" />
        <Shimmer className="hidden h-7 w-20 rounded-full md:block" />
      </div>
      <Shimmer className="h-7 w-24 shrink-0 rounded-full" />
    </div>
  )
}

function ListSurface(): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2.5 overflow-hidden p-4">
      {Array.from({ length: 6 }, (_, index) => (
        <Surface key={index} className="p-4" >
          <div className="grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <Shimmer className="h-3.5 w-3/4 rounded-md" />
              <Shimmer className="h-3 w-1/2 rounded-md" />
            </div>
            <div className="space-y-2">
              <Shimmer className="h-9 w-full rounded-xl" />
              <div className="flex items-center justify-between gap-2">
                <Shimmer className="h-5 w-28 rounded-full" />
                <Shimmer className="h-5 w-20 rounded-full" />
              </div>
            </div>
          </div>
        </Surface>
      ))}
    </div>
  )
}

function SplitSurface(): React.JSX.Element {
  return (
    <div className="flex min-h-0 flex-1 gap-3 overflow-hidden p-3.5">
      <Surface className="hidden w-64 shrink-0 flex-col gap-2.5 p-3 lg:flex">
        <Shimmer className="h-8 w-full rounded-full" />
        <div className="mt-1 space-y-2">
          {Array.from({ length: 8 }, (_, index) => (
            <Shimmer
              key={index}
              className={cn('h-7 rounded-xl', index % 2 === 0 ? 'w-full' : 'w-5/6')}
            />
          ))}
        </div>
      </Surface>
      <Surface className="flex min-w-0 flex-1 flex-col gap-3 p-4">
        <div className="flex items-center justify-between gap-3">
          <Shimmer className="h-5 w-44 rounded-lg" />
          <Shimmer className="h-7 w-24 rounded-full" />
        </div>
        <div className="grid flex-1 gap-3 sm:grid-cols-2">
          {Array.from({ length: 4 }, (_, index) => (
            <div
              key={index}
              className="rounded-xl border border-[var(--poly-border,#23232b)] bg-[var(--poly-bg,#0c0c0f)]/45 p-3.5 space-y-2.5"
            >
              <Shimmer className="h-3.5 w-2/3 rounded-md" />
              <Shimmer className="h-12 w-full rounded-xl" />
              <Shimmer className="h-3 w-1/3 rounded-md" />
            </div>
          ))}
        </div>
      </Surface>
    </div>
  )
}

function CenteredSurface(): React.JSX.Element {
  return (
    <div className="flex flex-1 items-center justify-center p-6">
      <Surface className="w-full max-w-md space-y-4 p-6">
        <Shimmer className="h-6 w-40 rounded-lg" />
        <Shimmer className="h-3.5 w-full rounded-md" />
        <Shimmer className="h-3.5 w-4/5 rounded-md" />
        <Shimmer className="h-24 w-full rounded-2xl" />
      </Surface>
    </div>
  )
}

export function DialogueGraphSkeleton(): React.JSX.Element {
  return (
    <div
      role="status"
      aria-busy="true"
      aria-label="Loading dialogue graph"
      className="flex h-full w-full flex-col bg-[var(--poly-bg,#0c0c0f)]/85"
    >
      <div className="poly-loading-bar shrink-0" />
      <div className="flex flex-1 items-center justify-center p-6">
        <div className="flex w-full max-w-md flex-col items-center gap-4">
          <Shimmer className="h-10 w-44 rounded-2xl" />
          <div className="grid w-full grid-cols-2 gap-3">
            <Shimmer className="h-14 rounded-2xl" />
            <Shimmer className="h-14 rounded-2xl" />
          </div>
          <Shimmer className="h-10 w-52 rounded-2xl" />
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
      className="flex h-full flex-col gap-3 p-4"
    >
      <div className="poly-loading-bar shrink-0 rounded-full" />
      <Surface className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <Shimmer className="h-5 w-28 rounded-full" />
          <Shimmer className="h-5 w-20 rounded-full" />
        </div>
        <Shimmer className="h-3.5 w-5/6 rounded-md" />
        <Shimmer className="h-16 w-full rounded-xl" />
      </Surface>
    </div>
  )
}

const SPLIT_ROUTES = new Set(['/dialogues', '/game-data', '/spells'])

export function RouteLoadingSkeleton({ pathname }: { pathname: string }): React.JSX.Element {
  const session = useTranslationSession()

  if (pathname === '/' || (pathname === '/translate' && session.phase !== 'loaded')) {
    return (
      <SkeletonShell label="Workspace">
        <CenteredSurface />
      </SkeletonShell>
    )
  }

  if (
    ['/consistency', '/dialogues', '/game-data', '/spells'].includes(pathname) &&
    session.phase !== 'loaded'
  ) {
    return (
      <SkeletonShell label="Reference">
        <CenteredSurface />
      </SkeletonShell>
    )
  }

  if (SPLIT_ROUTES.has(pathname)) {
    return (
      <SkeletonShell label="Page">
        <MinimalToolbar />
        <SplitSurface />
      </SkeletonShell>
    )
  }

  return (
    <SkeletonShell label="Page">
      <MinimalToolbar />
      <ListSurface />
    </SkeletonShell>
  )
}
