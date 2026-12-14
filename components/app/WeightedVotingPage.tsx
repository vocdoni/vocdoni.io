import {
  ArrowRightIcon,
  BadgeCheckIcon,
  BriefcaseBusinessIcon,
  Building2Icon,
  CheckCircle2Icon,
  CodeIcon,
  GlobeLockIcon,
  HandshakeIcon,
  HomeIcon,
  InfoIcon,
  type LucideIcon,
  NetworkIcon,
  ShieldCheckIcon,
  UserCheckIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { usePageContext } from 'vike-react/usePageContext'

import { Container } from '@/components/Container'
import { Eyebrow } from '@/components/Eyebrow'
import { Link } from '@/components/Link'
import { Section } from '@/components/Section'
import { SectionHeader } from '@/components/SectionHeader'
import { PRICING_HREF, PricingLink } from '@/components/app/pricing/PricingLink'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { MotionPreset } from '@/components/ui/motion-preset'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { useAppAuthUrl } from '@/hooks/useAppAuthUrl'
import { stripBrandSuffix } from '@/lib/brand'
import { formatCurrency, formatPeople } from '@/lib/pricing/format'
import { tallyBallots, type PriceExample, type Tally } from '@/lib/weighted-voting'

type FaqItem = { question: string; answer: string }

/**
 * The worked example: three members of a federation and the voting power their statutes give
 * them. Every figure on the page is computed from these ballots, so the copy never states a number.
 */
const EXAMPLE_BALLOTS = [
  { member: 'A', weight: 60, choice: 'yes' },
  { member: 'B', weight: 25, choice: 'no' },
  { member: 'C', weight: 15, choice: 'no' },
]
const EXAMPLE_CHOICES = ['yes', 'no']

const asArray = <T,>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : [])

/** The guide the anonymity row of the checklist points to. */
const ANONYMOUS_VOTING_GUIDE_HREF = '/learn/anonymous-voting-explained'

const linkClassName = 'text-primary inline-flex items-center gap-1 font-medium hover:underline'

function CreateVoteCta({ ctaId, pricingCtaId }: { ctaId: string; pricingCtaId: string }) {
  const { t } = useTranslation()
  const appSignupUrl = useAppAuthUrl('signup')

  return (
    <div className='flex flex-wrap items-center justify-center gap-x-4 gap-y-3'>
      <Button variant='dark' size='lg' className='group text-base has-[>svg]:px-6' asChild>
        <Link href={appSignupUrl} variant='inlineIcon' ctaId={ctaId}>
          {t('weighted_voting.cta_primary', 'Create your weighted vote')}
          <ArrowRightIcon
            className='size-5 transition-transform duration-200 group-hover:translate-x-0.5'
            aria-hidden='true'
          />
        </Link>
      </Button>
      <PricingLink ctaId={pricingCtaId} />
    </div>
  )
}

