import { ArrowRightIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

import { Container } from '@/components/Container'
import { Link } from '@/components/Link'
import { SectionHeader } from '@/components/SectionHeader'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { WEIGHTED_VOTING_HREF } from '@/lib/weighted-voting'

type FaqItem = {
  question: string
  answer: string
  /** Adds a link below the answer, to the page `FAQ_LINKS` names for the item's index. */
  link_label?: string
}

/** Pages that answer an item in more depth, by item index. */
const FAQ_LINKS: Record<number, string> = { 7: WEIGHTED_VOTING_HREF }

export default function PricingFaq() {
  const { t } = useTranslation()
  const items = (t('pricing.faq.items', { returnObjects: true }) as FaqItem[]) || []

  return (
    <section className='bg-background py-20 sm:py-24'>
      <Container className='max-w-4xl'>
        <SectionHeader size='section' title={t('pricing.faq.title', 'Pricing questions')} />

        <Accordion
          type='single'
          collapsible
          className='mt-12 rounded-3xl border border-border/70 bg-background px-6 shadow-sm sm:px-8'
        >
          {items.map((item, index) => (
            <AccordionItem key={index} value={`pricing-faq-${index}`}>
              <AccordionTrigger className='text-left text-base font-medium sm:text-lg'>
                {item.question}
              </AccordionTrigger>
              <AccordionContent forceMount className='pb-5 text-base leading-7 text-muted-foreground'>
                {item.answer}
                {item.link_label && FAQ_LINKS[index] && (
                  <div className='mt-3'>
                    <Link
                      href={FAQ_LINKS[index]}
                      variant='inlineIcon'
                      className='text-primary min-h-11 text-sm font-medium hover:underline'
                    >
                      {item.link_label}
                      <ArrowRightIcon className='size-4' aria-hidden='true' />
                    </Link>
                  </div>
                )}
              </AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      </Container>
    </section>
  )
}
