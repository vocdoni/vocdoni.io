import { useTranslation } from 'react-i18next'

import { ArticlePage, type ArticleContent } from '@/components/learn/ArticlePage'
import { MajorityCalculator } from '@/components/learn/MajorityCalculator'
import { MajorityQuickTable } from '@/components/learn/MajorityQuickTable'
import { getLearnGuideValues } from '@/lib/learn-guides'

export default function Page() {
  const { t, i18n } = useTranslation()
  // The copy quotes worked examples as `{{absolute_present}}` and the like; the figures come from lib/majority.ts.
  const values = getLearnGuideValues('simple-absolute-and-qualified-majority', i18n.language)
  const content = t('learn.simple_absolute_and_qualified_majority', {
    returnObjects: true,
    ...values,
  }) as ArticleContent

  return (
    <ArticlePage
      content={content}
      currentGuide='simple_absolute_and_qualified_majority'
      ctaHref='/solutions/associations'
      tool={<MajorityCalculator />}
      // After the absolute majority section, the third one.
      sectionExtras={{ 2: <MajorityQuickTable /> }}
    />
  )
}
