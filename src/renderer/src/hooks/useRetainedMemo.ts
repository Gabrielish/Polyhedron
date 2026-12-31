import { useMemo, type DependencyList } from 'react'

// Retain only the latest inputs/result for each named index, not mounted pages.
// Object identity invalidates session-derived data immediately after an edit.
const retained = new Map<string, { dependencies: DependencyList; value: unknown }>()

function depsEqual(a: DependencyList, b: DependencyList): boolean {
  return a.length === b.length && a.every((value, index) => Object.is(value, b[index]))
}

export function hasRetainedMemo(key: string, dependencies: DependencyList): boolean {
  const cached = retained.get(key)
  return Boolean(cached && depsEqual(dependencies, cached.dependencies))
}

export function seedRetainedMemo<T>(
  key: string,
  dependencies: DependencyList,
  factory: () => T
): T {
  const cached = retained.get(key)
  if (cached && depsEqual(dependencies, cached.dependencies)) {
    return cached.value as T
  }
  const value = factory()
  retained.set(key, { dependencies: [...dependencies], value })
  return value
}

export function clearRetainedMemo(): void {
  retained.clear()
}

export function useRetainedMemo<T>(key: string, factory: () => T, dependencies: DependencyList): T {
  return useMemo(() => seedRetainedMemo(key, dependencies, factory), dependencies)
}
