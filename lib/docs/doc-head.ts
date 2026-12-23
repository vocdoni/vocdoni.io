import type { DocFrontmatter } from '@/lib/docs/pipeline'

// Title and description of a docs page: its `seo` copy, else built from the title and lead.

const frontmatter = (pageContext: Vike.PageContextServer) =>
  (pageContext as { data?: { doc?: { frontmatter?: DocFrontmatter } } }).data?.doc?.frontmatter

export function docTitle(pageContext: Vike.PageContextServer): string {
  const fm = frontmatter(pageContext)
  return fm?.seo?.title ?? (fm?.title ? `${fm.title} | Vocdoni` : 'Vocdoni')
}

export function docDescription(pageContext: Vike.PageContextServer): string {
  const fm = frontmatter(pageContext)
  return fm?.seo?.description ?? fm?.description ?? fm?.lead ?? ''
}
