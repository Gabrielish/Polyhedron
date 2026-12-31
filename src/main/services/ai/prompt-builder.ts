import type { AiGlossaryTerm, AiSimilarityExample } from '../../../preload/api-types'
import { OPTIONAL_PROMPT_VARS, REQUIRED_PROMPT_VARS } from '../../../preload/api-types'
import type { SimilarEntry } from '../similarity.service'
import { buildLinesBlock, buildSingleResponseFormat, GROUP_RESPONSE_FORMAT } from './group-format'

// Markdown-optimised default prompt. Seeded into the prompt_slot table as the locked
// default; editing it in the UI forks a new slot instead of overwriting it.
// The reply-format instruction intentionally lives OUTSIDE the template: renderPrompt /
// renderGroupPrompt append a fixed "## Response format" section last, so batch grouping
// can swap it for the marker format without depending on user-editable text.
export const DEFAULT_PROMPT = `You are an expert literary and game localization translator for **Baldur's Gate 3** (Dungeons & Dragons 5e).

## Goal
Translate from {SOURCE_LANGUAGE} to {TARGET_LANGUAGE}, preserving meaning, character voice, dark fantasy tone, and lore consistency.

## Instructions
- Write fluent, natural, immersive {TARGET_LANGUAGE} faithful to the {SOURCE_LANGUAGE} source — do not add, omit, or invent details.
- If **Glossary terms** are provided below, use those exact established translations (inflecting naturally for grammar and case in {TARGET_LANGUAGE}).
- Preserve all formatting, asterisks (\`*...*\`), markdown, line breaks, placeholders (\`{0}\`, \`[1]\`), and HTML/XML tags (\`<i>...</i>\`, \`<LSTag ...>\`, \`<br>\`) exactly as they appear.
- Output ONLY the translated text — no explanations, quotes, or commentary.

## Input
- Source language: {SOURCE_LANGUAGE}
- Target language: {TARGET_LANGUAGE}
- Current translation (if any): {TARGET_TEXT}
- Glossary terms:
{GLOSSARY}
- Source text:
{SOURCE_TEXT}`

// Fixed, non-customisable blocks appended when matching glossary terms or similarity
// examples are included.
const GLOSSARY_HEADING = '## Glossary'
const SIMILARITY_HEADING = '## Reference examples'

export interface RenderPromptParams {
  template: string
  sourceText: string
  targetText: string
  sourceLangName: string
  targetLangName: string
  examples?: AiSimilarityExample[]
  glossaryTerms?: AiGlossaryTerm[]
}

function applyTemplateVariables(
  template: string,
  values: {
    sourceText: string
    targetText: string
    sourceLangName: string
    targetLangName: string
    glossaryTerms: AiGlossaryTerm[]
  }
): { rendered: string; glossaryInlined: boolean } {
  const glossaryInlined = template.includes('{GLOSSARY}')
  let rendered = template
    .replaceAll('{SOURCE_TEXT}', values.sourceText)
    .replaceAll('{TARGET_TEXT}', values.targetText)
    .replaceAll('{SOURCE_LANGUAGE}', values.sourceLangName)
    .replaceAll('{TARGET_LANGUAGE}', values.targetLangName)

  if (glossaryInlined) {
    if (values.glossaryTerms.length > 0) {
      rendered = rendered.replaceAll('{GLOSSARY}', buildGlossaryBullets(values.glossaryTerms))
    } else {
      // Drop the empty glossary placeholder (and its preceding label line, if any)
      // so strings without matching glossary terms spend zero extra tokens.
      rendered = rendered
        .replace(/^[ \t]*(?:[-*][ \t]*)?[^\n]*glossary[^\n]*:[ \t]*\n[ \t]*\{GLOSSARY\}[ \t]*\n?/gim, '')
        .replace(/^[ \t]*(?:[-*][ \t]*)?[^\n]*\{GLOSSARY\}[ \t]*\n?/gim, '')
        .replaceAll('{GLOSSARY}', '')
        .replace(/\n{3,}/g, '\n\n')
        .trimEnd()
    }
  }

  return { rendered, glossaryInlined }
}

// Substitutes the four required variables (plus optional {GLOSSARY}), appends any
// matched glossary terms + reference examples and the fixed single-line response-format
// section (always last, so it wins over template text).
export function renderPrompt(params: RenderPromptParams): string {
  const {
    template,
    sourceText,
    targetText,
    sourceLangName,
    targetLangName,
    examples,
    glossaryTerms = []
  } = params

  const { rendered, glossaryInlined } = applyTemplateVariables(template, {
    sourceText,
    targetText,
    sourceLangName,
    targetLangName,
    glossaryTerms
  })

  return joinSections(
    rendered,
    glossaryInlined ? '' : buildGlossaryBlock(glossaryTerms, targetLangName),
    buildSimilarityBlock(examples ?? []),
    [buildSingleResponseFormat(targetLangName)]
  )
}

