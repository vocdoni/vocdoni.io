import { getLearnGuideValues, interpolate } from '@/lib/learn-guides'
import { getMetaByKey } from '@/lib/page-meta'

// The description quotes the locale's parliament figures as `{{parliament_absolute}}`, so it gets the guide's values.
export default function description(pageContext: Vike.PageContextServer) {
  const locale = pageContext.initialLocale || pageContext.locale || 'en'
  const text = getMetaByKey(pageContext, 'meta.learn.simple_absolute_and_qualified_majority.description')
  return interpolate(text, getLearnGuideValues('simple-absolute-and-qualified-majority', locale))
}
