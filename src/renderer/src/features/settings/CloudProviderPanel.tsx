import {
  Check,
  Cloud,
  Eye,
  EyeOff,
  FolderOpen,
  FolderSync,
  GitBranch,
  Globe,
  LoaderCircle,
  LogIn,
  LogOut,
  Mail,
  UserRound
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { STORED_SECRET_MARKER } from '../../../../shared/secret-config'
import type { CloudAccountInfo, CloudProviderId, ConfigKey } from '../../../../preload/api-types'
import { formatSyncDate } from '@/utils/formatSyncDate'

export const CLOUD_PROVIDER_META: Record<
  CloudProviderId,
  { label: string; description: string }
> = {
  'google-drive': {
    label: 'Google Drive',
    description: 'Sync directly to your Google Drive account.'
  },
  folder: {
    label: 'Sync Folder',
    description: 'Back up to any iCloud Drive, OneDrive, Dropbox, or local folder.'
  },
  webdav: {
    label: 'WebDAV',
    description: 'Sync with Nextcloud, ownCloud, Koofr, pCloud, or NAS.'
  },
  github: {
    label: 'GitHub',
    description: 'Store backups as a Release asset (up to 2 GB) in a private repo.'
  }
}

export function resolveCloudProvider(raw?: string): CloudProviderId {
  if (raw === 'folder' || raw === 'webdav' || raw === 'github') return raw
  return 'google-drive'
}

export function CloudProviderIcon({
  provider,
  connected,
  size = 18
}: {
  provider: CloudProviderId
  connected: boolean
  size?: number
}): React.JSX.Element {
  if (provider === 'folder') return <FolderSync size={size} />
  if (provider === 'webdav') return <Globe size={size} />
  if (provider === 'github') return <GitBranch size={size} />
  return connected ? <UserRound size={size} /> : <Cloud size={size} />
}

export function CloudProviderSettingsCard({
  config,
  setConfig,
  cloudAccount,
  setCloudAccount,
  cloudAccountBusy,
  hideIdentity = false,
  onToggleGoogleAccount,
  lastCloudUpload,
  lastCloudDownload,
  renderProviderSelect,
  renderIntervalSelect
}: {
  config: Partial<Record<ConfigKey, string>>
  setConfig: (key: ConfigKey, value: string) => Promise<void>
  cloudAccount: CloudAccountInfo | null
  setCloudAccount: (account: CloudAccountInfo | null) => void
  cloudAccountBusy: boolean
  hideIdentity?: boolean
  onToggleGoogleAccount: () => Promise<void>
  lastCloudUpload: string | null
  lastCloudDownload: string | null
  renderProviderSelect: (
    value: CloudProviderId,
    onChange: (next: CloudProviderId) => void
  ) => React.ReactNode
  renderIntervalSelect: () => React.ReactNode
}): React.JSX.Element {
  const provider = resolveCloudProvider(config['cloud_sync_provider'])
  const meta = CLOUD_PROVIDER_META[provider]

  const [webdavUrl, setWebdavUrl] = useState(config['cloud_webdav_url'] ?? '')
  const [webdavUser, setWebdavUser] = useState(config['cloud_webdav_username'] ?? '')
  const [webdavPass, setWebdavPass] = useState('')
  const [showWebdavPass, setShowWebdavPass] = useState(false)
  const webdavPassSaved = config['cloud_webdav_password'] === STORED_SECRET_MARKER

  const [githubRepo, setGithubRepo] = useState(config['cloud_github_repo'] ?? '')
  const [githubToken, setGithubToken] = useState('')
  const [showGithubToken, setShowGithubToken] = useState(false)
  const githubTokenSaved = config['cloud_github_token'] === STORED_SECRET_MARKER

  const [busy, setBusy] = useState(false)

  useEffect(() => {
    setWebdavUrl(config['cloud_webdav_url'] ?? '')
  }, [config['cloud_webdav_url']])

  useEffect(() => {
    setWebdavUser(config['cloud_webdav_username'] ?? '')
  }, [config['cloud_webdav_username']])

  useEffect(() => {
    setGithubRepo(config['cloud_github_repo'] ?? '')
  }, [config['cloud_github_repo']])

  const refreshAccount = async () => {
    const account = await window.api.cloud.account().catch(() => null)
    setCloudAccount(account)
    window.dispatchEvent(new Event('polyhedron:cloud-account-changed'))
  }

  const handleProviderChange = async (next: CloudProviderId) => {
    await setConfig('cloud_sync_provider', next)
    await refreshAccount()
  }

  const handleChooseFolder = async () => {
    setBusy(true)
    try {
      const selected = await window.api.fs.openFolder()
      if (!selected) return
      await setConfig('cloud_folder_path', selected)
      await refreshAccount()
      toast.success('Sync folder selected.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Unable to select folder.')
    } finally {
      setBusy(false)
    }
  }

  const handleDisconnectOther = async () => {
    setBusy(true)
    try {
      await window.api.cloud.disconnect()
      if (provider === 'folder') await setConfig('cloud_folder_path', '')
      if (provider === 'webdav') setWebdavPass('')
      if (provider === 'github') setGithubToken('')
      await refreshAccount()
      toast.success(`${meta.label} disconnected.`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Could not disconnect ${meta.label}.`)
    } finally {
      setBusy(false)
    }
  }

  const handleSaveAndTestWebDav = async () => {
    setBusy(true)
    try {
      await setConfig('cloud_webdav_url', webdavUrl.trim())
      await setConfig('cloud_webdav_username', webdavUser.trim())
      if (webdavPass.trim()) {
        await setConfig('cloud_webdav_password', webdavPass.trim())
        setWebdavPass('')
      }
      const account = await window.api.cloud.connect()
      setCloudAccount(account)
      window.dispatchEvent(new Event('polyhedron:cloud-account-changed'))
      toast.success('WebDAV connected.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'WebDAV connection failed.')
    } finally {
      setBusy(false)
    }
  }

  const handleSaveAndTestGitHub = async () => {
    setBusy(true)
    try {
      await setConfig('cloud_github_repo', githubRepo.trim())
      if (githubToken.trim()) {
        await setConfig('cloud_github_token', githubToken.trim())
        setGithubToken('')
      }
      const account = await window.api.cloud.connect()
      setCloudAccount(account)
      window.dispatchEvent(new Event('polyhedron:cloud-account-changed'))
      toast.success('GitHub repository connected.')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'GitHub connection failed.')
    } finally {
      setBusy(false)
    }
  }

  const folderPath = config['cloud_folder_path'] ?? ''

  return (
    <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium text-neutral-100">Sync provider</div>
          <p className="mt-0.5 text-[12px] text-[#83858f]">{meta.description}</p>
        </div>
        <div className="shrink-0">{renderProviderSelect(provider, (next) => void handleProviderChange(next))}</div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="text-[14px] font-medium text-neutral-100">Automatic workspace upload</div>
          <p className="mt-0.5 text-[12px] text-[#83858f]">
            Periodically back up translation changes to {meta.label}.
          </p>
        </div>
        <div className="shrink-0">{renderIntervalSelect()}</div>
      </div>

      {provider === 'google-drive' && (
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-4">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            {!hideIdentity && cloudAccount?.photoDataUrl ? (
              <img src={cloudAccount.photoDataUrl} alt="" className="h-10 w-10 shrink-0 rounded-full object-cover" />
            ) : (
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-neutral-300">
                {cloudAccount?.connected ? <UserRound size={18} /> : <Cloud size={18} />}
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="truncate text-[14px] font-medium text-neutral-100">
                {cloudAccount?.connected
                  ? hideIdentity
                    ? 'Google account'
                    : cloudAccount.displayName || 'Google account'
                  : 'Google Drive'}
              </p>
              <p className="mt-0.5 flex items-center gap-1.5 text-xs text-[#83858f]">
                {cloudAccount?.connected && !hideIdentity && <Mail size={12} className="shrink-0" />}
                <span className="truncate">
                  {cloudAccount?.connected
                    ? hideIdentity
                      ? 'Connected · Details hidden'
                      : cloudAccount.emailAddress || 'Account connected'
                    : 'Connect to sync your workspace across devices.'}
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => void onToggleGoogleAccount()}
            disabled={cloudAccountBusy}
            className="inline-flex h-8.5 shrink-0 cursor-pointer items-center gap-2 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-wait disabled:opacity-60"
          >
            {cloudAccountBusy ? (
              <LoaderCircle size={13} className="animate-spin" />
            ) : cloudAccount?.connected ? (
              <LogOut size={13} />
            ) : (
              <LogIn size={13} />
            )}
            {cloudAccountBusy ? 'Connecting…' : cloudAccount?.connected ? 'Disconnect' : 'Connect'}
          </button>
        </div>
      )}

      {provider === 'folder' && (
        <div className="space-y-3 px-4 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/5 text-neutral-300">
                <FolderSync size={18} />
              </div>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-medium text-neutral-100">
                  {folderPath ? cloudAccount?.displayName || 'Sync Folder' : 'No folder selected'}
                </p>
                <p className="mt-0.5 truncate font-mono text-[11.5px] text-[#83858f]">
                  {folderPath || 'Pick an iCloud Drive, OneDrive, Dropbox, or local folder.'}
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {folderPath && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisconnectOther()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#23232b)] bg-transparent px-3.5 text-xs font-medium text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  <LogOut size={13} />
                  Clear
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleChooseFolder()}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)]"
              >
                <FolderOpen size={13} />
                {folderPath ? 'Change folder…' : 'Choose folder…'}
              </button>
            </div>
          </div>
        </div>
      )}

      {provider === 'webdav' && (
        <div className="space-y-3 px-4 py-4">
          <div className="space-y-2.5">
            <div>
              <label htmlFor="cloud-webdav-url" className="mb-1 block text-[11.5px] font-medium text-[#83858f]">
                Server folder URL
              </label>
              <input
                id="cloud-webdav-url"
                type="url"
                value={webdavUrl}
                onChange={(e) => setWebdavUrl(e.target.value)}
                placeholder="https://cloud.example.com/remote.php/dav/files/user/Polyhedron"
                className="h-9 w-full rounded-xl border border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#141418)] px-3 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
              />
            </div>

            <div className="grid gap-2.5 sm:grid-cols-2">
              <div>
                <label htmlFor="cloud-webdav-user" className="mb-1 block text-[11.5px] font-medium text-[#83858f]">
                  Username
                </label>
                <input
                  id="cloud-webdav-user"
                  type="text"
                  value={webdavUser}
                  onChange={(e) => setWebdavUser(e.target.value)}
                  placeholder="your-username"
                  className="h-9 w-full rounded-xl border border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#141418)] px-3 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
                />
              </div>

              <div>
                <label htmlFor="cloud-webdav-pass" className="mb-1 block text-[11.5px] font-medium text-[#83858f]">
                  Password / App password
                </label>
                <div className="provider-api-key-field flex h-9 items-center rounded-xl border border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#141418)] px-3 focus-within:border-[var(--poly-border-strong,#3c3c48)]">
                  <input
                    id="cloud-webdav-pass"
                    type={showWebdavPass ? 'text' : 'password'}
                    value={webdavPass}
                    onChange={(e) => setWebdavPass(e.target.value)}
                    placeholder={webdavPassSaved ? 'Saved securely — enter new to replace' : 'Enter password'}
                    className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
                  />
                  <button
                    type="button"
                    aria-label={showWebdavPass ? 'Hide password' : 'Show password'}
                    onClick={() => setShowWebdavPass((v) => !v)}
                    className="ml-1.5 cursor-pointer text-[#7c7d85] hover:text-[var(--poly-fg,#f1f1f1)]"
                  >
                    {showWebdavPass ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11.5px] text-[#83858f]">
              {cloudAccount?.connected
                ? `Connected to ${cloudAccount.displayName}`
                : 'Credentials are encrypted locally using OS keychain storage.'}
            </span>
            <div className="flex items-center gap-2">
              {cloudAccount?.connected && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisconnectOther()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#23232b)] bg-transparent px-3.5 text-xs font-medium text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  <LogOut size={13} />
                  Disconnect
                </button>
              )}
              <button
                type="button"
                disabled={busy || !webdavUrl.trim() || !webdavUser.trim() || (!webdavPass.trim() && !webdavPassSaved)}
                onClick={() => void handleSaveAndTestWebDav()}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                {busy ? 'Testing…' : 'Save & Test'}
              </button>
            </div>
          </div>
        </div>
      )}

      {provider === 'github' && (
        <div className="space-y-3 px-4 py-4">
          <div className="grid gap-2.5 sm:grid-cols-2">
            <div>
              <label htmlFor="cloud-github-repo" className="mb-1 block text-[11.5px] font-medium text-[#83858f]">
                Repository
              </label>
              <input
                id="cloud-github-repo"
                type="text"
                value={githubRepo}
                onChange={(e) => setGithubRepo(e.target.value)}
                placeholder="username/polyhedron-backup"
                className="h-9 w-full rounded-xl border border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#141418)] px-3 text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:border-[var(--poly-border-strong,#3c3c48)] focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="cloud-github-token" className="mb-1 block text-[11.5px] font-medium text-[#83858f]">
                Personal Access Token
              </label>
              <div className="provider-api-key-field flex h-9 items-center rounded-xl border border-[var(--poly-border,#24242b)] bg-[var(--poly-surface,#141418)] px-3 focus-within:border-[var(--poly-border-strong,#3c3c48)]">
                <input
                  id="cloud-github-token"
                  type={showGithubToken ? 'text' : 'password'}
                  value={githubToken}
                  onChange={(e) => setGithubToken(e.target.value)}
                  placeholder={githubTokenSaved ? 'Saved securely — enter new to replace' : 'ghp_... or github_pat_...'}
                  className="min-w-0 flex-1 bg-transparent text-[13px] text-[var(--poly-fg,#f1f1f1)] placeholder:text-[#656772] focus:outline-none"
                />
                <button
                  type="button"
                  aria-label={showGithubToken ? 'Hide token' : 'Show token'}
                  onClick={() => setShowGithubToken((v) => !v)}
                  className="ml-1.5 cursor-pointer text-[#7c7d85] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  {showGithubToken ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <span className="text-[11.5px] text-[#83858f]">
              {cloudAccount?.connected
                ? `Connected to ${cloudAccount.displayName}`
                : 'Use a private repo with at least one commit and Contents: Read & Write permission.'}
            </span>
            <div className="flex items-center gap-2">
              {cloudAccount?.connected && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleDisconnectOther()}
                  className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border,#23232b)] bg-transparent px-3.5 text-xs font-medium text-[#8b8d98] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] hover:text-[var(--poly-fg,#f1f1f1)]"
                >
                  <LogOut size={13} />
                  Disconnect
                </button>
              )}
              <button
                type="button"
                disabled={busy || !githubRepo.trim() || (!githubToken.trim() && !githubTokenSaved)}
                onClick={() => void handleSaveAndTestGitHub()}
                className="inline-flex h-8.5 cursor-pointer items-center gap-1.5 rounded-full border border-[var(--poly-border-strong,#2c2c35)] bg-[var(--poly-surface,#17171c)] px-4 text-xs font-medium text-[var(--poly-fg,#f1f1f1)] transition-colors hover:bg-[var(--poly-surface-elevated,#23232a)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {busy ? <LoaderCircle size={13} className="animate-spin" /> : <Check size={13} />}
                {busy ? 'Testing…' : 'Save & Test'}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid divide-y divide-[var(--poly-border,#15151a)] sm:grid-cols-2 sm:divide-x sm:divide-y-0">
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-[12.5px] text-[#83858f]">Last upload</span>
          <span className="font-mono text-[12px] text-[var(--poly-fg-soft,#d4d5dc)] tabular-nums">
            {formatSyncDate(lastCloudUpload)}
          </span>
        </div>
        <div className="flex items-center justify-between gap-3 px-4 py-3">
          <span className="text-[12.5px] text-[#83858f]">Last download</span>
          <span className="font-mono text-[12px] text-[var(--poly-fg-soft,#d4d5dc)] tabular-nums">
            {formatSyncDate(lastCloudDownload)}
          </span>
        </div>
      </div>
    </div>
  )
}
