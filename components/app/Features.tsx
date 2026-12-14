import {
  ArrowRightIcon,
  BadgeCheckIcon,
  ClipboardListIcon,
  MailCheckIcon,
  RefreshCcwDotIcon,
  UsersIcon,
  VoteIcon,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Container } from '@/components/Container'
import { Link } from '@/components/Link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { WEIGHTED_VOTING_HREF } from '@/lib/weighted-voting'

type Feature = {
  title: string
  description: string
  /** Set on a feature that has its own page: the label of the link to it. */
  link_label?: string
}

const icons = [VoteIcon, MailCheckIcon, UsersIcon, RefreshCcwDotIcon, ClipboardListIcon, BadgeCheckIcon]

/** Pages that go deeper into a feature, by item index; the item's `link_label` names the link. */
const ITEM_LINKS: Record<number, string> = { 0: WEIGHTED_VOTING_HREF }

export default function Features() {
  const { t } = useTranslation()
  const items = (t('app_landing.features.items', { returnObjects: true }) as Feature[]) || []

  return (
    <section className='py-20 sm:py-24'>
      <Container>
        <div className='mx-auto max-w-3xl text-center'>
          <p className='text-sm font-medium uppercase tracking-[0.2em] text-primary/80'>
            {t('app_landing.features.eyebrow', 'Feature proof')}
          </p>
          <h2 className='mt-3 text-balance text-3xl sm:text-4xl'>
            {t('app_landing.features.title', 'Everything you need to run a real election')}
          </h2>
          <p className='mt-4 text-lg leading-8 text-muted-foreground'>
            {t(
              'app_landing.features.description',
              'Create the right voting experience for your members, from simple ballots to verified results, without making the process harder than it needs to be.'
            )}
          </p>
        </div>

        <div className='mt-12 grid gap-5 md:grid-cols-2 xl:grid-cols-3'>
          {items.map((item, index) => {
            const Icon = icons[index] ?? BadgeCheckIcon
            return (
              <Card key={index} className='border-border/60 bg-background shadow-sm'>
                <CardHeader className='pb-3'>
                  <div className='mb-4 flex size-12 items-center justify-center rounded-2xl bg-primary/10 text-primary'>
                    <Icon className='size-5' />
                  </div>
                  <CardTitle className='text-xl'>{item.title}</CardTitle>
                </CardHeader>
                <CardContent>
                  <p className='leading-7 text-muted-foreground'>{item.description}</p>
                  {item.link_label && ITEM_LINKS[index] && (
                    <Link
                      href={ITEM_LINKS[index]}
                      variant='inlineIcon'
                      className='mt-3 text-sm font-medium text-primary hover:underline'
                    >
                      {item.link_label}
                      <ArrowRightIcon className='size-4' aria-hidden='true' />
                    </Link>
                  )}
                </CardContent>
              </Card>
            )
          })}
        </div>
      </Container>
    </section>
  )
}