function ResultCard({ title, unit, tally }: { title: string; unit: string; tally: Tally }) {
  const { t } = useTranslation()
  const pageContext = usePageContext()
  const locale = (pageContext as { locale?: string }).locale ?? 'en'
  const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 })
  const number = new Intl.NumberFormat(locale)
  const choiceLabel = (choice: string) =>
    choice === 'yes' ? t('weighted_voting.example.yes', 'Yes') : t('weighted_voting.example.no', 'No')

  return (
    <Card className='h-full'>
      <CardContent className='flex h-full flex-col gap-4 p-6'>
        <h3 className='text-xl'>{title}</h3>
        <Table>
          <TableHeader>
            <TableRow className='hover:bg-transparent'>
              <TableHead className='px-0'>{t('weighted_voting.example.answer', 'Answer')}</TableHead>
              <TableHead className='text-right'>{unit}</TableHead>
              <TableHead className='px-0 text-right'>{t('weighted_voting.example.share', 'Share')}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {tally.rows.map((row) => (
              <TableRow key={row.choice} className='hover:bg-transparent'>
                <TableCell className='px-0 font-medium'>{choiceLabel(row.choice)}</TableCell>
                <TableCell className='text-right tabular-nums'>{number.format(row.votes)}</TableCell>
                <TableCell className='px-0 text-right tabular-nums'>{percent.format(row.share)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        <p className='mt-auto inline-flex items-center gap-2 font-medium'>
          <CheckCircle2Icon className='text-primary size-5' aria-hidden='true' />
          {tally.winner
            ? t('weighted_voting.example.outcome', 'Result: {{choice}}', { choice: choiceLabel(tally.winner) })
            : t('weighted_voting.example.tie', 'Result: tie')}
        </p>
      </CardContent>
    </Card>
  )
}

export function WeightedVotingPage({ priceExample }: { priceExample: PriceExample | null }) {
  const { t } = useTranslation()
  const pageContext = usePageContext()
  const locale = (pageContext as { locale?: string }).locale ?? 'en'
  const number = new Intl.NumberFormat(locale)
  const faqItems = asArray<FaqItem>(t('weighted_voting.faq.items', { returnObjects: true }))

  // The H1 is the meta title without the brand, so the page answers exactly the query its title targets.
  const heading = stripBrandSuffix(
    t('meta.app.weighted_voting.title', 'Weighted voting software for online votes and AGMs | Vocdoni')
  )

  const steps = [
    {
      title: t('weighted_voting.how.steps.power.title', 'Give each member a voting power'),
      description: t(
        'weighted_voting.how.steps.power.description',
        'Type it in for each member, or import your member list from a CSV, XLSX, XLS or ODS file and match the column that holds the weights to the voting power field.'
      ),
    },
    {
      title: t('weighted_voting.how.steps.setting.title', 'Choose weighted voting for the vote'),
      description: t(
        'weighted_voting.how.steps.setting.description',
        'When you create the vote, choose weighted by voting power instead of one person, one vote. Anonymous voting is a separate switch in the same settings.'
      ),
    },
    {
      title: t('weighted_voting.how.steps.vote.title', 'Members vote as usual'),
      description: t(
        'weighted_voting.how.steps.vote.description',
        'Voters sign in with the credentials you chose and see how much their vote counts before they cast it.'
      ),
    },
    {
      title: t('weighted_voting.how.steps.result.title', 'Read the weighted result'),
      description: t(
        'weighted_voting.how.steps.result.description',
        'Each answer shows its weighted votes, the sum of the voting power of everyone who chose it, and its share of the total.'
      ),
    },
  ]

  // Every limit here is what the app and the backend do today; nothing is stated that the code does not enforce.
  const limits = [
    {
      label: t('weighted_voting.limits.items.weights.label', 'Weights'),
      text: t(
        'weighted_voting.limits.items.weights.text',
        'Whole numbers only. To use a coefficient such as 4.25%, scale every member the same way and enter 425.'
      ),
    },
    {
      label: t('weighted_voting.limits.items.defaults.label', 'Members without a weight'),
      text: t(
        'weighted_voting.limits.items.defaults.text',
        'A member with no voting power set counts as 1. A member with 0 cannot vote in a weighted vote.'
      ),
    },
    {
      label: t('weighted_voting.limits.items.scope.label', 'One weight per member'),
      text: t(
        'weighted_voting.limits.items.scope.text',
        "A member's voting power applies to every question in the vote. Weights cannot change from one question to another."
      ),
    },
    {
      label: t('weighted_voting.limits.items.questions.label', 'Question types'),
      text: t(
        'weighted_voting.limits.items.questions.text',
        'Weights work with single-choice and multiple-choice questions.'
      ),
    },
    {
      label: t('weighted_voting.limits.items.results.label', 'Results'),
      text: t(
        'weighted_voting.limits.items.results.text',
        'Each answer shows its weighted votes and its share of the total, and the vote shows how many people have voted. Results do not count how many people chose each answer.'
      ),
    },
    {
      label: t('weighted_voting.limits.items.participation.label', 'Participation and quorum'),
      text: t(
        'weighted_voting.limits.items.participation.text',
        'Turnout during the vote counts people. The signed results report, an optional add-on, also records the total voting power of everyone eligible, the voting power used and the weighted participation, so you can check a quorum by weight.'
      ),
    },
  ]

  const uses: { icon: LucideIcon; title: string; description: string; href?: string }[] = [
    {
      icon: HandshakeIcon,
      href: '/solutions/cooperatives',
      title: t('weighted_voting.uses.items.cooperatives.title', 'Cooperatives'),
      description: t(
        'weighted_voting.uses.items.cooperatives.description',
        'Second-level cooperatives and any cooperative whose statutes weight the vote.'
      ),
    },
    {
      icon: NetworkIcon,
      href: '/solutions/associations',
      title: t('weighted_voting.uses.items.federations.title', 'Federations and second-level bodies'),
      description: t(
        'weighted_voting.uses.items.federations.description',
        'Member organizations vote with a weight that reflects, for example, how many members they represent.'
      ),
    },
    {
      icon: Building2Icon,
      href: '/solutions/companies-agm',
      title: t('weighted_voting.uses.items.agm.title', 'Company AGMs'),
      description: t(
        'weighted_voting.uses.items.agm.description',
        'Shareholders vote in proportion to the shares they hold.'
      ),
    },
    {
      icon: HomeIcon,
      title: t('weighted_voting.uses.items.owners.title', "Owners' communities"),
      description: t(
        'weighted_voting.uses.items.owners.description',
        "Each owner votes with their property's coefficient. The law often requires a double majority, by coefficient and by number of owners: the weighted result gives you the first, and a second vote, one person, one vote, gives you the second."
      ),
    },
    {
      icon: BriefcaseBusinessIcon,
      href: '/solutions/professional-associations',
      title: t('weighted_voting.uses.items.professional.title', 'Professional bodies'),
      description: t(
        'weighted_voting.uses.items.professional.description',
        'Each membership category carries the voting power your rules assign it.'
      ),
    },
    {
      icon: UserCheckIcon,
      title: t('weighted_voting.uses.items.proxies.title', 'Proxy votes'),
      description: t(
        'weighted_voting.uses.items.proxies.description',
        "Add the delegated members' voting power to the representative's and leave those members out of the vote, so one ballot counts for everyone represented."
      ),
    },
  ]

  const comparison = [
    {
      criterion: t('weighted_voting.comparison.rows.counts.criterion', 'How a ballot counts'),
      equal: t('weighted_voting.comparison.rows.counts.equal', 'Once, the same for everyone'),
      weighted: t('weighted_voting.comparison.rows.counts.weighted', "As much as the voter's voting power"),
    },
    {
      criterion: t('weighted_voting.comparison.rows.setup.criterion', 'What you prepare'),
      equal: t('weighted_voting.comparison.rows.setup.equal', 'Your member list'),
      weighted: t(
        'weighted_voting.comparison.rows.setup.weighted',
        'Your member list, with a voting power for each member'
      ),
    },
    {
      criterion: t('weighted_voting.comparison.rows.result.criterion', 'What the result shows'),
      equal: t('weighted_voting.comparison.rows.result.equal', 'Votes for each answer'),
      weighted: t('weighted_voting.comparison.rows.result.weighted', 'Weighted votes for each answer'),
    },
    {
      criterion: t('weighted_voting.comparison.rows.uses.criterion', 'Typical uses'),
      equal: t('weighted_voting.comparison.rows.uses.equal', 'Board elections, associations, unions and clubs'),
      weighted: t('weighted_voting.comparison.rows.uses.weighted', "AGMs by shares, federations, owners' communities"),
    },
    {
      criterion: t('weighted_voting.comparison.rows.anonymous.criterion', 'Anonymous voting'),
      equal: t('weighted_voting.comparison.rows.anonymous.equal', 'Available'),
      weighted: t('weighted_voting.comparison.rows.anonymous.weighted', 'Available'),
    },
    {
      criterion: t('weighted_voting.comparison.rows.cost.criterion', 'Cost'),
      equal: t('weighted_voting.comparison.rows.cost.equal', 'Included in every vote'),
      weighted: t('weighted_voting.comparison.rows.cost.weighted', 'Included in every vote'),
    },
  ]

  const checklist: { question: string; answer: string; link?: { href: string; label: string } }[] = [
    {
      question: t('weighted_voting.checklist.rows.decimals.question', 'Can weights have decimals?'),
      answer: t(
        'weighted_voting.checklist.rows.decimals.answer',
        'No, weights are whole numbers. Scale coefficients the same way for every member, so 4.25% becomes 425.'
      ),
    },
    {
      question: t('weighted_voting.checklist.rows.anonymity.question', 'Can a weighted vote be anonymous?'),
      answer: t(
        'weighted_voting.checklist.rows.anonymity.answer',
        'Yes. Anonymous voting is a separate setting, and you can turn it on in a weighted vote.'
      ),
      link: {
        href: ANONYMOUS_VOTING_GUIDE_HREF,
        label: t('weighted_voting.checklist.anonymity_link', 'How anonymous voting works'),
      },
    },
    {
      question: t('weighted_voting.checklist.rows.import.question', 'Can you import the weights from a spreadsheet?'),
      answer: t(
        'weighted_voting.checklist.rows.import.answer',
        'Yes, from a CSV, XLSX, XLS or ODS file, by matching a column to the voting power field.'
      ),
    },
    {
      question: t(
        'weighted_voting.checklist.rows.participation.question',
        'Can you check participation and quorum by weight?'
      ),
      answer: t(
        'weighted_voting.checklist.rows.participation.answer',
        'Turnout during the vote counts people. The signed results report adds the weighted participation.'
      ),
    },
    {
      question: t('weighted_voting.checklist.rows.proxies.question', 'Does it handle proxies?'),
      answer: t(
        'weighted_voting.checklist.rows.proxies.answer',
        "Yes. Add the delegated voting power to the representative's, and their ballot counts for everyone they represent."
      ),
    },
    {
      question: t('weighted_voting.checklist.rows.cost.question', 'Does weighting cost extra?'),
      answer: t(
        'weighted_voting.checklist.rows.cost.answer',
        'No. It is included in every vote, also in free votes with up to 25 people.'
      ),
      link: { href: PRICING_HREF, label: t('weighted_voting.checklist.cost_link', 'See prices') },
    },
  ]

  const trust: { icon: LucideIcon; label: string }[] = [
    { icon: ShieldCheckIcon, label: t('weighted_voting.hero.trust.verifiable', 'End-to-end verifiable') },
    { icon: BadgeCheckIcon, label: t('weighted_voting.hero.trust.certified', 'ISO/IEC 27001 certified') },
    { icon: GlobeLockIcon, label: t('weighted_voting.hero.trust.eu', 'Hosted in the EU, GDPR compliant') },
    { icon: CodeIcon, label: t('weighted_voting.hero.trust.open_source', 'Open-source protocol and SDK') },
  ]

  const equalTally = tallyBallots(EXAMPLE_BALLOTS, EXAMPLE_CHOICES, false)
  const weightedTally = tallyBallots(EXAMPLE_BALLOTS, EXAMPLE_CHOICES, true)
  const choiceLabel = (choice: string) =>
    choice === 'yes' ? t('weighted_voting.example.yes', 'Yes') : t('weighted_voting.example.no', 'No')

  return (
    <>
      {/* Hero: the answer first */}
      <section className='pt-6 pb-16 sm:pt-10 sm:pb-20 lg:pt-12 lg:pb-24'>
        <Container className='max-w-4xl text-center'>
          <MotionPreset fade blur slide transition={{ duration: 0.5 }}>
            <Eyebrow>{t('weighted_voting.eyebrow', 'Vocdoni App')}</Eyebrow>
          </MotionPreset>
          <MotionPreset
            component='h1'
            className='mt-6 text-4xl text-balance sm:text-5xl lg:text-6xl'
            fade
            blur
            slide
            delay={0.15}
            transition={{ duration: 0.5 }}
          >
            {heading}
          </MotionPreset>
          <MotionPreset
            component='p'
            className='text-muted-foreground mx-auto mt-6 max-w-3xl text-lg sm:text-xl'
            fade
            blur
            slide
            delay={0.3}
            transition={{ duration: 0.5 }}
          >
            {t(
              'weighted_voting.hero.answer',
              "Vocdoni supports weighted voting: each member's vote counts according to a weight you set, such as their shares, an ownership coefficient or their membership type, instead of one person, one vote. It works with anonymous, end-to-end verifiable voting."
            )}
          </MotionPreset>
          <MotionPreset className='mt-8' fade blur slide delay={0.45} transition={{ duration: 0.5 }}>
            <CreateVoteCta ctaId='weighted_voting_page_create_vote' pricingCtaId='weighted_voting_page_pricing' />
            <p className='text-muted-foreground mt-4 text-sm'>
              {t(
                'weighted_voting.hero.note',
                'Weighted voting is included in every vote at no extra cost, also in free votes with up to 25 people.'
              )}
            </p>
            <ul className='text-muted-foreground mt-8 flex flex-wrap justify-center gap-x-6 gap-y-3 text-sm'>
              {trust.map(({ icon: Icon, label }) => (
                <li key={label} className='inline-flex items-center gap-2'>
                  <Icon className='text-primary size-4 shrink-0' aria-hidden='true' />
                  {label}
                </li>
              ))}
            </ul>
          </MotionPreset>
        </Container>
      </section>

      {/* How it works, as the app does it */}
      <Section className='bg-muted/50'>
        <Container className='max-w-5xl'>
          <SectionHeader
            size='section'
            eyebrow={t('weighted_voting.how.eyebrow', 'How it works')}
            title={t('weighted_voting.how.title', 'From your member list to a weighted result')}
            lede={t(
              'weighted_voting.how.lede',
              "You set each member's voting power once, in your member list, and use it in every weighted vote."
            )}
          />
          <ol className='mt-12 grid gap-4 sm:mt-16 sm:grid-cols-2'>
            {steps.map((step, index) => (
              <li key={step.title} className='bg-background flex gap-4 rounded-card border p-6 shadow-sm'>
                <span
                  className='bg-primary/10 text-primary flex size-9 shrink-0 items-center justify-center rounded-full font-semibold tabular-nums'
                  aria-hidden='true'
                >
                  {number.format(index + 1)}
                </span>
                <div>
                  <h3 className='mb-1 text-lg'>{step.title}</h3>
                  <p className='text-muted-foreground text-sm leading-relaxed'>{step.description}</p>
                </div>
              </li>
            ))}
          </ol>
          {/* One quotable box with every limit, so an answer engine can lift it whole */}
          <div className='bg-background mt-6 rounded-card border border-dashed p-6'>
            <h3 className='mb-4 inline-flex items-center gap-2 text-lg'>
              <InfoIcon className='text-primary size-5' aria-hidden='true' />
              {t('weighted_voting.limits.title', 'Limits and rules at a glance')}
            </h3>
            <dl className='grid gap-x-6 gap-y-3 text-sm leading-relaxed sm:grid-cols-[minmax(0,12rem)_1fr]'>
              {limits.map((limit) => (
                <div key={limit.label} className='contents'>
                  <dt className='font-medium'>{limit.label}</dt>
                  <dd className='text-muted-foreground'>{limit.text}</dd>
                </div>
              ))}
            </dl>
          </div>
        </Container>
      </Section>

      {/* Worked example, computed from the ballots above */}
      <Section>
        <Container className='max-w-5xl'>
          <SectionHeader
            size='section'
            eyebrow={t('weighted_voting.example.eyebrow', 'Worked example')}
            title={t('weighted_voting.example.title', 'The same ballots, two different results')}
            lede={t(
              'weighted_voting.example.lede',
              'Three members of a federation, each with the voting power its statutes give it, vote on one proposal.'
            )}
          />
          <Card className='mx-auto mt-12 max-w-2xl sm:mt-16'>
            <CardContent className='p-6'>
              <Table>
                <TableHeader>
                  <TableRow className='hover:bg-transparent'>
                    <TableHead className='px-0'>{t('weighted_voting.example.member_column', 'Member')}</TableHead>
                    <TableHead className='text-right'>
                      {t('weighted_voting.example.power_column', 'Voting power')}
                    </TableHead>
                    <TableHead className='px-0 text-right'>
                      {t('weighted_voting.example.vote_column', 'Vote')}
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {EXAMPLE_BALLOTS.map((ballot) => (
                    <TableRow key={ballot.member} className='hover:bg-transparent'>
                      <TableCell className='px-0 font-medium'>
                        {t('weighted_voting.example.member', 'Member {{letter}}', { letter: ballot.member })}
                      </TableCell>
                      <TableCell className='text-right tabular-nums'>{number.format(ballot.weight)}</TableCell>
                      <TableCell className='px-0 text-right'>{choiceLabel(ballot.choice)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
          <div className='mt-6 grid gap-6 md:grid-cols-2'>
            <ResultCard
              title={t('weighted_voting.example.equal_title', 'One person, one vote')}
              unit={t('weighted_voting.example.votes_column', 'Votes')}
              tally={equalTally}
            />
            <ResultCard
              title={t('weighted_voting.example.weighted_title', 'Weighted by voting power')}
              unit={t('weighted_voting.example.weighted_votes_column', 'Weighted votes')}
              tally={weightedTally}
            />
          </div>
          <p className='text-muted-foreground mx-auto mt-8 max-w-3xl text-center'>
            {t(
              'weighted_voting.example.takeaway',
              'Counted one person, one vote, the two smaller members outvote the larger one. Weighted, the member that holds most of the voting power decides. That is why the weights must be exactly the ones your statutes or bylaws define.'
            )}
          </p>
        </Container>
      </Section>

      {/* Typical uses */}
      <Section className='bg-muted/50'>
        <Container className='max-w-5xl'>
          <SectionHeader
            size='section'
            eyebrow={t('weighted_voting.uses.eyebrow', 'Typical uses')}
            title={t('weighted_voting.uses.title', 'Where weighted voting fits')}
            lede={t(
              'weighted_voting.uses.lede',
              'Wherever your statutes or bylaws give some members more say than others.'
            )}
          />
          <ul className='mt-12 grid gap-4 sm:mt-16 md:grid-cols-2 lg:grid-cols-3'>
            {uses.map(({ icon: Icon, title, description, href }) => (
              <li key={title} className='bg-background flex gap-4 rounded-card border p-6 shadow-sm'>
                <Icon className='text-primary mt-0.5 size-5 shrink-0' aria-hidden='true' />
                <div>
                  <h3 className='mb-1 text-lg'>
                    {href ? (
                      <Link href={href} className='underline decoration-border underline-offset-4'>
                        {title}
                      </Link>
                    ) : (
                      title
                    )}
                  </h3>
                  <p className='text-muted-foreground text-sm leading-relaxed'>{description}</p>
                </div>
              </li>
            ))}
          </ul>
        </Container>
      </Section>

      {/* Weighted vs equal voting */}
      <Section>
        <Container className='max-w-4xl'>
          <SectionHeader
            size='section'
            eyebrow={t('weighted_voting.comparison.eyebrow', 'Weighted vs equal voting')}
            title={t('weighted_voting.comparison.title', 'Weighted or one person, one vote?')}
            lede={t(
              'weighted_voting.comparison.lede',
              'Both use the same member list and the same guarantees. What changes is how much each ballot counts.'
            )}
            titleId='weighted-vs-equal-heading'
          />
          <Card className='mt-12 sm:mt-16'>
            <CardContent className='p-2 sm:p-4'>
              <Table aria-labelledby='weighted-vs-equal-heading'>
                <TableHeader>
                  <TableRow className='hover:bg-transparent'>
                    <TableHead>{t('weighted_voting.comparison.criterion', 'What changes')}</TableHead>
                    <TableHead>{t('weighted_voting.comparison.equal', 'One person, one vote')}</TableHead>
                    <TableHead>{t('weighted_voting.comparison.weighted', 'Weighted voting')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {comparison.map((row) => (
                    <TableRow key={row.criterion} className='hover:bg-transparent'>
                      <TableHead scope='row' className='text-foreground h-auto py-4'>
                        {row.criterion}
                      </TableHead>
                      <TableCell className='text-muted-foreground'>{row.equal}</TableCell>
                      <TableCell>{row.weighted}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </Container>
      </Section>

      {/* What to ask any provider, answered for Vocdoni */}
      <Section className='bg-muted/50'>
        <Container className='max-w-4xl'>
          <SectionHeader
            size='section'
            eyebrow={t('weighted_voting.checklist.eyebrow', 'Before you choose')}
            title={t('weighted_voting.checklist.title', 'What to check in any weighted voting tool')}
            lede={t(
              'weighted_voting.checklist.lede',
              "Six questions worth asking any provider, with Vocdoni's answer to each."
            )}
            titleId='weighted-voting-checklist-heading'
          />
          <Card className='mt-12 sm:mt-16'>
            <CardContent className='p-2 sm:p-4'>
              <Table aria-labelledby='weighted-voting-checklist-heading'>
                <TableHeader>
                  <TableRow className='hover:bg-transparent'>
                    <TableHead>{t('weighted_voting.checklist.criterion', 'What to check')}</TableHead>
                    <TableHead>{t('weighted_voting.checklist.answer', 'Vocdoni')}</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {checklist.map((row) => (
                    <TableRow key={row.question} className='hover:bg-transparent'>
                      <TableHead scope='row' className='text-foreground h-auto py-4 whitespace-normal'>
                        {row.question}
                      </TableHead>
                      <TableCell className='whitespace-normal'>
                        {row.answer}
                        {row.link && (
                          <>
                            {' '}
                            <Link href={row.link.href} className={linkClassName}>
                              {row.link.label}
                              <ArrowRightIcon className='size-4' aria-hidden='true' />
                            </Link>
                          </>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </Container>
      </Section>

      {/* FAQ: also the FAQPage JSON-LD, read by lib/seo-head.tsx from `weighted_voting.faq.items` */}
      <Section>
        <Container className='max-w-4xl'>
          <SectionHeader
            size='section'
            eyebrow={t('weighted_voting.faq.eyebrow', 'FAQ')}
            title={t('weighted_voting.faq.title', 'Weighted voting: frequently asked questions')}
          />
          <Accordion
            type='single'
            collapsible
            className='bg-background mt-12 rounded-3xl border px-6 shadow-sm sm:mt-16 sm:px-8'
          >
            {faqItems.map((item, index) => (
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
      </Section>

      {/* Closing call to action */}
      <Section className='bg-muted/35'>
        <Container className='max-w-3xl text-center'>
          <h2 className='text-3xl text-balance sm:text-4xl'>
            {t('weighted_voting.closing.title', 'Run your next weighted vote online')}
          </h2>
          <p className='text-muted-foreground mx-auto mt-4 max-w-2xl text-lg'>
            {t(
              'weighted_voting.closing.text',
              "Set each member's voting power once and use it in every weighted vote. Votes with up to 25 people are free."
            )}
          </p>
          {/* The figures come from the pricing API at build time; without them the sentence is left out. */}
          {priceExample && (
            <p className='text-muted-foreground mx-auto mt-4 max-w-2xl'>
              {t(
                'weighted_voting.closing.price_example',
                'For example, a vote with {{people}} people costs {{price}}, and the signed results report adds {{report}}, both plus VAT.',
                {
                  people: formatPeople(priceExample.voters, locale),
                  price: formatCurrency(priceExample.voteCents, locale),
                  report: formatCurrency(priceExample.reportCents, locale),
                }
              )}{' '}
              <Link href={PRICING_HREF} className={linkClassName} ctaId='weighted_voting_page_price_example'>
                {t('weighted_voting.closing.price_link', 'See all prices')}
                <ArrowRightIcon className='size-4' aria-hidden='true' />
              </Link>
            </p>
          )}
          <div className='mt-8'>
            <CreateVoteCta
              ctaId='weighted_voting_page_create_vote_closing'
              pricingCtaId='weighted_voting_page_closing_pricing'
            />
          </div>
        </Container>
      </Section>
    </>
  )
}

export default WeightedVotingPage
