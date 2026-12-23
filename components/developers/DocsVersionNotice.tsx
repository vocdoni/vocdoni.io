import { Alert, AlertDescription } from '@/components/ui/alert'
import { useDocsData } from '@/hooks/useDocsData'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { docsVersionLabel } from './docs-version-labels'

// Inline notice for a failed remote version load. The baked article stays on
// screen underneath, so this only has to explain why it is not the requested
// version.
export function DocsVersionNotice() {
  const { t } = useTranslation()
  const { error, version } = useDocsData()

  if (!error) return null

  const label = docsVersionLabel(t, version)

  return (
    <Alert className='mb-6 border-warning/30 bg-warning/10'>
      <TriangleAlert className='size-4 text-warning' />
      <AlertDescription>
        {t(
          'developers.docs.version.error',
          'Could not load the {{version}} content. Showing the published version instead.',
          { version: label }
        )}
      </AlertDescription>
    </Alert>
  )
}
