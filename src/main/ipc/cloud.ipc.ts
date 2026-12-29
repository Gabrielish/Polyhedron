import { ipcMain } from 'electron'
import type { CloudTermGlossaryEntry, CloudUserNote } from '../services/cloud-drive.service'
import {
  connectActiveCloudAccount,
  disconnectActiveCloudAccount,
  downloadWorkspaceFromCloud,
  getActiveCloudAccount,
  getActiveCloudSyncStamp,
  getActiveCloudWorkspaceStatus,
  uploadWorkspaceToCloud
} from '../services/cloud-providers.service'

export function registerCloudHandlers(): void {
  ipcMain.handle(
    'cloud:upload',
    (
      _event,
      params: {
        sessionKey?: string
        termGlossary?: { key: string; entries: CloudTermGlossaryEntry[] }
        gameDataOverrides?: Record<string, unknown>
        notes?: Record<string, CloudUserNote[]>
      } = {}
    ) => uploadWorkspaceToCloud(params.sessionKey, params.termGlossary, params.gameDataOverrides, params.notes)
  )
  ipcMain.handle(
    'cloud:download',
    (_event, params: { sessionKey?: string; termGlossaryKey?: string } = {}) =>
      downloadWorkspaceFromCloud(params.sessionKey, params.termGlossaryKey)
  )
  ipcMain.handle('cloud:syncStamp', () => getActiveCloudSyncStamp())
  ipcMain.handle('cloud:status', () => getActiveCloudWorkspaceStatus())
  ipcMain.handle('cloud:account', () => getActiveCloudAccount())
  ipcMain.handle('cloud:connect', () => connectActiveCloudAccount())
  ipcMain.handle('cloud:disconnect', () => disconnectActiveCloudAccount())
}
