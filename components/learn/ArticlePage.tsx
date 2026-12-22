import { ArrowLeftIcon, ArrowRightIcon, BookOpenIcon, LightbulbIcon } from 'lucide-react'
import { Fragment, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { Container } from '@/components/Container'
import { Link } from '@/components/Link'
import { TextWithLinks } from '@/components/TextWithLinks'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { MotionPreset } from '@/components/ui/motion-preset'
import { getLearnGuideDates } from '@/lib/learn-guides'

export type ArticleSection = { heading: string; paragraphs: string[] }
export type ArticleFaqItem = { question: string; answer: string }

export interface ArticleContent {
  eyebrow: string
  title: string
  intro: string
  sections: ArticleSection[]
  takeaways_title: string
  takeaways: string[]
  faq_title: string
  faq: ArticleFaqItem[]
  cta_title: string
  cta_text: string
  cta_label: string
}

export interface ArticlePageProps {
  content: ArticleContent
  currentGuide: GuideSlug
  ctaHref?: string
  /** An interactive block rendered after the intro and before the sections. */
  tool?: ReactNode
  /** Blocks rendered right after the section at that index, such as a reference table. */
  sectionExtras?: Partial<Record<number, ReactNode>>
}

export type GuideSlug =
  | 'anonymous_voting_explained'
  | 'blockchain_voting_myths_vs_reality'
  | 'gdpr_requirements_for_digital_voting'
  | 'how_secure_online_voting_works'
  | 'how_to_prevent_election_fraud_online'
  | 'how_to_run_a_legally_valid_agm_online'
  | 'quorum_meaning_for_online_voting'
  | 'simple_absolute_and_qualified_majority'
  | 'verifiable_voting_explained'

const RELATED_GUIDES: Record<GuideSlug, GuideSlug[]> = {
  anonymous_voting_explained: [
    'how_secure_online_voting_works',
    'verifiable_voting_explained',
    'gdpr_requirements_for_digital_voting',
  ],
  blockchain_voting_myths_vs_reality: [
    'how_secure_online_voting_works',
    'verifiable_voting_explained',
    'how_to_prevent_election_fraud_online',
  ],
  gdpr_requirements_for_digital_voting: [
    'anonymous_voting_explained',
    'how_to_run_a_legally_valid_agm_online',
    'how_secure_online_voting_works',
  ],
  how_secure_online_voting_works: [
    'verifiable_voting_explained',
    'anonymous_voting_explained',
    'how_to_prevent_election_fraud_online',
  ],
  how_to_prevent_election_fraud_online: [
    'how_secure_online_voting_works',
    'verifiable_voting_explained',
    'anonymous_voting_explained',
  ],
  how_to_run_a_legally_valid_agm_online: [
    'quorum_meaning_for_online_voting',
    'simple_absolute_and_qualified_majority',
    'gdpr_requirements_for_digital_voting',
  ],
  quorum_meaning_for_online_voting: [
    'simple_absolute_and_qualified_majority',
    'how_to_run_a_legally_valid_agm_online',
    'gdpr_requirements_for_digital_voting',
  ],
  simple_absolute_and_qualified_majority: [
    'quorum_meaning_for_online_voting',
    'how_to_run_a_legally_valid_agm_online',
    'how_secure_online_voting_works',
  ],
  verifiable_voting_explained: [
    'how_secure_online_voting_works',
    'anonymous_voting_explained',
    'blockchain_voting_myths_vs_reality',
  ],
}

const GUIDE_HREFS: Record<GuideSlug, string> = {
  anonymous_voting_explained: '/learn/anonymous-voting-explained',
  blockchain_voting_myths_vs_reality: '/learn/blockchain-voting-myths-vs-reality',
  gdpr_requirements_for_digital_voting: '/learn/gdpr-requirements-for-digital-voting',
  how_secure_online_voting_works: '/learn/how-secure-online-voting-works',
  how_to_prevent_election_fraud_online: '/learn/how-to-prevent-election-fraud-online',
  how_to_run_a_legally_valid_agm_online: '/learn/how-to-run-a-legally-valid-agm-online',
  quorum_meaning_for_online_voting: '/learn/quorum-meaning-for-online-voting',
  simple_absolute_and_qualified_majority: '/learn/simple-absolute-and-qualified-majority',
  verifiable_voting_explained: '/learn/verifiable-voting-explained',
}

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

// Dates are calendar days, so they are read and formatted in UTC to never shift by a time zone.
const formatGuideDate = (date: string, locale: string) =>
  new Intl.DateTimeFormat(locale, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${date}T00:00:00Z`))

export function ArticlePage({
  content,
  currentGuide,
  ctaHref = '/solutions',
  tool,
  sectionExtras = {},
}: ArticlePageProps) {
  const { t, i18n } = useTranslation()
  const dates = getLearnGuideDates(GUIDE_HREFS[currentGuide].split('/')[2])
  const sections = asArray<ArticleSection>(content.sections)
  const takeaways = asArray<string>(content.takeaways)
  const faq = asArray<ArticleFaqItem>(content.faq)
  // Titles come from the hub copy (`learn_index.cards.*`) rather than each
  // article's own H1 so a guide is labelled identically on /learn and here.
  const guideTitles: Record<GuideSlug, string> = {
    anonymous_voting_explained: t('learn_index.cards.anonymous_voting_explained.title', 'Anonymous voting explained'),
    blockchain_voting_myths_vs_reality: t(
      'learn_index.cards.blockchain_voting_myths_vs_reality.title',
      'Blockchain voting: myths vs reality'
    ),
    gdpr_requirements_for_digital_voting: t(
      'learn_index.cards.gdpr_requirements_for_digital_voting.title',
      'GDPR requirements for digital voting'
    ),
    how_secure_online_voting_works: t(
      'learn_index.cards.how_secure_online_voting_works.title',
      'How secure online voting works'
    ),
    how_to_prevent_election_fraud_online: t(
      'learn_index.cards.how_to_prevent_election_fraud_online.title',
      'How to prevent election fraud in online voting'
    ),
    how_to_run_a_legally_valid_agm_online: t(
      'learn_index.cards.how_to_run_a_legally_valid_agm_online.title',
      'How to run a legally valid AGM online'
    ),
    quorum_meaning_for_online_voting: t(
      'learn_index.cards.quorum_meaning_for_online_voting.title',
      'Quorum meaning for online voting'
    ),
    simple_absolute_and_qualified_majority: t(
      'learn_index.cards.simple_absolute_and_qualified_majority.title',
      'Simple, absolute and qualified majority'
    ),
    verifiable_voting_explained: t(
      'learn_index.cards.verifiable_voting_explained.title',
      'Verifiable voting explained'
    ),
  }
  const relatedGuides = RELATED_GUIDES[currentGuide].map((slug) => ({
    href: GUIDE_HREFS[slug],
    title: guideTitles[slug],
  }))

  return (
    <>
      {/* Hero */}
      <section className='pt-6 pb-10 sm:pt-10 lg:pt-12'>
        <Container className='max-w-3xl'>
          <MotionPreset
            component='p'
            className='text-primary mb-4 text-sm font-medium uppercase tracking-wide'
            fade
            blur
            slide
            transition={{ duration: 0.5 }}
          >
            {content.eyebrow}
          </MotionPreset>
          <MotionPreset
            component='h1'
            className='mb-6 text-3xl text-balance sm:text-4xl lg:text-5xl'
            fade
            blur
            slide
            delay={0.15}
            transition={{ duration: 0.5 }}
          >
            {content.title}
          </MotionPreset>
          <MotionPreset
            component='p'
            className='text-muted-foreground text-lg sm:text-xl'
            fade
            blur
            slide
            delay={0.3}
            transition={{ duration: 0.5 }}
          >
            <TextWithLinks text={content.intro} />
          </MotionPreset>
          {dates && (
            <p className='text-muted-foreground mt-4 text-sm'>
              <time dateTime={dates.modified}>
                {t('learn_index.updated', 'Updated {{date}}', {
                  date: formatGuideDate(dates.modified, i18n.language),
                })}
              </time>
            </p>
          )}
        </Container>
      </section>

      {tool && (
        <section className='pb-10'>
          <Container className='max-w-3xl'>{tool}</Container>
        </section>
      )}

      {/* Body */}
      <section className='pb-8'>
        <Container className='max-w-3xl'>
          <article className='space-y-10'>
            {sections.map((section, index) => (
              <Fragment key={index}>
                <div className='space-y-4'>
                  <h2 className='text-2xl sm:text-3xl'>{section.heading}</h2>
                  {asArray<string>(section.paragraphs).map((paragraph, pIndex) => (
                    <p key={pIndex} className='text-muted-foreground text-base leading-8'>
                      <TextWithLinks text={paragraph} />
                    </p>
                  ))}
                </div>
                {sectionExtras[index]}
              </Fragment>
            ))}
          </article>

          {/* Key takeaways */}
          {takeaways.length > 0 && (
            <Card className='bg-muted/40 mt-12'>
              <CardContent className='p-6 sm:p-8'>
                <div className='mb-4 flex items-center gap-2'>
                  <LightbulbIcon className='text-primary size-5' aria-hidden='true' />
                  <h2 className='text-lg font-semibold'>{content.takeaways_title}</h2>
                </div>
                <ul className='space-y-2'>
                  {takeaways.map((item, index) => (
                    <li key={index} className='text-muted-foreground flex items-start gap-2 text-sm sm:text-base'>
                      <span className='text-primary mt-0.5' aria-hidden='true'>
                        ✓
                      </span>
                      {item}
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          )}
        </Container>
      </section>

      {/* FAQ */}
      {faq.length > 0 && (
        <section className='py-12'>
          <Container className='max-w-3xl'>
            <h2 className='mb-8 text-2xl sm:text-3xl'>{content.faq_title}</h2>
            <Accordion type='single' collapsible className='bg-background rounded-3xl border px-6 shadow-sm sm:px-8'>
              {faq.map((item, index) => (
                <AccordionItem key={index} value={`faq-${index}`}>
                  <AccordionTrigger className='text-left text-base font-medium sm:text-lg'>
                    {item.question}
                  </AccordionTrigger>
                  <AccordionContent forceMount className='text-muted-foreground pb-5 text-base leading-7'>
                    {item.answer}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          </Container>
        </section>
      )}

      {/* Contextual links to the rest of the learning cluster */}
      <section className='py-4 pb-12'>
        <Container className='max-w-3xl'>
          <aside className='border-border border-y py-8' aria-labelledby='related-guides-heading'>
            <div className='mb-5 flex items-center gap-2'>
              <BookOpenIcon className='text-primary size-5' aria-hidden='true' />
              <h2 id='related-guides-heading' className='text-xl sm:text-2xl'>
                {t('learn_index.related_guides', 'Related guides')}
              </h2>
            </div>
            <div className='border-border bg-border grid gap-px overflow-hidden rounded-2xl border sm:grid-cols-3'>
              {relatedGuides.map((guide) => (
                <Link
                  key={guide.href}
                  href={guide.href}
                  variant='unstyled'
                  className='group bg-background hover:bg-muted/50 flex min-h-28 flex-col justify-between gap-4 p-5'
                >
                  <span className='font-medium leading-snug'>{guide.title}</span>
                  <ArrowRightIcon
                    className='text-primary size-4 transition-transform group-hover:translate-x-1'
                    aria-hidden='true'
                  />
                </Link>
              ))}
            </div>
          </aside>
        </Container>
      </section>

      {/* Closing callout + back to hub */}
      <section className='pb-16'>
        <Container className='max-w-3xl'>
          <Card className='border-primary/20 bg-primary/5'>
            <CardContent className='flex flex-col gap-4 p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8'>
              <div>
                <h2 className='mb-1 text-lg font-semibold'>{content.cta_title}</h2>
                <p className='text-muted-foreground text-sm'>{content.cta_text}</p>
              </div>
              <Button asChild className='shrink-0'>
                <Link href={ctaHref} variant='inlineIcon'>
                  {content.cta_label}
                  <ArrowRightIcon className='size-4' />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <div className='mt-8'>
            <Link href='/learn' variant='inlineIcon' className='text-muted-foreground hover:text-foreground text-sm'>
              <ArrowLeftIcon className='size-4' />
              {t('learn_index.back_to_hub', 'Back to all guides')}
            </Link>
          </div>
        </Container>
      </section>
    </>
  )
}

export default ArticlePage
