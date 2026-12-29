import { ArrowRight, Check, ChevronDown, Cloud, CloudCheck, CloudDownload, CloudOff, CloudUpload, Download, LoaderCircle, RotateCw, Upload, X } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { useTranslationSession } from '@/context/TranslationSession'
import { useConfig } from '@/hooks/useConfig'
import {
  getTermGlossaryStorageKey,
  getTermGlossarySyncFingerprint,
  loadTermGlossary,
  TERM_GLOSSARY_CHANGED_EVENT
} from '@/utils/termGlossary'
import { loadGameDataOverrides, parseGameDataOverrides, saveGameDataOverrides } from '@/data/gameDataOverrides'
import { exportNotesForCloud, getNotesFingerprint, importNotesFromCloud, NOTES_CHANGED_EVENT, type NotesChangedDetail, type NotesCloudScopeAlias } from '@/utils/notes'
import { calculateSessionFingerprint } from '@/utils/sessionFingerprint'
import { formatSyncDate } from '@/utils/formatSyncDate'

type SyncResult = {
  direction: 'upload' | 'download'
  translated: number
  total: number
  fingerprint: string
}
const NOTES_SYNC_FINGERPRINT_KEY = 'polyhedron.cloud-notes-fingerprint'
const NOTES_DIRTY_KEY = 'polyhedron.cloud-notes-dirty'

function formatElapsed(seconds: number): string {
  const minutes = Math.floor(seconds / 60)
  return minutes > 0 ? `${minutes}m` : `${seconds % 60}s`
}

function formatRemaining(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  const minutes = Math.floor(seconds / 60)
  const remainder = seconds % 60
  return minutes > 0 ? `${minutes}m ${String(remainder).padStart(2, '0')}s` : `${remainder}s`
}


