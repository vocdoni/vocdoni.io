import { BriefcaseIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePageContext } from 'vike-react/usePageContext'

import { useAppAuthUrl } from '@/hooks/useAppAuthUrl'
import { MemberJourneyMockup } from '@/components/solutions/mockups/MemberJourneyMockup'
import { ProcessConsoleMockup } from '@/components/solutions/mockups/ProcessConsoleMockup'
import type { MockupFigures } from '@/components/solutions/mockups/types'
import { PRICING_HREF } from '@/components/app/pricing/PricingLink'
import { VerticalPage } from '@/components/solutions/vertical/VerticalPage'
import type { VerticalContent } from '@/components/solutions/vertical/types'
import { getProfessionalAssociationsProof } from '@/lib/solutions/verticalProof'
import { getTestimonialsData } from '@/lib/testimonials-data'
import { WEIGHTED_VOTING_HREF } from '@/lib/weighted-voting'
import type { Locale } from '@/locales'
import logoCoib from '@/assets/logos/logo_coib_round.webp'
import logoEic from '@/assets/logos/logo_eic_colour.webp'
import logoIcoes from '@/assets/logos/logo_icoes_colour.webp'
import logoAti from '@/assets/logos/logo_ati_colour.webp'
import logoArxivers from '@/assets/logos/logo_arxivers_colour.webp'
import imageCoib from '@/assets/images/success/coib_experience.webp'

/**
 * Vertical-tagged signup, so the app can shape onboarding for a statutory body.
 * The `type` is what joins a click here to a signup there, so it is also sent
 * as an event property, and the vertical is repeated in every `ctaId` below -
 * hence the `pro_associations` prefix.
 */
const APP_SIGNUP_TYPE = 'professional-associations'
const PRICING_URL = PRICING_HREF

const CASE_STUDY_HREF = '/case-studies/coib'
const BLOG_HREF =
  '/blog/how-coib-a-professional-body-of-nurses-ran-its-2025-annual-general-meeting-vote-online-securely-and-with-instant-results'

/**
 * Logo art and the `platformName` each organization uses in the testimonials data.
 *
 * Careful with `platformName`: a few entries in `lib/testimonials-data.ts` build
 * theirs through `t(...)` (COEIC is one), so the literal below only matches in
 * English and `quoteFor` silently finds nothing in the other ten locales. Only
 * name an organization in `quotes` whose `platformName` is a fixed string.
 */
const ORGANIZATIONS: Record<string, { logo: string; alt: string; platformName: string }> = {
  COIB: { logo: logoCoib, alt: 'COIB', platformName: 'COIB' },
  COEIC: {
    logo: logoEic,
    alt: 'Enginyers Industrials de Catalunya',
    platformName: 'College of Industrial Engineers of Catalonia',
  },
  ICOES: { logo: logoIcoes, alt: 'ICOES', platformName: 'ICOES' },
  Arxivers: { logo: logoArxivers, alt: 'Arxivers de Catalunya', platformName: 'Arxivers de Catalunya' },
  ATI: {
    logo: logoAti,
    alt: 'Associazione Termotecnica Italiana',
    platformName: 'Associazione Termotecnica Italiana',
  },
}

/** Case study assets, keyed by the organization the market leads with. */
const CASE_STUDIES: Record<string, { logo: string; image?: string; href: string; blogHref: string }> = {
  COIB: { logo: logoCoib, image: imageCoib, href: CASE_STUDY_HREF, blogHref: BLOG_HREF },
}

/**
 * The election the product mockups picture: a governing board election of a
 * body of a few thousand members, three days of voting, three quarters turnout
 * at close. Numbers live here, words in `solutions.professional_associations.mockups`.
 */
const FIGURES: MockupFigures = {
  census: 6732,
  liveVotes: 2418,
  finalVotes: 5104,
  start: new Date(2026, 4, 12, 9, 0),
  end: new Date(2026, 4, 14, 18, 0),
  results: [
    [2714, 2093, 297],
    [3862, 1016, 226],
  ],
  selectedChoice: 1,
  memberNumber: '4812',
  code: '482913',
  processId: '0x8c4f…e41a',
  voteId: '0x3f9a…c91e',
}

export default function Page() {
  const { t } = useTranslation()
  const pageContext = usePageContext()
  const appSignupUrl = useAppAuthUrl('signup', APP_SIGNUP_TYPE)
  const locale = ((pageContext as { locale?: Locale }).locale ?? 'en') as Locale

  const content = t('solutions.professional_associations', { returnObjects: true }) as VerticalContent
  const proof = getProfessionalAssociationsProof(locale)
  const testimonials = getTestimonialsData(t)

  // Testimonials are resolved by organization, so a market override is a name
  // change rather than an import change.
  const quoteFor = (org: string) => {
    const platformName = ORGANIZATIONS[org]?.platformName
    return testimonials.find((item) => item.platformName === platformName)
  }

  // Skip rather than throw: a market override naming an organization this page
  // has no art for should cost one logo, not blank the whole prerendered page.
  const logos = proof.logos
    .map((org) => ORGANIZATIONS[org])
    .filter(Boolean)
    .map(({ logo, alt }) => ({ src: logo, alt }))

  return (
    <VerticalPage
      icon={BriefcaseIcon}
      content={content}
      appHref={appSignupUrl}
      pricingHref={PRICING_URL}
      ctaPrefix='pro_associations'
      logos={logos}
      caseStudy={CASE_STUDIES[proof.caseStudy] ?? CASE_STUDIES.COIB}
      quotes={{
        stakes: quoteFor(proof.quotes.stakes),
        how: quoteFor(proof.quotes.how),
        proof: quoteFor(proof.quotes.proof),
      }}
      media={{
        console: (
          <ProcessConsoleMockup
            state='live'
            density='close'
            copy={content?.mockups}
            figures={FIGURES}
            label={content?.how?.media_caption}
          />
        ),
        results: (
          <ProcessConsoleMockup
            state='results'
            copy={content?.mockups}
            figures={FIGURES}
            label={content?.how?.results_media_caption ?? content?.how?.media_caption}
          />
        ),
        ballot: (
          <MemberJourneyMockup copy={content?.mockups} figures={FIGURES} label={content?.how?.steps_media_caption} />
        ),
      }}
      resourceLinks={[
        { href: CASE_STUDY_HREF },
        { href: '/learn/how-to-run-a-legally-valid-agm-online' },
        { href: '/learn/gdpr-requirements-for-digital-voting' },
        { href: '/learn/quorum-meaning-for-online-voting' },
        { href: '/learn/verifiable-voting-explained' },
        { href: '/learn/how-to-prevent-election-fraud-online' },
        { href: WEIGHTED_VOTING_HREF },
      ]}
    />
  )
}
