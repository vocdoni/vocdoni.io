import { useTranslation } from 'react-i18next'

import { QuorumCalculator } from '@/components/learn/QuorumCalculator'
import { ArticlePage, type ArticleContent } from '@/components/learn/ArticlePage'
import { getLearnGuideValues } from '@/lib/learn-guides'

export default function Page() {
  const { t, i18n } = useTranslation()
  // The copy quotes worked examples as `{{majority}}` and the like; the figures come from lib/quorum.ts.
  const values = getLearnGuideValues('quorum-meaning-for-online-voting', i18n.language)
  const content = t('learn.quorum_meaning_for_online_voting', { returnObjects: true, ...values }) as ArticleContent

  return (
    <ArticlePage
      content={content}
      currentGuide='quorum_meaning_for_online_voting'
      ctaHref='/solutions/associations'
      tool={<QuorumCalculator />}
    />
  )
}
