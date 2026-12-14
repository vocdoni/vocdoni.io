import { Link } from '@/components/Link'
import { parseInlineLinks } from '@/lib/inline-links'

/** Renders a locale string whose `[label](href)` parts become links: internal ones localized, external in a new tab. */
export function TextWithLinks({ text }: { text: string }) {
  return (
    <>
      {parseInlineLinks(text).map((segment, index) =>
        segment.type === 'link' ? (
          <Link key={index} href={segment.href} className='text-primary underline underline-offset-4'>
            {segment.text}
          </Link>
        ) : (
          segment.text
        )
      )}
    </>
  )
}

export default TextWithLinks
