import { Alert, AlertDescription } from '@/components/ui/alert'
import { useDocsData } from '@/hooks/useDocsData'
import { useDocsVersion } from '@/hooks/useDocsVersion'
import { TriangleAlert } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { docsVersionLabel } from './docs-version-labels'

// Inline notice when the requested version, or the record that names its commit,
// could not be loaded. The baked article stays on screen underneath.
export function DocsVersionNotice() {
  const { t } = useTranslation()
  const { error, version } = useDocsData()
  const { unavailable } = useDocsVersion()
  const failed = error ? version : unavailable

  if (!failed) return null

  const label = docsVersionLabel(t, failed)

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
