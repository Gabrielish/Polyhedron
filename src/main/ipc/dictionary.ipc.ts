import fs from 'node:fs'
import path from 'node:path'
import { ipcMain } from 'electron'
import type { RepositoryRegistry } from '../database/repositories/registry'
import { runImport } from '../services/import.service'
import { SimilarityIndex } from '../services/similarity.service'
import { getDatabaseRevision } from '../database/connection'
import { bumpExternalDictionaryStamp } from './session.ipc'
import { flushDictionarySaves, saveDictionaryEntries } from '../services/dictionary-save.service'
import { csvCell } from '../utils/csv'
import { readImportCsv } from '../utils/dictionaryCsv'

interface DictionaryFilters {
  text?: string
  exactMatch?: boolean
  modName?: string
  sourceLang?: string
  targetLang?: string
}

interface DictionaryListPayload {
  filters: DictionaryFilters
  page: number
  pageSize: number
}

interface DictionaryMutationPayload {
  language1: string
  language2: string
  textLanguage1: string
  textLanguage2: string
  modName?: string | null
  uid?: string | null
}


export function registerDictionaryHandlers(repos: RepositoryRegistry): void {
  ipcMain.handle('dictionary:revision', () => getDatabaseRevision().revision)
  const similarityCache = new Map<string, SimilarityIndex>()
  let cachedDatabase: unknown
  let cachedRevision = ''
  ipcMain.handle('dictionary:list', (_event, payload: DictionaryListPayload) => {
    const requestedPage = Math.max(1, payload.page || 1)
    const pageSize = Math.max(1, payload.pageSize || 1)
    const firstPass = repos.dictionary.listPaginated(payload.filters ?? {}, requestedPage, pageSize)
    const totalPages = Math.max(1, Math.ceil(firstPass.total / pageSize))
    const page = Math.min(requestedPage, totalPages)
    const result =
      page === requestedPage
        ? firstPass
        : repos.dictionary.listPaginated(payload.filters ?? {}, page, pageSize)

    return {
      items: result.items,
      total: result.total,
      page,
      pageSize,
      totalPages
    }
  })

  ipcMain.handle(
    'dictionary:getAll',
    (_event, { lang1, lang2 }: { lang1: string; lang2: string }) =>
      repos.dictionary.list({ sourceLang: lang1, targetLang: lang2 })
  )

  ipcMain.handle(
    'dictionary:search',
    (_event, { text, lang1, lang2 }: { text: string; lang1: string; lang2: string }) =>
      repos.dictionary.list({ text, sourceLang: lang1, targetLang: lang2 })
  )

  ipcMain.handle('dictionary:create', (_event, entry: DictionaryMutationPayload) => {
    persistMod(repos, entry.modName)
    repos.dictionary.create(toRepoPayload(entry))
    return { success: true }
  })

  ipcMain.handle(
    'dictionary:update',
    (_event, { id, entry }: { id: number; entry: DictionaryMutationPayload }) => {
      persistMod(repos, entry.modName)
      repos.dictionary.update(id, toRepoPayload(entry))
      return { success: true }
    }
  )

  ipcMain.handle('dictionary:upsert', (_event, entry: DictionaryMutationPayload) => {
    persistMod(repos, entry.modName)
    repos.dictionary.upsert(toRepoPayload(entry))
    return { success: true }
  })

  ipcMain.handle('dictionary:bulkUpsert', async (_event, entries: DictionaryMutationPayload[]) => {
    if (entries.length === 0) return { count: 0 }
    persistMod(repos, entries[0].modName)
    const payload = entries.map(toRepoPayload)
    if (payload.length <= 200) {
      await flushDictionarySaves()
      repos.dictionary.bulkUpsert(payload)
    } else {
      await saveDictionaryEntries(payload)
    }
    return { count: entries.length }
  })

  ipcMain.handle('dictionary:delete', (_event, { id }: { id: number }) => {
    repos.dictionary.delete(id)
    return { success: true }
  })

  ipcMain.handle('dictionary:deleteByFilter', (_event, filters: DictionaryFilters) =>
    repos.dictionary.deleteByFilter(filters)
  )

  ipcMain.handle(
    'dictionary:replaceByFilter',
    (
      _event,
      {
        filters,
        patch
      }: {
        filters: DictionaryFilters
        patch: { findText: string; replaceText: string; column: 'language1' | 'language2' }
      }
    ) => repos.dictionary.updateTextByFilter(filters, patch)
  )

  ipcMain.handle(
    'dictionary:similar',
    (
      _event,
      { text, lang1, lang2, limit }: { text: string; lang1: string; lang2: string; limit?: number }
    ) => {
      const { database, revision } = getDatabaseRevision()
      if (database !== cachedDatabase || revision !== cachedRevision) {
        similarityCache.clear()
        cachedDatabase = database
        cachedRevision = revision
      }
      const key = JSON.stringify([lang1, lang2])
      let index = similarityCache.get(key)
      if (!index) {
        index = new SimilarityIndex(repos.dictionary.getAllForSimilarity(lang1, lang2))
        if (similarityCache.size >= 4) similarityCache.delete(similarityCache.keys().next().value!)
        similarityCache.set(key, index)
      }
      return index.search(text, limit ?? 5)
    }
  )

  ipcMain.handle(
    'dictionary:previewImport',
    (_event, { filePath, format }: { filePath: string; format: 'csv' | 'xlsx' }) => {
      if (format === 'xlsx') throw new Error('XLSX import not yet supported')
      const preview = readImportCsv(filePath)
      return {
        headers: preview.headers,
        totalRows: preview.rows.length,
        rows: preview.rows.slice(0, 5)
      }
    }
  )

  ipcMain.handle(
    'dictionary:import',
    async (event, { filePath, format }: { filePath: string; format: 'csv' | 'xlsx' }) => {
      if (format === 'xlsx') throw new Error('XLSX import not yet supported')
      const count = await runImport({
        filePath,
        onProgress: (p) => event.sender.send('dictionary:import:progress', p)
      })
      if (count > 0) bumpExternalDictionaryStamp()
      return { count }
    }
  )

  ipcMain.handle(
    'dictionary:export',
    (
      _event,
      {
        filters,
        format,
        outputPath
      }: {
        filters: DictionaryFilters
        format: 'csv' | 'xlsx'
        outputPath: string
      }
    ) => {
      if (format === 'xlsx') throw new Error('XLSX export not yet supported')
      const entries = repos.dictionary.list(filters)
      const header = 'id,language1,language2,text_language1,text_language2,mod_name,uid'
      const lines = entries.map((entry) =>
        [
          entry.id,
          entry.language1,
          entry.language2,
          csvCell(entry.textLanguage1),
          csvCell(entry.textLanguage2),
          csvCell(entry.modName ?? ''),
          csvCell(entry.uid ?? '')
        ].join(',')
      )

      fs.mkdirSync(path.dirname(outputPath), { recursive: true })
      fs.writeFileSync(outputPath, [header, ...lines].join('\n'), 'utf-8')
      return { success: true }
    }
  )
}

function toRepoPayload(entry: DictionaryMutationPayload) {
  return {
    sourceLang: entry.language1,
    targetLang: entry.language2,
    sourceText: entry.textLanguage1,
    targetText: entry.textLanguage2,
    modName: entry.modName ?? null,
    uid: entry.uid ?? null
  }
}

function persistMod(repos: RepositoryRegistry, modName?: string | null): void {
  if (modName?.trim()) repos.mod.upsert(modName.trim())
}
