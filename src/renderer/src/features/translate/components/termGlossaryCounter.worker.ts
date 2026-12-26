import { countTermOccurrencesInCorpus } from '@/utils/termGlossary'

type GlossaryCounterMessage =
  | { type: 'init'; corpusKey: string; corpus: string }
  | { type: 'count'; requestId: number; corpusKey: string; terms: Array<{ id: string; source: string }> }

let currentCorpusKey = ''
let currentCorpus = ''

self.addEventListener('message', (event: MessageEvent<GlossaryCounterMessage>) => {
  const msg = event.data
  if (msg.type === 'init') {
    currentCorpusKey = msg.corpusKey
    currentCorpus = msg.corpus.toLocaleLowerCase()
    return
  }

  if (msg.corpusKey !== currentCorpusKey || !currentCorpus) {
    self.postMessage({ requestId: msg.requestId, counts: {}, done: true })
    return
  }

  if (msg.terms.length === 0) {
    self.postMessage({ requestId: msg.requestId, counts: {}, done: true })
    return
  }

  // Send the first 40 prioritized (visible/filtered) terms immediately so the
  // screen populates in <20ms, then stream the remaining terms in larger chunks.
  let offset = 0
  let batchSize = 40
  while (offset < msg.terms.length) {
    const slice = msg.terms.slice(offset, offset + batchSize)
    const batchCounts: Record<string, number> = {}
    for (const { id, source } of slice) {
      batchCounts[id] = countTermOccurrencesInCorpus(source, currentCorpus)
    }
    offset += batchSize
    batchSize = 350
    const done = offset >= msg.terms.length
    self.postMessage({ requestId: msg.requestId, counts: batchCounts, done })
  }
})
