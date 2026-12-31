import { useEffect, useRef } from 'react'
import { useTranslationSession } from '@/context/TranslationSession'
import { warmDialogReferenceIndex } from '@/data/dialogReference'
import { clearRetainedMemo } from '@/hooks/useRetainedMemo'
import { clearSessionStructure, getSessionStructure } from '@/hooks/useSessionStructure'
import { prewarmConsistencyIndexes } from '@/pages/ConsistencyPage'
import { prewarmDialogueNodesIndexes } from '@/pages/DialogueNodesPage'
import { prewarmGameDataIndexes } from '@/pages/ReferencePage'
import { prewarmSpellsIndexes } from '@/pages/SpellsPage'

function scheduleIdle(callback: () => void, delayMs: number): () => void {
  let idleId: number | null = null
  const timerId = window.setTimeout(() => {
    if (typeof window.requestIdleCallback === 'function') {
      idleId = window.requestIdleCallback(() => callback(), { timeout: 1800 })
    } else {
      callback()
    }
  }, delayMs)

  return () => {
    window.clearTimeout(timerId)
    if (idleId !== null && typeof window.cancelIdleCallback === 'function') {
      window.cancelIdleCallback(idleId)
    }
  }
}

/**
 * Staggered background idle pre-warmer for heavy workspace tab indexes.
 * Runs once per loaded project AFTER Translate finishes painting, without
 * mounting hidden DOM or Chromium <webview> panes. Releases cached indexes
 * automatically when returning to the idle screen or switching projects.
 */
export function useWorkspacePrewarm(isLoaded: boolean, sessionScopeKey: string): void {
  const session = useTranslationSession()
  const sessionRef = useRef(session)
  sessionRef.current = session

  useEffect(() => {
    if (!isLoaded || !sessionScopeKey) {
      clearRetainedMemo()
      clearSessionStructure()
      return
    }

    let cancelled = false
    let cancelPending: (() => void) | null = null

    const runStep = (steps: Array<{ delayMs: number; run: () => void }>, index: number): void => {
      if (cancelled || index >= steps.length) return
      const step = steps[index]!
      cancelPending = scheduleIdle(() => {
        if (cancelled) return
        try {
          step.run()
        } catch {
          // Non-critical warmup; page will still compute lazily on open if needed.
        }
        runStep(steps, index + 1)
      }, step.delayMs)
    }

    const isBg3 = sessionRef.current.gameProfile === 'bg3'
    const steps: Array<{ delayMs: number; run: () => void }> = [
      {
        delayMs: 320,
        run: () => {
          const current = sessionRef.current
          if (current.phase !== 'loaded' || current.entries.length === 0) return
          prewarmConsistencyIndexes(current.entries)
        }
      }
    ]

    if (isBg3) {
      steps.push(
        {
          delayMs: 180,
          run: () => {
            const current = sessionRef.current
            if (current.phase !== 'loaded' || current.entries.length === 0) return
            prewarmSpellsIndexes(current.entries)
          }
        },
        {
          delayMs: 180,
          run: () => {
            const current = sessionRef.current
            if (current.phase !== 'loaded' || current.entries.length === 0) return
            const sourceEntries = getSessionStructure(current.entries)
            prewarmGameDataIndexes(sourceEntries, current.entries)
          }
        },
        {
          delayMs: 220,
          run: () => {
            warmDialogReferenceIndex()
          }
        },
        {
          delayMs: 220,
          run: () => {
            const current = sessionRef.current
            if (current.phase !== 'loaded' || current.entries.length === 0) return
            const sourceEntries = getSessionStructure(current.entries)
            prewarmDialogueNodesIndexes(sourceEntries, current.entries, current.rowIndexById)
          }
        }
      )
    }

    runStep(steps, 0)

    return () => {
      cancelled = true
      cancelPending?.()
    }
  }, [isLoaded, sessionScopeKey])
}
