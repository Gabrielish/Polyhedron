import { CheckCircle2, Cloud, CloudCog, CloudOff, Download, LoaderCircle, LogIn, RotateCw, Upload, X } from 'lucide-react'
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
  const remainder = seconds % 60
  return minutes > 0 ? `${minutes}m ${String(remainder).padStart(2, '0')}s` : `${remainder}s`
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
  const [connecting, setConnecting] = useState(false)
  useEffect(() => {
    let active = true
    const refresh = () => { void window.api.cloud.account().then(account => { if (active) setConnected(account.connected) }).catch(() => {}) }
    refresh()
    window.addEventListener('polyhedron:cloud-account-changed', refresh)
    return () => { active = false; window.removeEventListener('polyhedron:cloud-account-changed', refresh) }
  }, [open])
  const connect = async () => {
    setConnecting(true)
    try {
      const account = await window.api.cloud.connect()
      setConnected(account.connected)
      window.dispatchEvent(new Event('polyhedron:cloud-account-changed'))
      if (account.connected) toast.success('Google Drive connected.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Google Drive authentication failed.')
    } finally { setConnecting(false) }
  }
  const [busy, setBusy] = useState(false)
  const [busyAction, setBusyAction] = useState<'upload' | 'download' | null>(null)
  const [busyStartedAt, setBusyStartedAt] = useState<number | null>(null)
  const [busyElapsed, setBusyElapsed] = useState(0)
  const [confirmAction, setConfirmAction] = useState<'upload' | 'download' | null>(null)
  const [syncResult, setSyncResult] = useState<SyncResult | null>(null)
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
        setSyncResult({ direction: 'upload', ...result.stats })
        setOpen(false)
      }
      void window.api.window.notifySyncComplete({ direction: 'upload', ...result.stats })
      if (automatic) {
        setAutoSyncStatus('Last automatic sync completed')
        toast.success('Automatic Google Drive sync completed.')
      }
    } catch (error) {
      if (automatic) setAutoSyncStatus('Automatic sync failed')
      toast.error(error instanceof Error ? error.message : 'Google Drive upload failed.')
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
      setSyncResult({ direction: 'download', ...result.stats })
      setOpen(false)
      void window.api.window.notifySyncComplete({ direction: 'download', ...result.stats })
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Google Drive download failed.')
    } finally {
      setBusy(false)
      setBusyAction(null)
      setBusyStartedAt(null)
      setBusyElapsed(0)
    }
  }

  return (
    <div
      className="pointer-events-auto relative z-[110] mr-2 flex items-center gap-1"
      style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        title="Google Drive cloud sync"
        onClick={() => setOpen((value) => !value)}
        disabled={busy}
        className={`cloud-sync-button pointer-events-auto relative flex h-7 items-center gap-1.5 overflow-hidden rounded-md border px-2.5 text-[11px] font-semibold transition disabled:opacity-60 ${
          isSynced
            ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15'
            : 'border-amber-500/50 bg-amber-500/10 text-amber-300 hover:bg-amber-500/15'
        }`}
      >
        {busy ? (
          <LoaderCircle size={13} className="animate-spin" />
        ) : !connected ? (
          <Cloud size={13} />
        ) : isSynced ? (
          <CheckCircle2 size={13} />
        ) : (
          <CloudOff size={13} />
        )}
        {busy
          ? busyAction === 'upload'
            ? 'Uploading…'
            : busyAction === 'download'
              ? 'Downloading…'
              : 'Syncing…'
          : !connected ? 'Google Drive' : isSynced
            ? 'Synced'
            : 'Not synced'}
        {busy && <span className="ml-auto text-[10px] tabular-nums opacity-75">{formatElapsed(busyElapsed)}</span>}
        {busy && (
          <span className="cloud-sync-loading-track pointer-events-none absolute inset-x-0 bottom-0 h-0.5">
            <span className="cloud-sync-loading-bar block h-full w-1/3 rounded-full bg-current" />
          </span>
        )}
      </button>

      {open && !busy && (
        <div className="pointer-events-auto absolute top-8 right-0 z-[200] inline-flex w-max max-w-[calc(100vw-2rem)] flex-col rounded-lg border border-neutral-700 bg-[#131518] p-1.5 shadow-2xl">
          {!connected ? <button type="button" disabled={connecting} onClick={() => void connect()}
            className="flex w-full cursor-pointer items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-neutral-300 transition-colors hover:bg-neutral-800 disabled:opacity-60">
            {connecting ? <LoaderCircle size={14} className="animate-spin text-amber-300"/> : <LogIn size={14} className="text-amber-300"/>}
            {connecting ? 'Connecting…' : 'Connect Google Drive'}
          </button> : <>
          {autoSyncEnabled && (
            <div className="mb-1 flex items-start gap-2 rounded-md border-b border-[#2a2f37] px-2.5 py-2.5">
              <CloudCog size={15} className="mt-0.5 shrink-0 text-amber-300" />
              <span className="min-w-0">
                <span className="block text-xs font-medium text-neutral-200">Auto-sync active</span>
                <span className="mt-0.5 block text-[10px] text-neutral-500">
                  Next sync in{' '}
                  <span className="tabular-nums text-neutral-400">
                    {autoSyncNextAt === null ? '—' : formatRemaining(autoSyncNextAt - clock)}
                  </span>
                </span>
                {autoSyncStatus && (
                  <span className="mt-0.5 block max-w-56 truncate text-[10px] text-amber-300/70">
                    {autoSyncStatus}
                  </span>
                )}
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => { setOpen(false); setConfirmAction('upload') }}
            className="flex w-full cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs whitespace-nowrap text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            <Upload size={14} className="text-amber-300" />
            <span className="min-w-0">
              <span className="block">Upload workspace</span>
              <span className="mt-0.5 block text-[10px] text-neutral-500">
                {formatSyncDate(lastUploadedAt)}
              </span>
            </span>
          </button>
          <button
            type="button"
            onClick={() => { setOpen(false); setConfirmAction('download') }}
            className="flex w-full cursor-pointer items-start gap-2 rounded-md px-2.5 py-2 text-left text-xs whitespace-nowrap text-neutral-300 transition-colors hover:bg-neutral-800"
          >
            <Download size={14} className="text-amber-300" />
            <span className="min-w-0">
              <span className="block">Download workspace</span>
              <span className="mt-0.5 block text-[10px] text-neutral-500">
                {formatSyncDate(lastDownloadedAt)}
              </span>
            </span>
          </button>
          {autoSyncBlocked && (
            <div className="app-message mx-2 mt-1 rounded-xl border px-2.5 py-2 text-[10px] leading-4" data-message-tone="warning" role="status">
              Automatic upload paused because this workspace has fewer translated entries than
              the last uploaded version.
            </div>
          )}
          </>}
        </div>
      )}

      {confirmAction && (
        <div
          className="app-modal-overlay fixed inset-0 z-100 flex items-center justify-center bg-black/55"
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
            className="app-modal-panel w-[360px] overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416]"
          >
            <div className="flex items-start justify-between border-b border-[#2b2e36] px-4 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-neutral-100">
                {confirmAction === 'download' ? (
                  <Download size={17} className="text-amber-300" />
                ) : (
                  <Upload size={17} className="text-amber-300" />
                )}
                <span id="cloud-sync-confirm-title">
                  {confirmAction === 'download' ? 'Download workspace?' : 'Upload workspace?'}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                aria-label="Close"
                className="rounded-lg border border-[#34343e] p-1.5 text-neutral-400 transition-colors hover:border-neutral-500 hover:bg-white/5 hover:text-neutral-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4">
              <p id="cloud-sync-confirm-description" className="m-0 whitespace-nowrap text-[13px] text-neutral-400">
                {confirmAction === 'download'
                  ? 'Replace this workspace with the cloud copy?'
                  : 'Overwrite the cloud workspace with this one?'}
              </p>
              <div className="mt-4 flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    const action = confirmAction
                    setConfirmAction(null)
                    if (action === 'upload') void upload()
                    else void download()
                  }}
                  className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-400"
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
          className="app-modal-overlay fixed inset-0 z-100 flex items-center justify-center bg-black/55"
          style={{ WebkitAppRegion: 'no-drag' } as React.CSSProperties}
        >
          <div role="dialog" aria-modal="true" aria-label="Cloud sync result" className="app-modal-panel w-[360px] overflow-hidden rounded-xl border border-neutral-800/80 bg-[#141416]">
            <div className="flex items-start justify-between border-b border-[#2b2e36] px-4 py-3.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-neutral-100">
                {syncResult.direction === 'download' ? (
                  <Download size={17} className="text-amber-300" />
                ) : (
                  <Upload size={17} className="text-amber-300" />
                )}
                {syncResult.direction === 'download'
                  ? 'Workspace downloaded'
                  : 'Workspace uploaded'}
              </div>
              <button
                type="button"
                onClick={() => setSyncResult(null)}
                aria-label="Close"
                className="rounded-lg border border-[#34343e] p-1.5 text-neutral-400 transition-colors hover:border-neutral-500 hover:bg-white/5 hover:text-neutral-100"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-4">
              <p className="m-0 text-sm leading-5 text-neutral-400">
                {syncResult.direction === 'download'
                  ? 'The cloud workspace was imported successfully.'
                  : 'The current workspace was saved to Google Drive successfully.'}
              </p>
              <div className="mt-3 rounded-lg border border-amber-500/25 bg-amber-500/8 px-3 py-2.5 text-sm">
                <span className="font-semibold text-amber-300">
                  {syncResult.translated.toLocaleString()}
                </span>
                <span className="text-neutral-400">
                  {' '}
                  / {syncResult.total.toLocaleString()} entries translated
                </span>
              </div>
              {syncResult.direction === 'download' && (
                <div className="mt-3 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => void window.api.window.relaunch()}
                    className="inline-flex items-center gap-1.5 rounded-md bg-amber-500 px-3 py-2 text-xs font-semibold text-black hover:bg-amber-400"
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
