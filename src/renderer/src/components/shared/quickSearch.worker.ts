export {}

interface IndexedRow {
  rowId: string
  uid: string
  source: string
  target: string
  folded: string
}

type WorkerMessage =
  | { type: 'index'; rows: Array<{ rowId: string; uid: string; source: string; target: string }> }
  | {
      type: 'search'
      requestId: number
      query: string
      matchCase: boolean
      wholeWord: boolean
      exactMatch: boolean
      startsWith: boolean
      endsWith: boolean
    }

let rows: IndexedRow[] = []
let ready = false
let pendingSearch: Extract<WorkerMessage, { type: 'search' }> | null = null

const ASCII_ONLY = /^[\x00-\x7F]*$/
const fold = (value: string): string =>
  ASCII_ONLY.test(value) ? value : value.normalize('NFD').replace(/[\u0300-\u036f]/g, '')
const foldLower = (value: string): string =>
  ASCII_ONLY.test(value) ? value.toLowerCase() : fold(value).toLowerCase()

function search(request: Extract<WorkerMessage, { type: 'search' }>): void {
  const rawQuery = request.query.trim()
  const query = request.matchCase ? fold(rawQuery) : foldLower(rawQuery)
  const escaped = request.wholeWord ? query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : ''
  const wholeWordPattern = request.wholeWord
    ? new RegExp(`(^|[^\\p{L}\\p{N}_])${escaped}($|[^\\p{L}\\p{N}_])`, 'u')
    : null
  const hits: string[] = []
  if (query) {
    for (const row of rows) {
      const candidate = request.matchCase
        ? fold(`${row.source}\n${row.target}\n${row.uid}`)
        : row.folded
      const matches = request.exactMatch
        ? candidate.split('\n').some((part) => part === query)
        : request.startsWith
          ? candidate.split('\n').some((part) => part.startsWith(query))
          : request.endsWith
            ? candidate.split('\n').some((part) => part.endsWith(query))
            : wholeWordPattern
              ? wholeWordPattern.test(candidate)
              : candidate.includes(query)
      if (matches) hits.push(row.rowId)
    }
  }
  postMessage({ type: 'results', requestId: request.requestId, rowIds: hits })
}

onmessage = (event: MessageEvent<WorkerMessage>) => {
  const message = event.data
  if (message.type === 'index') {
    ready = false
    rows = message.rows.map((row) => ({
      ...row,
      folded: foldLower(`${row.source}\n${row.target}\n${row.uid}`)
    }))
    ready = true
    postMessage({ type: 'ready' })
    if (pendingSearch) {
      const next = pendingSearch
      pendingSearch = null
      search(next)
    }
  } else if (ready) {
    search(message)
  } else {
    pendingSearch = message
  }
}
