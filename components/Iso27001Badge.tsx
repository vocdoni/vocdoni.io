import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'

import { cn } from '@/lib/utils'

// The standard's name is a proper noun: it stays literal in every locale, so it
// lives in constants instead of locale keys.
const STANDARD = 'ISO/IEC 27001'
const STANDARD_BODY = 'ISO/IEC'
const STANDARD_NUMBER = '27001'

// Shield outline shared by the emblem and the seal, drawn on a 24px grid like the
// lucide icons it sits beside.
const SHIELD_PATH =
  'M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z'

function ShieldKeyhole() {
  return (
    <g strokeLinecap='round' strokeLinejoin='round'>
      <path d={SHIELD_PATH} fill='currentColor' fillOpacity={0.1} stroke='currentColor' strokeWidth={1.75} />
      <circle cx={12} cy={10.25} r={1.9} fill='currentColor' />
      <path d='M12 11.5v4' fill='none' stroke='currentColor' strokeWidth={1.9} />
    </g>
  )
}

interface Iso27001EmblemProps {
  className?: string
}

/**
 * Vocdoni's own mark for the certification: a shield with a keyhole. It is
 * deliberately not the ISO logo, which certified organizations may not use.
 */
export function Iso27001Emblem({ className }: Iso27001EmblemProps) {
  return (
    <svg
      viewBox='0 0 24 24'
      fill='none'
      aria-hidden='true'
      focusable='false'
      className={cn('size-4 shrink-0', className)}
    >
      <ShieldKeyhole />
    </svg>
  )
}

// The large seal carries the number itself, set in the site faces, so it reads
// without the caption next to it. The words around it stay in HTML for i18n.
function Iso27001Seal({ className }: Iso27001EmblemProps) {
  return (
    <svg
      viewBox='0 0 120 120'
      fill='none'
      aria-hidden='true'
      focusable='false'
      className={cn('text-primary size-[7rem] shrink-0', className)}
    >
      <circle cx={60} cy={60} r={58} fill='currentColor' fillOpacity={0.06} stroke='currentColor' strokeWidth={1.5} />
      {/* Milled edge: pathLength makes the 80 ticks close evenly around the ring. */}
      <circle
        cx={60}
        cy={60}
        r={53.5}
        stroke='currentColor'
        strokeWidth={3}
        strokeOpacity={0.4}
        pathLength={240}
        strokeDasharray='1 2'
      />
      <circle cx={60} cy={60} r={48.5} stroke='currentColor' strokeWidth={0.75} strokeOpacity={0.55} />
      <g transform='translate(49 19) scale(0.92)'>
        <ShieldKeyhole />
      </g>
      <text
        x={60}
        y={58}
        dx={0.8}
        textAnchor='middle'
        fill='currentColor'
        className='font-sans'
        fontSize={8.5}
        fontWeight={700}
        letterSpacing='0.18em'
      >
        {STANDARD_BODY}
      </text>
      <text
        x={60}
        y={83}
        textAnchor='middle'
        className='fill-foreground font-serif'
        fontSize={25}
        fontWeight={400}
        letterSpacing='-0.02em'
        style={{ fontVariationSettings: "'SOFT' 100, 'WONK' 0" }}
      >
        {STANDARD_NUMBER}
      </text>
      <g fill='currentColor' fillOpacity={0.7}>
        <circle cx={54} cy={95} r={1.2} />
        <circle cx={60} cy={95} r={1.2} />
        <circle cx={66} cy={95} r={1.2} />
      </g>
    </svg>
  )
}

export type Iso27001BadgeVariant = 'chip' | 'seal' | 'inline'

interface Iso27001BadgeProps {
  variant?: Iso27001BadgeVariant
  /** Renders the badge as a link; meant for static files such as the policy PDF. */
  href?: string
  className?: string
  /** Sizes or recolors the emblem, e.g. to match the lucide icons in the same row. */
  emblemClassName?: string
}

const LINK_CLASSES =
  'rounded-lg outline-none transition-colors duration-200 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background'

export function Iso27001Badge({ variant = 'chip', href, className, emblemClassName }: Iso27001BadgeProps) {
  const { t } = useTranslation()

  // A plain anchor, not Link: the target is a static file outside the locale
  // routes, which Link would prefix with the current language.
  const wrap = (classes: string, hoverClasses: string, children: ReactNode) =>
    href ? (
      <a
        href={href}
        target='_blank'
        rel='noopener noreferrer'
        className={cn(classes, LINK_CLASSES, hoverClasses, className)}
      >
        {children}
      </a>
    ) : (
      <span className={cn(classes, className)}>{children}</span>
    )

  if (variant === 'seal') {
    return wrap(
      'inline-flex flex-col items-center gap-3 text-center',
      'hover:text-primary',
      <>
        <Iso27001Seal className={emblemClassName} />
        <span className='flex flex-col gap-0.5'>
          <span className='text-base font-semibold text-foreground'>
            {t('trust.iso27001.label', 'ISO/IEC 27001 certified')}
          </span>
          <span className='text-muted-foreground text-sm'>
            {t('trust.iso27001.caption', 'Information security management')}
          </span>
        </span>
      </>
    )
  }

  if (variant === 'inline') {
    // Type styles are inherited so the badge matches whichever trust row hosts it.
    return wrap(
      'inline-flex items-center gap-1.5',
      'hover:text-foreground',
      <>
        <Iso27001Emblem className={cn('text-primary', emblemClassName)} />
        <span>{t('trust.iso27001.label', 'ISO/IEC 27001 certified')}</span>
      </>
    )
  }

  return wrap(
    'inline-flex items-center gap-2.5 rounded-lg border border-border/50 bg-muted/5 px-3 py-1.5',
    'hover:border-border hover:bg-accent',
    <>
      <Iso27001Emblem className={cn('text-primary size-6', emblemClassName)} />
      <span className='flex flex-col gap-1'>
        <span className='text-[11px] leading-none font-semibold text-foreground'>{STANDARD}</span>
        <span className='text-muted-foreground text-[8px] leading-none font-bold tracking-tight uppercase'>
          {t('trust.iso27001.status', 'Certified')}
        </span>
      </span>
    </>
  )
}

export default Iso27001Badge
