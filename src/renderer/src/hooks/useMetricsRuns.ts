import { useCallback, useEffect, useState } from 'react'
import { toast } from 'sonner'
import { useAppTranslation } from '@/i18n/useAppTranslation'
import type {
  MetricsDailyBucket,
  MetricsModBucket,
  MetricsRun,
  MetricsServiceFilter
} from '@/types'

interface MetricsRunsInputs {
  from: string
  to: string
  service?: MetricsServiceFilter
}

interface MetricsRunsState {
  runs: MetricsRun[]
  daily: MetricsDailyBucket[]
  byMod: MetricsModBucket[]
  loading: boolean
  initialLoading: boolean
  error: string | null
}

export function useMetricsRuns({ from, to, service }: MetricsRunsInputs) {
  const { t } = useAppTranslation('metrics')
  const [state, setState] = useState<MetricsRunsState>({
    runs: [],
    daily: [],
    byMod: [],
    loading: true,
    initialLoading: true,
    error: null
  })

  const refresh = useCallback(async () => {
    setState((prev) => ({ ...prev, loading: true, error: null }))
    try {
      const [runs, daily, byMod] = await Promise.all([
        window.api.metrics.listRuns({ from, to, service }),
        window.api.metrics.aggregateByDay({ from, to, service }),
        window.api.metrics.aggregateByMod({ from, to, service })
      ])
      setState({ runs, daily, byMod, loading: false, initialLoading: false, error: null })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      if (service === 'ai' && /invalid service/i.test(message)) {
        setState({ runs: [], daily: [], byMod: [], loading: false, initialLoading: false, error: null })
        toast.info('Restart the app to enable AI metrics filtering.')
        return
      }
      setState((prev) => ({ ...prev, loading: false, initialLoading: false, error: message }))
      toast.error(t('errors.loadFailed'))
    }
  }, [from, to, service, t])

  useEffect(() => {
    refresh()
  }, [refresh])

  const clearRuns = useCallback(async () => {
    if (typeof window.api?.metrics?.clearRuns !== 'function') {
      toast.error('Restart the app to clear translation history.')
      return 0
    }
    const { deleted } = await window.api.metrics.clearRuns()
    await refresh()
    return deleted
  }, [refresh])

  return {
    runs: state.runs,
    daily: state.daily,
    byMod: state.byMod,
    loading: state.loading,
    initialLoading: state.initialLoading,
    error: state.error,
    refresh,
    clearRuns
  }
}
