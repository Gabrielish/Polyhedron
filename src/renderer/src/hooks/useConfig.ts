import { useState, useEffect, useCallback } from 'react'
import type { ConfigKey } from '@/types'
import { isSecretConfigKey, STORED_SECRET_MARKER } from '../../../shared/secret-config'

const CONFIG_CHANGED_EVENT = 'polyhedron:config-changed'

let cachedConfig: Record<string, string> | null = null
let inflightConfigPromise: Promise<Record<string, string>> | null = null

function loadSharedConfig(): Promise<Record<string, string>> {
  if (!inflightConfigPromise) {
    inflightConfigPromise = window.api.config
      .getAll()
      .then((all) => {
        cachedConfig = all
        return all
      })
      .finally(() => {
        inflightConfigPromise = null
      })
  }
  return inflightConfigPromise
}

// Kick off config preload immediately on bundle evaluation so mounted screens
// (Translate, Settings, etc.) receive the real config synchronously without a first-frame flip.
if (typeof window !== 'undefined' && typeof window.api?.config?.getAll === 'function') {
  void loadSharedConfig().catch(() => undefined)
}

export function useConfig() {
  const [config, setConfig] = useState<Record<string, string>>(() => cachedConfig ?? {})
  const [loading, setLoading] = useState(() => cachedConfig === null)

  useEffect(() => {
    let active = true
    void loadSharedConfig()
      .then((all) => {
        if (!active) return
        setConfig(all)
        setLoading(false)
      })
      .catch(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    const handleConfigChanged = (event: Event) => {
      const detail = (event as CustomEvent<{ key?: string; value?: string }>).detail
      if (!detail.key || detail.value === undefined) return
      if (cachedConfig) {
        cachedConfig = { ...cachedConfig, [detail.key]: detail.value }
      }
      setConfig((prev) => ({ ...prev, [detail.key!]: detail.value! }))
    }
    window.addEventListener(CONFIG_CHANGED_EVENT, handleConfigChanged)
    return () => window.removeEventListener(CONFIG_CHANGED_EVENT, handleConfigChanged)
  }, [])

  const set = useCallback(async (key: ConfigKey, value: string) => {
    await window.api.config.set({ key, value })
    const publicValue = isSecretConfigKey(key) && value ? STORED_SECRET_MARKER : value
    if (cachedConfig) {
      cachedConfig = { ...cachedConfig, [key]: publicValue }
    }
    setConfig((prev) => ({ ...prev, [key]: publicValue }))
    window.dispatchEvent(new CustomEvent(CONFIG_CHANGED_EVENT, { detail: { key, value: publicValue } }))
  }, [])

  return { config, loading, set }
}
