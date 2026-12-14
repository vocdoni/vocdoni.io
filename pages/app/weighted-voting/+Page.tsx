import { useData } from 'vike-react/useData'

import WeightedVotingPage from '@/components/app/WeightedVotingPage'
import type { WeightedVotingPageData } from './+data'

export default function Page() {
  const data = useData<WeightedVotingPageData>()
  return <WeightedVotingPage priceExample={data?.priceExample ?? null} />
}
