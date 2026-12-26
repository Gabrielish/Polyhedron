import { MergeToolScreen } from '@/features/merge/components/MergeToolScreen'

export function MergeToolPage({ embedded = false }: { embedded?: boolean } = {}): React.JSX.Element {
  return <MergeToolScreen embedded={embedded} />
}
