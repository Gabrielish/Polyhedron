import { BookOpen } from 'lucide-react'
import { ThemedSelect } from '@/components/shared/ThemedSelect'
import { useAISettings } from '@/hooks/useAISettings'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import { SettingsSectionCard } from './SettingsSectionCard'

function FieldRow({
  title,
  description,
  disabled,
  children
}: {
  title: string
  description: string
  disabled?: boolean
  children: React.ReactNode
}): React.JSX.Element {
  return (
    <div
      className={`flex items-center justify-between gap-5 py-3 first:pt-0 last:pb-0 ${
        disabled ? 'pointer-events-none opacity-45' : ''
      }`}
    >
      <div className="min-w-0">
        <div className="text-sm font-medium text-neutral-200">{title}</div>
        <div className="mt-0.5 text-xs text-neutral-500">{description}</div>
      </div>
      <div className="flex shrink-0 items-center gap-3">{children}</div>
    </div>
  )
}

export function SimilaritySettingsCard({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  const { t } = useAppTranslation(['ai'])
  const { similarity, set } = useAISettings()

  const setCount = (value: number): void => {
    void set('ai_similarity_count', String(Math.min(10, Math.max(1, value))))
  }

  const similarityPercent = Math.round(similarity.minScore * 100)
  const similarityLabel =
    similarityPercent <= 25
      ? 'Broad'
      : similarityPercent <= 50
        ? 'Balanced'
        : similarityPercent <= 75
          ? 'Strict'
          : 'Very strict'
  const sliderFillPct = Math.min(100, Math.max(0, (similarityPercent / 90) * 100))

  if (embedded) {
    return (
      <div>
        <div className="mb-3">
          <h3 className="text-[13.5px] font-semibold text-[var(--poly-fg,#f1f1f1)]">
            Similar Translations
          </h3>
          <p className="mt-0.5 text-[12px] text-[#83858f]">{t('similarity.subtitle')}</p>
        </div>

        <div className="divide-y divide-[var(--poly-border,#15151a)] rounded-2xl border border-[var(--poly-border,#19191f)] bg-[var(--poly-surface-deep,#09090b)]">
          <div className="flex flex-wrap items-center justify-between gap-4 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                {t('similarity.enable')}
              </div>
              <p className="mt-0.5 text-[12px] text-[#83858f]">{t('similarity.enableDesc')}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={similarity.enabled}
              aria-label={t('similarity.enable')}
              onClick={() => void set('ai_similarity_enabled', String(!similarity.enabled))}
              className="relative inline-flex h-[24px] w-[42px] shrink-0 cursor-pointer items-center rounded-full transition-colors"
              style={{
                backgroundColor: similarity.enabled
                  ? 'var(--poly-accent, #2F71E3)'
                  : 'var(--poly-surface-elevated, #25262d)'
              }}
            >
              <span
                className={`inline-block h-[18px] w-[18px] rounded-full bg-white shadow-sm transition-transform ${
                  similarity.enabled ? 'translate-x-[21px]' : 'translate-x-[3px]'
                }`}
              />
            </button>
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-opacity ${
              !similarity.enabled ? 'pointer-events-none opacity-45' : ''
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                {t('similarity.count')}
              </div>
              <p className="mt-0.5 text-[12px] text-[#83858f]">{t('similarity.countDesc')}</p>
            </div>
            <ThemedSelect
              value={String(similarity.count)}
              onChange={(val) => setCount(Number(val))}
              options={[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => ({
                value: String(n),
                label: n === 1 ? '1 example' : `${n} examples`
              }))}
              className="w-36 shrink-0"
              triggerClassName="!h-8.5 !rounded-full border-[var(--poly-border-strong,#26262e)] bg-[var(--poly-surface,#17171c)] px-3.5 text-[13px] text-[var(--poly-fg,#d8d9e0)] hover:bg-[var(--poly-surface-elevated,#1e1e24)]"
              menuClassName="rounded-[14px] border-[var(--poly-border-strong,#27272e)]"
            />
          </div>

          <div
            className={`flex flex-wrap items-center justify-between gap-4 px-4 py-3.5 transition-opacity ${
              !similarity.enabled ? 'pointer-events-none opacity-45' : ''
            }`}
          >
            <div className="min-w-0 flex-1">
              <div className="text-[14px] font-medium text-[var(--poly-fg,#f1f1f1)]">
                {t('similarity.minScore')}
              </div>
              <p className="mt-0.5 text-[12px] text-[#83858f]">{t('similarity.minScoreDesc')}</p>
            </div>
            <div className="flex shrink-0 items-center gap-3">
              <div className="relative flex w-40 items-center">
                <input
                  type="range"
                  min={0}
                  max={90}
                  step={5}
                  value={similarityPercent}
                  aria-label={t('similarity.minScore')}
                  onChange={(e) =>
                    void set('ai_similarity_min_score', String(Number(e.target.value) / 100))
                  }
                  style={{
                    background: `linear-gradient(to right, var(--poly-accent, #2F71E3) 0%, var(--poly-accent, #2F71E3) ${sliderFillPct}%, var(--poly-surface-elevated, #25262d) ${sliderFillPct}%, var(--poly-surface-elevated, #25262d) 100%)`
                  }}
                  className="h-1.5 w-full cursor-pointer appearance-none rounded-full [&::-webkit-slider-thumb]:h-3.5 [&::-webkit-slider-thumb]:w-3.5 [&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:border [&::-webkit-slider-thumb]:border-black/20 [&::-webkit-slider-thumb]:bg-white [&::-webkit-slider-thumb]:shadow-sm"
                />
              </div>
              <span className="inline-flex h-7 min-w-[104px] items-center justify-center gap-1 rounded-full border border-[var(--poly-border,#23232a)] bg-[var(--poly-surface,#121216)] px-2.5 text-[11.5px] font-medium text-[var(--poly-fg,#f1f1f1)] tabular-nums">
                <span className="font-mono">{similarityPercent}%</span>
                <span className="text-[#7c7d85]">·</span>
                <span className="text-[#9b9da7]">{similarityLabel}</span>
              </span>
            </div>
          </div>
        </div>
      </div>
    )
  }

  return (
    <SettingsSectionCard
      title={t('similarity.title')}
      contentTitle="Similar translations"
      subtitle={t('similarity.subtitle')}
      icon={<BookOpen size={18} />}
    >
      <FieldRow title={t('similarity.enable')} description={t('similarity.enableDesc')}>
        <button
          type="button"
          onClick={() => void set('ai_similarity_enabled', String(!similarity.enabled))}
          className={`relative h-5.5 w-9.5 cursor-pointer rounded-full border transition-colors ${
            similarity.enabled
              ? 'border-amber-500 bg-amber-500'
              : 'border-neutral-600 bg-neutral-800'
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
              similarity.enabled ? 'translate-x-4' : ''
            }`}
          />
        </button>
      </FieldRow>

      <FieldRow
        title={t('similarity.count')}
        description={t('similarity.countDesc')}
        disabled={!similarity.enabled}
      >
        <div className="inline-flex items-center overflow-hidden rounded-md border border-neutral-800 bg-[#0a0a0c]">
          <button
            type="button"
            onClick={() => setCount(similarity.count - 1)}
            disabled={similarity.count <= 1}
            className="flex h-8 w-7 cursor-pointer items-center justify-center text-neutral-300 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:text-neutral-600"
          >
            −
          </button>
          <span className="min-w-8 border-x border-neutral-800 text-center font-mono text-sm text-neutral-200 tabular-nums">
            {similarity.count}
          </span>
          <button
            type="button"
            onClick={() => setCount(similarity.count + 1)}
            disabled={similarity.count >= 10}
            className="flex h-8 w-7 cursor-pointer items-center justify-center text-neutral-300 hover:bg-neutral-800 disabled:cursor-not-allowed disabled:text-neutral-600"
          >
            +
          </button>
        </div>
      </FieldRow>

      <FieldRow
        title={t('similarity.minScore')}
        description={t('similarity.minScoreDesc')}
        disabled={!similarity.enabled}
      >
        <input
          type="range"
          min={0}
          max={90}
          step={5}
          value={Math.round(similarity.minScore * 100)}
          onChange={(e) =>
            void set('ai_similarity_min_score', String(Number(e.target.value) / 100))
          }
          className="w-52 cursor-pointer accent-amber-500"
        />
        <span className="w-12 text-right font-mono text-sm font-semibold text-amber-400 tabular-nums">
          {similarity.minScore.toFixed(2)}
        </span>
      </FieldRow>
    </SettingsSectionCard>
  )
}
