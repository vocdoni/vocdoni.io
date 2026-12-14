import { BuildingIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { SolutionPage, type SolutionContent } from '@/components/solutions/SolutionPage'
import { WEIGHTED_VOTING_HREF } from '@/lib/weighted-voting'

export default function Page() {
  const { t } = useTranslation()
  const content = t('solutions.companies_agm', { returnObjects: true }) as SolutionContent

  return <SolutionPage icon={BuildingIcon} content={content} logos={[]} faqLinks={{ 0: WEIGHTED_VOTING_HREF }} />
}
