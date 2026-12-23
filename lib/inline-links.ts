/**
 * Markdown-style links (`[label](href)`) inside plain locale strings, the one rich-text form the
 * article and FAQ copy allows. Anything else stays literal text.
 */
export type InlineSegment = { type: 'text'; text: string } | { type: 'link'; text: string; href: string }

const INLINE_LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g

export function parseInlineLinks(text: string): InlineSegment[] {
  const segments: InlineSegment[] = []
  let last = 0
  for (const match of text.matchAll(INLINE_LINK)) {
    const index = match.index ?? 0
    if (index > last) segments.push({ type: 'text', text: text.slice(last, index) })
    segments.push({ type: 'link', text: match[1], href: match[2] })
    last = index + match[0].length
  }
  if (last < text.length) segments.push({ type: 'text', text: text.slice(last) })
  return segments
}

/** The same string with each link reduced to its label, for structured data and other plain-text output. */
export function stripInlineLinks(text: string): string {
  return text.replace(INLINE_LINK, '$1')
}