export function CloudSyncMenu(): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [connected, setConnected] = useState(false)
  const [provider, setProvider] = useState<'google-drive' | 'folder' | 'webdav' | 'github'>('google-drive')
  const [providerLabel, setProviderLabel] = useState('Google Drive')
  const [connecting, setConnecting] = useState(false)
  useEffect(() => {
    let active = true
    const refresh = () => {
      void window.api.cloud
        .account()
        .then((account) => {
          if (!active) return
          setConnected(account.connected)
          setProvider(account.provider ?? 'google-drive')
          setProviderLabel(account.providerLabel ?? 'Google Drive')
        })
        .catch(() => {})
    }
    refresh()
    window.addEventListener('polyhedron:cloud-account-changed', refresh)
    return () => { active = false; window.removeEventListener('polyhedron:cloud-account-changed', refresh) }
  }, [open])
  const connect = async () => {
    if (provider !== 'google-drive') {
      setOpen(false)
      window.dispatchEvent(new CustomEvent('polyhedron:open-settings', { detail: { section: 'cloud' } }))
      return
    }
    setConnecting(true)
    try {
      const account = await window.api.cloud.connect()
      setConnected(account.connected)
      setProvider(account.provider ?? 'google-drive')
      setProviderLabel(account.providerLabel ?? 'Google Drive')
      window.dispatchEvent(new Event('polyhedron:cloud-account-changed'))
      if (account.connected) toast.success(`${account.providerLabel ?? 'Google Drive'} connected.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `${providerLabel} authentication failed.`)
    } finally { setConnecting(false) }
  }
  const [busy, setBusy] = useState(false)
  const [busyAction, setBusyAction] = useState<'upload' | 'download' | null>(null)
  const [busyStartedAt, setBusyStartedAt] = useState<number | null>(null)
  const [busyElapsed, setBusyElapsed] = useState(0)
  const [syncProgress, setSyncProgress] = useState(0)
  const [pillNotice, setPillNotice] = useState<'upload-completed' | 'restart-ready' | null>(null)
  const noticeTimerRef = useRef<number | null>(null)
  const [confirmAction, setConfirmAction] = useState<'upload' | 'download' | null>(null)
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null)

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current)
    }
  }, [])

  // Smooth asymptotic progress fill during real upload/download operations.
  useEffect(() => {
    if (!busy || busyStartedAt === null) return
    let rafId = 0
    const tick = () => {
      const elapsedMs = Date.now() - busyStartedAt
      const pct = Math.min(92, 92 * (1 - Math.exp(-elapsedMs / 4200)))
      setSyncProgress(pct)
      rafId = requestAnimationFrame(tick)
    }
    setSyncProgress(4)
    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [busy, busyStartedAt])
  useEffect(() => {
    if (!syncResult && !confirmAction) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      setSyncResult(null)
      setConfirmAction(null)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [confirmAction, syncResult])
  const [savedFingerprint, setSavedFingerprint] = useState<string | null>(null)
  const [remoteFingerprint, setRemoteFingerprint] = useState<string | null>(null)
  const [downloadedFingerprint, setDownloadedFingerprint] = useState<string | null>(null)
  const [lastUploadedAt, setLastUploadedAt] = useState<string | null>(null)
  const [lastDownloadedAt, setLastDownloadedAt] = useState<string | null>(null)
  const [autoSyncBlocked, setAutoSyncBlocked] = useState(false)
  const [notesDirty, setNotesDirty] = useState(() => {
    const localNotes = exportNotesForCloud()
    const lastSynced = localStorage.getItem(NOTES_SYNC_FINGERPRINT_KEY)
    return lastSynced
      ? lastSynced !== getNotesFingerprint(localNotes)
      : Object.keys(localNotes).length > 0
  })
  const [termGlossaryDirty, setTermGlossaryDirty] = useState(false)
  const [autoSyncStatus, setAutoSyncStatus] = useState<string | null>(null)
  const [autoSyncNextAt, setAutoSyncNextAt] = useState<number | null>(null)
  const [clock, setClock] = useState(() => Date.now())
  const [remoteChanged, setRemoteChanged] = useState(false)
  const session = useTranslationSession()
  const { config } = useConfig()
  const sessionRef = useRef(session)
  sessionRef.current = session
  const autoSyncStateRef = useRef({
    busy: false,
    remoteChanged: false,
    autoSyncBlocked: false,
    notesDirty: false,
    termGlossaryDirty: false,
    savedFingerprint: null as string | null,
    currentFingerprint: ''
  })
  const uploadRef = useRef<((showResult?: boolean, automatic?: boolean) => Promise<void>) | null>(null)
  const notesRevisionRef = useRef(0)
  const sessionKey = `${session.storedPath ?? session.inputPath ?? session.modName}|${session.sourceLang}|${session.targetLang}`
  const termGlossaryKey = getTermGlossaryStorageKey(
    session.storedPath ?? session.inputPath ?? session.modName ?? 'current',
    session.sourceLang,
    session.targetLang
  )
  const termGlossarySyncFingerprintKey = `polyhedron.cloud-glossary-fingerprint:${termGlossaryKey}`
  useEffect(() => {
    const refreshDirtyState = () => {
      const entries = loadTermGlossary(termGlossaryKey)
      const currentFingerprint = getTermGlossarySyncFingerprint(entries)
      const syncedFingerprint = localStorage.getItem(termGlossarySyncFingerprintKey)
      setTermGlossaryDirty(
        syncedFingerprint === null ? entries.length > 0 : currentFingerprint !== syncedFingerprint
      )
    }
    const handleGlossaryChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string }>).detail
      if (detail?.key === termGlossaryKey) refreshDirtyState()
    }
    refreshDirtyState()
    window.addEventListener(TERM_GLOSSARY_CHANGED_EVENT, handleGlossaryChanged)
    return () => window.removeEventListener(TERM_GLOSSARY_CHANGED_EVENT, handleGlossaryChanged)
  }, [termGlossaryKey, termGlossarySyncFingerprintKey])
  const notesScopeAliases = useMemo<NotesCloudScopeAlias[]>(() => {
    const fileScope = session.storedPath ?? session.inputPath ?? session.modName
    const modScope = session.modName || 'current'
    const entryKeys = session.entries.map(entry => entry.uid || entry.rowId)
    return [
      {
        legacyScope: `translate:${fileScope}:${session.sourceLang}:${session.targetLang}`,
        stableScope: `translate:${modScope}:${session.sourceLang}:${session.targetLang}`,
        entryKeys
      },
      {
        legacyScope: `dialogue:${fileScope}:${session.sourceLang}:${session.targetLang}`,
        stableScope: `dialogue:${modScope}:${session.sourceLang}:${session.targetLang}`,
        entryKeys
      }
    ]
  }, [session.entries, session.inputPath, session.modName, session.sourceLang, session.storedPath, session.targetLang])
  useEffect(() => {
    const handleNotesChanged = (event: Event) => {
      const detail = (event as CustomEvent<NotesChangedDetail>).detail
      if (detail?.source !== 'local') return
      notesRevisionRef.current += 1
      localStorage.setItem(NOTES_DIRTY_KEY, 'true')
      setNotesDirty(true)
    }
    window.addEventListener(NOTES_CHANGED_EVENT, handleNotesChanged)
    return () => window.removeEventListener(NOTES_CHANGED_EVENT, handleNotesChanged)
  }, [])
  // The workspace importer can rewrite stored/input paths. Keep the UI's saved
  // fingerprint keyed by the stable session identity so Download remains
  // "Synced" after the imported workspace is loaded or the app is restarted.
  const syncKey = `polyhedron.cloud-sync.${session.modName}|${session.sourceLang}|${session.targetLang}`
  const lastUploadedKey = `${syncKey}.last-uploaded`
  const lastDownloadedKey = `${syncKey}.last-downloaded`
  const downloadedFingerprintKey = `${syncKey}.downloaded-fingerprint`
  const lastUploadedTranslatedKey = `${syncKey}.last-uploaded-translated`
  const globalLastUploadedKey = 'polyhedron.cloud-sync.last-uploaded'
  const globalLastDownloadedKey = 'polyhedron.cloud-sync.last-downloaded'
  const [fingerprintResult, setFingerprintResult] = useState<{
    entries: typeof session.entries | null
    value: string
  }>({ entries: null, value: '' })
  const currentFingerprint = fingerprintResult.value
  const fingerprintReady = fingerprintResult.entries === session.entries
  useEffect(() => {
    const entries = session.entries
    const controller = new AbortController()
    const timer = setTimeout(() => {
      void calculateSessionFingerprint(entries, controller.signal).then(value => {
        if (!controller.signal.aborted) setFingerprintResult({ entries, value })
      }).catch(error => {
        if (!controller.signal.aborted) console.error('Fingerprint calculation failed', error)
      })
    }, 120)
    return () => { controller.abort(); clearTimeout(timer) }
  }, [session.entries])
  const autoSyncIntervalMinutes = Number(config['cloud_auto_sync_interval'] ?? '0')
  const autoSyncEnabled = Number.isFinite(autoSyncIntervalMinutes) && autoSyncIntervalMinutes > 0
  const translatedCount = useMemo(
    () => session.entries.filter((entry) => entry.target.trim().length > 0).length,
    [session.entries]
  )

  useEffect(() => {
    if (!busy || busyStartedAt === null) return
    const updateElapsed = () => setBusyElapsed(Math.floor((Date.now() - busyStartedAt) / 1000))
    updateElapsed()
    const timer = window.setInterval(updateElapsed, 1000)
    return () => window.clearInterval(timer)
  }, [busy, busyStartedAt])
  autoSyncStateRef.current = {
    busy: busy || !fingerprintReady,
    remoteChanged,
    autoSyncBlocked,
    notesDirty,
    termGlossaryDirty,
    savedFingerprint,
    currentFingerprint
  }

  useEffect(() => {
    setSavedFingerprint(localStorage.getItem(syncKey))
    setRemoteFingerprint(null)
    setLastUploadedAt(localStorage.getItem(lastUploadedKey))
    setLastDownloadedAt(localStorage.getItem(lastDownloadedKey))
    setDownloadedFingerprint(localStorage.getItem(downloadedFingerprintKey))
    setAutoSyncBlocked(false)
  }, [downloadedFingerprintKey, lastDownloadedKey, lastUploadedKey, syncKey])

  // The renderer still has the pre-download session until the user restarts.
  // Consume the marker only in a fresh process, against the imported session.
  const downloadInitiatedThisRun = useRef(false)
  useEffect(() => {
    if (session.phase !== 'loaded' || !fingerprintReady || downloadInitiatedThisRun.current) return
    if (localStorage.getItem(syncKey) !== 'download-pending') return
    // Archive metadata may contain paths from another computer; fingerprint
    // the session loaded on this device instead.
    localStorage.setItem(syncKey, currentFingerprint)
    localStorage.setItem(downloadedFingerprintKey, currentFingerprint)
    setSavedFingerprint(currentFingerprint)
    setDownloadedFingerprint(currentFingerprint)
  }, [currentFingerprint, downloadedFingerprintKey, fingerprintReady, session.phase, syncKey])

  const remoteStampKey = `polyhedron.cloud-sync-remote.${syncKey}`
  const isSynced =
    session.phase === 'loaded' &&
    fingerprintReady &&
    !remoteChanged &&
    savedFingerprint !== null &&
    !notesDirty &&
    !termGlossaryDirty &&
    savedFingerprint === currentFingerprint &&
    (remoteFingerprint === currentFingerprint ||
      (remoteFingerprint === null && downloadedFingerprint === currentFingerprint))

  useEffect(() => {
    if (!connected || session.phase !== 'loaded') return
    // Do not trigger Google's interactive auth just because a session is open;
    // polling starts only after this session has already been synced once.
    if (!localStorage.getItem(syncKey)) return
    let cancelled = false
    const checkRemote = async () => {
      try {
        if (busy) return
        const [stamp, cloudStatus] = await Promise.all([
          window.api.cloud.syncStamp(),
          window.api.cloud.status()
        ])
        if (!cancelled && cloudStatus.fingerprint) setRemoteFingerprint(cloudStatus.fingerprint)
        if (cancelled || autoSyncStateRef.current.busy || !stamp) return
        const previous = localStorage.getItem(remoteStampKey)
        if (!previous) {
          localStorage.setItem(remoteStampKey, stamp)
        } else if (previous !== stamp) {
          // A remote change is only dangerous when this workspace also has
          // unsynced local edits. If local state is already synced, advance the
          // baseline instead of leaving auto-sync paused forever.
          const state = autoSyncStateRef.current
          if (!state.busy && !state.notesDirty && !state.termGlossaryDirty && state.savedFingerprint !== null && state.savedFingerprint === state.currentFingerprint) {
            localStorage.setItem(remoteStampKey, stamp)
            setRemoteChanged(false)
          } else {
            setRemoteChanged(true)
          }
        }
      } catch {
        /* Keep the current status when Drive is temporarily unavailable. */
      }
    }
    void checkRemote()
    const timer = window.setInterval(() => void checkRemote(), 5 * 60 * 1000)
    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [busy, connected, remoteStampKey, savedFingerprint !== null, session.phase])

  useEffect(() => {
    if (!connected || !autoSyncEnabled || session.phase !== 'loaded') {
      setAutoSyncNextAt(null)
      return
    }

    // Re-arm the scheduler after changing the interval. A previous false
    // remote-change signal must not permanently latch the timer in pause.
    setRemoteChanged(false)
    setAutoSyncStatus(null)
    let nextAt = Date.now() + autoSyncIntervalMinutes * 60 * 1000
    setAutoSyncNextAt(nextAt)
    const timer = window.setInterval(() => {
      const now = Date.now()
      setClock(now)
      if (now < nextAt) return

      const state = autoSyncStateRef.current
      nextAt = now + autoSyncIntervalMinutes * 60 * 1000
      setAutoSyncNextAt(nextAt)
      if (
        state.busy ||
        state.remoteChanged ||
        state.autoSyncBlocked ||
        (state.savedFingerprint === state.currentFingerprint && !state.notesDirty && !state.termGlossaryDirty)
      ) {
        setAutoSyncStatus(
          state.busy
            ? 'Waiting for the current sync to finish'
            : state.remoteChanged
              ? 'Paused: Drive changed remotely'
              : state.autoSyncBlocked
                ? 'Paused: review required'
                : 'No local changes'
        )
        return
      }
      setAutoSyncStatus('Preparing upload…')
      void uploadRef.current?.(false, true)
    }, 1000)
    return () => window.clearInterval(timer)
  }, [connected, autoSyncEnabled, autoSyncIntervalMinutes, session.phase])

  async function saveCurrentSession(): Promise<void> {
    await new Promise<void>((resolve) => window.requestAnimationFrame(() => resolve()))
    const latest = sessionRef.current
    if (latest.phase !== 'loaded' || latest.entries.length === 0) return
    const sessionKey = `${latest.storedPath ?? latest.inputPath ?? latest.modName}|${latest.sourceLang}|${latest.targetLang}`
    await window.api.session.save({
      key: sessionKey,
      entries: latest.entries.map(
        ({ uid, target, genderTargets, matchType, needsReview, needsReviewReason, reviewStatus, history }) => ({
          uid,
          target,
          genderTargets,
          matchType,
          needsReview,
          needsReviewReason,
          reviewStatus,
          history
        })
      )
    })
  }

  async function upload(showResult = true, automatic = false): Promise<void> {
    setBusy(true)
    setBusyAction('upload')
    setBusyStartedAt(Date.now())
    if (automatic) setAutoSyncStatus('Uploading workspace…')
    try {
      if (automatic) {
        const lastUploadedTranslated = Number(
          localStorage.getItem(lastUploadedTranslatedKey) ?? ''
        )
        if (
          Number.isFinite(lastUploadedTranslated) &&
          lastUploadedTranslated > 0 &&
          translatedCount < lastUploadedTranslated
        ) {
          setAutoSyncBlocked(true)
          setAutoSyncStatus('Paused: review required')
          toast.warning(
            `Automatic upload paused: local workspace has ${translatedCount.toLocaleString()} translated entries, but the last uploaded version had ${lastUploadedTranslated.toLocaleString()}.`
          )
          return
        }
        const cloudStatus = await window.api.cloud.status()
        // Compare the same metadata file on both sides. The workspace archive
        // and the lightweight sync document are uploaded separately and can
        // legitimately have different Drive modified times.
        const stamp = await window.api.cloud.syncStamp()
        const previousStamp = localStorage.getItem(remoteStampKey)
        if (
          cloudStatus.translated !== null &&
          translatedCount < cloudStatus.translated
        ) {
          setAutoSyncBlocked(true)
          setAutoSyncStatus('Paused: Drive has more translations')
          toast.warning(
            `Automatic upload paused: local workspace has ${translatedCount.toLocaleString()} translated entries, but Drive has ${cloudStatus.translated.toLocaleString()}.`
          )
          return
        }
        if (stamp && !previousStamp) {
          localStorage.setItem(remoteStampKey, stamp)
        }
        if (stamp && previousStamp && previousStamp !== stamp) {
          setRemoteChanged(true)
          setAutoSyncStatus('Paused: Drive changed remotely')
          return
        }
      }
      await saveCurrentSession()
      const notesForUpload = exportNotesForCloud(notesScopeAliases)
      const glossaryEntriesAtUpload = loadTermGlossary(termGlossaryKey)
      const glossaryFingerprintAtUpload = getTermGlossarySyncFingerprint(glossaryEntriesAtUpload)
      const notesFingerprintAtUpload = getNotesFingerprint(notesForUpload)
      const notesRevisionAtUpload = notesRevisionRef.current
      const result = await window.api.cloud.upload({
        sessionKey,
        termGlossary: {
          key: termGlossaryKey,
          entries: glossaryEntriesAtUpload
        },
        gameDataOverrides: { ...loadGameDataOverrides() },
        notes: notesForUpload
      })
      // The in-memory session is the source of truth for the status badge. The
      // workspace archive may normalize its persisted payload, so comparing its
      // service-side fingerprint directly can leave a successful upload marked
      // as unsynced even though the current UI state was uploaded.
      const uploadedFingerprint = result.stats.fingerprint
      localStorage.setItem(termGlossarySyncFingerprintKey, glossaryFingerprintAtUpload)
      setTermGlossaryDirty(
        getTermGlossarySyncFingerprint(loadTermGlossary(termGlossaryKey)) !== glossaryFingerprintAtUpload
      )
      localStorage.setItem(syncKey, uploadedFingerprint)
      setSavedFingerprint(uploadedFingerprint)
      setRemoteFingerprint(result.stats.fingerprint)
      const uploadedAt = result.modifiedTime ?? new Date().toISOString()
      localStorage.setItem(lastUploadedKey, uploadedAt)
      localStorage.setItem(globalLastUploadedKey, uploadedAt)
      localStorage.setItem(lastUploadedTranslatedKey, String(translatedCount))
      setLastUploadedAt(uploadedAt)
      setAutoSyncBlocked(false)
      localStorage.setItem(NOTES_SYNC_FINGERPRINT_KEY, notesFingerprintAtUpload)
      if (notesRevisionRef.current === notesRevisionAtUpload) {
        localStorage.setItem(NOTES_DIRTY_KEY, 'false')
        setNotesDirty(false)
      }
      const stamp = await window.api.cloud.syncStamp()
      if (stamp) localStorage.setItem(remoteStampKey, stamp)
      setRemoteChanged(false)
      if (showResult) {
        setOpen(false)
        setSyncProgress(100)
        if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current)
        setPillNotice('upload-completed')
        noticeTimerRef.current = window.setTimeout(() => {
          setPillNotice((current) => (current === 'upload-completed' ? null : current))
          noticeTimerRef.current = null
        }, 2800)
      }
      void window.api.window.notifySyncComplete({ direction: 'upload', ...result.stats })
      if (automatic) {
        setAutoSyncStatus('Last automatic sync completed')
        toast.success(`Automatic ${providerLabel} sync completed.`)
      }
    } catch (error) {
      if (automatic) setAutoSyncStatus('Automatic sync failed')
      toast.error(error instanceof Error ? error.message : `${providerLabel} upload failed.`)
    } finally {
      setBusy(false)
      setBusyAction(null)
      setBusyStartedAt(null)
      setBusyElapsed(0)
    }
  }

  uploadRef.current = upload

  async function download(): Promise<void> {
    setBusy(true)
    setBusyAction('download')
    setBusyStartedAt(Date.now())
    try {
      const result = await window.api.cloud.download({ sessionKey, termGlossaryKey })
      if (result.termGlossary) {
        localStorage.setItem(termGlossaryKey, JSON.stringify(result.termGlossary))
        localStorage.setItem(
          termGlossarySyncFingerprintKey,
          getTermGlossarySyncFingerprint(result.termGlossary)
        )
        setTermGlossaryDirty(false)
      }
      if (result.gameDataOverrides) {
        saveGameDataOverrides(parseGameDataOverrides(result.gameDataOverrides))
      }
      if (result.notes) importNotesFromCloud(result.notes)
      const currentLocalNotes = exportNotesForCloud()
      const remoteNotes = result.notes ?? {}
      const notesFingerprintInDrive = getNotesFingerprint(remoteNotes)
      const localNotesMissingFromDrive = getNotesFingerprint(currentLocalNotes) !== notesFingerprintInDrive
      localStorage.setItem(NOTES_SYNC_FINGERPRINT_KEY, notesFingerprintInDrive)
      localStorage.setItem(NOTES_DIRTY_KEY, String(localNotesMissingFromDrive))
      setNotesDirty(localNotesMissingFromDrive)
      downloadInitiatedThisRun.current = true
      localStorage.setItem(syncKey, 'download-pending')
      setSavedFingerprint('download-pending')
      setRemoteFingerprint(null)
      const downloadedAt = new Date().toISOString()
      localStorage.setItem(lastDownloadedKey, downloadedAt)
      localStorage.setItem(globalLastDownloadedKey, downloadedAt)
      setLastDownloadedAt(downloadedAt)
      const stamp = await window.api.cloud.syncStamp()
      if (stamp) localStorage.setItem(remoteStampKey, stamp)
      setRemoteChanged(false)
      setOpen(false)
      setSyncProgress(100)
      if (noticeTimerRef.current !== null) window.clearTimeout(noticeTimerRef.current)
      setPillNotice('restart-ready')
      void window.api.window.notifySyncComplete({ direction: 'download', ...result.stats })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `${providerLabel} download failed.`)
    } finally {
      setBusy(false)
      setBusyAction(null)
      setBusyStartedAt(null)
      setBusyElapsed(0)
    }
  }

  const activeProgress: { direction: 'upload' | 'download'; percent: number } | null = busy
    ? { direction: busyAction === 'download' ? 'download' : 'upload', percent: syncProgress }
    : null

  const activeUploadCompleted = !busy && pillNotice === 'upload-completed'
  const activeRestartReady = !busy && pillNotice === 'restart-ready'
  const effectiveSynced = isSynced

  return (
    <div
      className="pointer-events-auto relative z-[110] mr-1 flex items-center gap-1"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      {activeProgress ? (
        (() => {
          const percent = Math.max(0, Math.min(100, activeProgress.percent))
          const rounded = Math.round(percent)
          const label = activeProgress.direction === 'download' ? 'Downloading…' : 'Uploading…'
          const Icon = activeProgress.direction === 'download' ? CloudDownload : CloudUpload
          return (
            <div
              role="progressbar"
              aria-label={label}
              aria-valuenow={rounded}
              aria-valuemin={0}
              aria-valuemax={100}
              className="relative isolate flex h-[30px] min-w-[164px] items-center justify-center overflow-hidden rounded-full border text-[12px] leading-none font-medium select-none transition-all duration-200"
              style={{
                borderColor: 'color-mix(in srgb, var(--poly-accent, #2F71E3) 55%, var(--poly-border-strong, #2c2c35))',
                background: `linear-gradient(to right, var(--poly-accent, #2F71E3) ${percent}%, var(--poly-surface, #17171c) ${percent}%)`
              }}
            >
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5 text-[var(--poly-fg,#f1f1f1)]"
                style={{ clipPath: `inset(0 0 0 ${percent}%)` }}
              >
                <span className="flex items-center gap-1.5">
                  <Icon size={13} strokeWidth={2} />
                  <span>{label}</span>
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{busy ? formatElapsed(busyElapsed) : `${rounded}%`}</span>
              </span>
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 z-10 flex items-center justify-between px-3.5 font-semibold"
                style={{
                  clipPath: `inset(0 ${100 - percent}% 0 0)`,
                  color: 'var(--poly-accent-foreground, #ffffff)'
                }}
              >
                <span className="flex items-center gap-1.5">
                  <Icon size={13} strokeWidth={2.2} />
                  <span>{label}</span>
                </span>
                <span className="shrink-0 whitespace-nowrap tabular-nums">{busy ? formatElapsed(busyElapsed) : `${rounded}%`}</span>
              </span>
            </div>
          )
        })()
      ) : activeRestartReady ? (
        <button
          type="button"
          onClick={() => void window.api.window.relaunch()}
          style={{
            backgroundColor: 'var(--poly-accent, #2F71E3)',
            color: 'var(--poly-accent-foreground, #ffffff)',
            boxShadow: '0 2px 10px color-mix(in srgb, var(--poly-accent, #2F71E3) 34%, transparent)'
          }}
          className="poly-dropdown-in group flex h-[30px] cursor-pointer items-center gap-1.5 rounded-full border border-transparent px-3.5 text-[12.5px] leading-none font-medium transition-all duration-150 hover:brightness-110"
        >
          <span>Restart to Apply</span>
          <ArrowRight
            size={13.5}
            strokeWidth={2.1}
            className="shrink-0 transition-transform duration-150 group-hover:translate-x-0.5"
          />
        </button>
      ) : activeUploadCompleted ? (
        <div
          role="status"
          className="poly-dropdown-in flex h-[30px] items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/14 px-3.5 text-[12px] leading-none font-medium text-emerald-300 select-none"
        >
          <Check size={13.5} strokeWidth={2.3} className="shrink-0" />
          <span>Upload completed</span>
        </div>
      ) : (
        <button
          type="button"
          aria-label={`${providerLabel} cloud sync`}
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
          disabled={busy}
          className={`cloud-sync-button pointer-events-auto relative flex h-[30px] cursor-pointer items-center gap-2 overflow-hidden rounded-full border px-3 text-[12px] leading-none font-medium transition-colors disabled:cursor-wait disabled:opacity-70 ${
            open
              ? 'border-[var(--poly-border-strong,#34343e)] bg-[var(--poly-surface-elevated,#23232a)] text-white'
              : 'border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#15151a)] text-[#d4d5dc] hover:bg-[var(--poly-surface-elevated,#212128)] hover:text-white'
          }`}
        >
          {!connected ? (
            <Cloud size={14} strokeWidth={1.75} className="shrink-0 text-[#8b8d98]" />
          ) : effectiveSynced ? (
            <CloudCheck size={14} strokeWidth={1.8} className="shrink-0 text-emerald-400" />
          ) : (
            <CloudOff size={14} strokeWidth={1.8} className="shrink-0 text-red-400" />
          )}
          <span>
            {!connected
              ? providerLabel
              : effectiveSynced
                ? 'Synced'
                : 'Not synced'}
          </span>
          <ChevronDown
            size={11}
            strokeWidth={2}
            className={`shrink-0 text-[#8b8d98] transition-transform duration-150 ${open ? 'rotate-180 text-white' : ''}`}
          />
        </button>
      )}

      {open && !busy && (
        <div
          role="menu"
          style={{ transformOrigin: 'top right' }}
          className="poly-dropdown-in pointer-events-auto absolute top-[36px] right-0 z-[200] flex min-w-[224px] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-[14px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-surface,#141418)] shadow-[0_4px_12px_rgba(0,0,0,0.22)] select-none"
        >
          {!connected ? (
            <div className="p-1.5">
              <button
                type="button"
                disabled={connecting}
                onClick={() => void connect()}
                className="flex h-8.5 w-full cursor-pointer items-center justify-between gap-2 rounded-lg px-2.5 text-left text-[13px] font-normal text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:opacity-60"
              >
                <span>
                  {connecting
                    ? 'Connecting…'
                    : provider === 'google-drive'
                      ? 'Connect Google Drive'
                      : `Configure ${providerLabel}…`}
                </span>
                {connecting && <LoaderCircle size={13} className="animate-spin text-[#9a9ba6]" />}
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center justify-between gap-3 border-b border-[var(--poly-border,#1f1f26)] px-3.5 py-2.5">
                <span className="text-[12px] font-medium text-[#8b8d98]">{providerLabel}</span>
                <span
                  className={`inline-flex items-center gap-1.5 text-[11.5px] font-medium ${
                    effectiveSynced ? 'text-emerald-400' : 'text-red-300'
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${effectiveSynced ? 'bg-emerald-400' : 'bg-red-400'}`} />
                  {effectiveSynced ? 'Up to date' : 'Pending'}
                </span>
              </div>

              {autoSyncEnabled && (
                <div className="border-b border-[var(--poly-border,#1f1f26)] px-3.5 py-2 text-[11.5px] text-[#83858f]">
                  <div className="flex items-center justify-between gap-3">
                    <span>Auto-sync</span>
                    <span className="tabular-nums text-[#bcbdc5]">
                      {autoSyncNextAt === null ? '—' : `in ${formatRemaining(autoSyncNextAt - clock)}`}
                    </span>
                  </div>
                  {autoSyncStatus && (
                    <div className="mt-0.5 max-w-48 truncate text-[10.5px] text-[#7c7d85]">
                      {autoSyncStatus}
                    </div>
                  )}
                </div>
              )}

              <div className="space-y-0.5 p-1.5">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setOpen(false); setConfirmAction('upload') }}
                  className="group flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left whitespace-nowrap transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  <CloudUpload
                    size={15}
                    strokeWidth={1.75}
                    className="mt-0.5 shrink-0 text-[#9a9ba6] transition-colors group-hover:text-white"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-normal text-[var(--poly-fg,#f1f1f1)]">
                      Upload workspace
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#7c7d85]">
                      {formatSyncDate(lastUploadedAt)}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => { setOpen(false); setConfirmAction('download') }}
                  className="group flex w-full cursor-pointer items-start gap-2.5 rounded-lg px-2.5 py-2 text-left whitespace-nowrap transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  <CloudDownload
                    size={15}
                    strokeWidth={1.75}
                    className="mt-0.5 shrink-0 text-[#9a9ba6] transition-colors group-hover:text-white"
                  />
                  <span className="min-w-0">
                    <span className="block text-[13px] font-normal text-[var(--poly-fg,#f1f1f1)]">
                      Download workspace
                    </span>
                    <span className="mt-0.5 block text-[11px] text-[#7c7d85]">
                      {formatSyncDate(lastDownloadedAt)}
                    </span>
                  </span>
                </button>
              </div>

              {autoSyncBlocked && (
                <div className="mx-2 mb-2 rounded-xl border border-amber-500/25 bg-amber-500/8 px-3 py-2 text-[11px] leading-4 text-amber-200/90" role="status">
                  Automatic upload paused because this workspace has fewer translated entries than
                  the last uploaded version.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {confirmAction && (
        <div
          className="app-modal-overlay fixed inset-0 z-100 flex items-center justify-center bg-black/65 backdrop-blur-[2px]"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setConfirmAction(null)
          }}
        >
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="cloud-sync-confirm-title"
            aria-describedby="cloud-sync-confirm-description"
            className="app-modal-panel w-[380px] overflow-hidden rounded-[18px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-bg,#0c0c0f)] shadow-[0_24px_64px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--poly-border,#1b1b22)] px-5 py-4">
              <div className="flex items-center gap-2.5 text-[14px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                {confirmAction === 'download' ? (
                  <Download size={16} className="text-[#bcbdc5]" />
                ) : (
                  <Upload size={16} className="text-[#bcbdc5]" />
                )}
                <span id="cloud-sync-confirm-title">
                  {confirmAction === 'download' ? 'Download workspace?' : 'Upload workspace?'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Close"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5">
              <p id="cloud-sync-confirm-description" className="m-0 text-[13px] leading-5 text-[#8b8d98]">
                {confirmAction === 'download'
                  ? 'Replace this workspace with the cloud copy?'
                  : 'Overwrite the cloud workspace with this one?'}
              </p>
              <div className="mt-5 flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const action = confirmAction
                    setConfirmAction(null)
                    if (action === 'upload') void upload()
                    else void download()
                  }}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                >
                  {confirmAction === 'download' ? <Download size={13} /> : <Upload size={13} />}
                  {confirmAction === 'download' ? 'Download now' : 'Upload now'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {syncResult && (
        <div
          className="app-modal-overlay fixed inset-0 z-100 flex items-center justify-center bg-black/65 backdrop-blur-[2px]"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Cloud sync result"
            className="app-modal-panel w-[380px] overflow-hidden rounded-[18px] border border-[var(--poly-border-strong,#27272e)] bg-[var(--poly-bg,#0c0c0f)] shadow-[0_24px_64px_rgba(0,0,0,0.75)]"
          >
            <div className="flex items-center justify-between border-b border-[var(--poly-border,#1b1b22)] px-5 py-4">
              <div className="flex items-center gap-2.5 text-[14px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
                {syncResult.direction === 'download' ? (
                  <Download size={16} className="text-[#bcbdc5]" />
                ) : (
                  <Upload size={16} className="text-[#bcbdc5]" />
                )}
                {syncResult.direction === 'download'
                  ? 'Workspace downloaded'
                  : 'Workspace uploaded'}
              </div>
              <button
                type="button"
                onClick={() => setSyncResult(null)}
                aria-label="Close"
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-full text-[#8b8d98] transition-colors hover:bg-[#232326] hover:text-white"
              >
                <X size={16} />
              </button>
            </div>
            <div className="p-5">
              <p className="m-0 text-[13px] leading-5 text-[#8b8d98]">
                {syncResult.direction === 'download'
                  ? 'The cloud workspace was imported successfully.'
                  : `The current workspace was saved to ${providerLabel} successfully.`}
              </p>
              <div className="mt-4 rounded-xl border border-[var(--poly-border,#1f1f26)] bg-[var(--poly-surface-deep,#09090b)] px-3.5 py-2.5 text-[13px]">
                <span className="font-semibold text-[var(--poly-fg,#f1f1f1)] tabular-nums">
                  {syncResult.translated.toLocaleString()}
                </span>
                <span className="text-[#83858f] tabular-nums">
                  {' '}
                  / {syncResult.total.toLocaleString()} entries translated
                </span>
              </div>
              {syncResult.direction === 'download' && (
                <div className="mt-5 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setSyncResult(null)}
                    className="inline-flex h-8.5 cursor-pointer items-center rounded-full border border-[var(--poly-border,#24242b)] bg-transparent px-4 text-xs font-medium text-[#9a9ba6] transition-colors hover:bg-[var(--poly-surface,#17171c)] hover:text-white"
                  >
                    Later
                  </button>
                  <button
                    type="button"
                    onClick={() => void window.api.window.relaunch()}
                    className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
                  >
                    <RotateCw size={13} aria-hidden="true" />
                    Restart now
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
