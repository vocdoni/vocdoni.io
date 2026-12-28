import type { DocsVersion } from '@/lib/docs/versions'
import type { TFunction } from 'i18next'

// Static t() calls, so the i18next extractor sees every label.
function docsVersionLabels(t: TFunction): Record<string, string> {
  return {
    production: t('developers.docs.version.production', 'Production'),
    try: t('developers.docs.version.try', 'TRY'),
  }
}

const SEMVER_TAG = /^v?\d+\.\d+\.\d+/

/** "v4.1.0 · TRY", or the label alone while saas-backend has no version tag. */
export function docsVersionLabel(t: TFunction, version: DocsVersion): string {
  const label = docsVersionLabels(t)[version.id] ?? version.labelDefault
  return SEMVER_TAG.test(version.apiVersion ?? '') ? `${version.apiVersion} · ${label}` : label
}