/**
 * Renders the interactive "Ask Gemini" request. Unlike a normal translation request,
 * this deliberately asks for three alternatives and keeps the response machine-readable.
 */
export function renderVariantsPrompt(
  params: RenderPromptParams,
  variantCount: 1 | 2 | 3 = 3
): string {
  const {
    template,
    sourceText,
    targetText,
    sourceLangName,
    targetLangName,
    examples,
    glossaryTerms = []
  } = params

  const { rendered, glossaryInlined } = applyTemplateVariables(template, {
    sourceText,
    targetText,
    sourceLangName,
    targetLangName,
    glossaryTerms
  })

  const variantDescriptions = [
    'The first variant must be the closest, strictest translation of the source.',
    `The second variant must be natural ${targetLangName} without adding any information.`,
    'The third variant must be an equally faithful alternative phrasing.'
  ].slice(0, variantCount)

  return joinSections(
    rendered,
    glossaryInlined ? '' : buildGlossaryBlock(glossaryTerms, targetLangName),
    buildSimilarityBlock(examples ?? []),
    [
      `## Ask Gemini response format
Return exactly ${variantCount} faithful ${targetLangName} translation ${variantCount === 1 ? 'variant' : 'variants'} as valid JSON and nothing else.
Use this exact shape:
{"variants":["translation${variantCount > 1 ? ' 1' : ''}"${variantCount > 1 ? ',"translation 2"' : ''}${variantCount > 2 ? ',"translation 3"' : ''}]}

All variants must preserve the source meaning and follow any provided glossary terms faithfully (inflecting naturally for grammar and case in ${targetLangName}). Do not add details, omit information, or invent context.
${variantDescriptions.join(' ')} Preserve all tags, placeholders,
asterisks, names, numbers, and formatting exactly.`
    ]
  )
}

export interface RenderGroupPromptParams {
  template: string
  sources: string[]
  sourceLangName: string
  targetLangName: string
  examples?: AiSimilarityExample[]
  glossaryTerms?: AiGlossaryTerm[]
}

// Grouped variant: {SOURCE_TEXT} receives the numbered lines block and the appended
// response-format section switches to the sentinel-marker format the parser expects.
export function renderGroupPrompt(params: RenderGroupPromptParams): string {
  const {
    template,
    sources,
    sourceLangName,
    targetLangName,
    examples,
    glossaryTerms = []
  } = params

  const { rendered, glossaryInlined } = applyTemplateVariables(template, {
    sourceText: buildLinesBlock(sources),
    targetText: '',
    sourceLangName,
    targetLangName,
    glossaryTerms
  })

  return joinSections(
    rendered,
    glossaryInlined ? '' : buildGlossaryBlock(glossaryTerms, targetLangName),
    buildSimilarityBlock(examples ?? []),
    [GROUP_RESPONSE_FORMAT]
  )
}

function joinSections(
  rendered: string,
  glossaryBlock: string,
  similarityBlock: string,
  tail: string[]
): string {
  const sections = [rendered]
  if (glossaryBlock) sections.push(glossaryBlock)
  if (similarityBlock) sections.push(similarityBlock)
  sections.push(...tail)
  return sections.join('\n\n')
}

export function buildGlossaryBullets(terms: AiGlossaryTerm[]): string {
  if (terms.length === 0) return ''
  return terms.map((t) => `- "${t.src}" → "${t.tgt}"`).join('\n')
}

export function buildGlossaryBlock(terms: AiGlossaryTerm[], targetLangName: string): string {
  if (terms.length === 0) return ''
  const bullets = buildGlossaryBullets(terms)
  return `${GLOSSARY_HEADING}\nUse these established glossary translations for the matching terms in the source text (inflect naturally for grammar and case in ${targetLangName} while keeping the chosen term):\n${bullets}`
}

export function buildSimilarityBlock(examples: AiSimilarityExample[]): string {
  if (examples.length === 0) return ''
  const bullets = examples.map((e) => `- "${e.src}" → "${e.tgt}"`).join('\n')
  return `${SIMILARITY_HEADING}\n${bullets}`
}

export interface SimilarityFilterOptions {
  count: number
  minScore: number
}

// Fuse returns a *distance* (0 = best). The UI works in *similarity* (higher = best) with a
// "ignore below X" threshold, so convert here (similarity = 1 - distance), drop low hits and
// keep the top `count`. Input is already ordered best-first by Fuse.
export function filterExamples(
  context: SimilarEntry[],
  { count, minScore }: SimilarityFilterOptions
): AiSimilarityExample[] {
  return context
    .filter((entry) => 1 - entry.score >= minScore)
    .slice(0, Math.max(0, count))
    .map((entry) => ({ src: entry.original, tgt: entry.translated }))
}

export { OPTIONAL_PROMPT_VARS, REQUIRED_PROMPT_VARS }
