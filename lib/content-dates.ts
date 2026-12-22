// Maintain: bump `modified` when the page's text or its locale keys change.
// Source: dates derived from git history (first commit that added the page directory = published;
// last commit that changed its pages/ directory or its own locale keys = modified).

export interface ContentDates {
  published: string
  modified: string
}

export const learnDates: Readonly<Record<string, ContentDates>> = {
  'anonymous-voting-explained': { published: '2026-06-09', modified: '2026-08-26' },
  'blockchain-voting-myths-vs-reality': { published: '2026-06-09', modified: '2026-08-26' },
  'gdpr-requirements-for-digital-voting': { published: '2026-06-09', modified: '2026-08-26' },
  'how-secure-online-voting-works': { published: '2026-06-09', modified: '2026-08-26' },
  'how-to-prevent-election-fraud-online': { published: '2026-06-09', modified: '2026-08-26' },
  'how-to-run-a-legally-valid-agm-online': { published: '2026-06-09', modified: '2026-08-26' },
  'quorum-meaning-for-online-voting': { published: '2026-08-26', modified: '2026-12-14' },
  'simple-absolute-and-qualified-majority': { published: '2026-12-14', modified: '2026-12-14' },
  'verifiable-voting-explained': { published: '2026-06-09', modified: '2026-08-26' },
}

export const caseStudyDates: Readonly<Record<string, ContentDates>> = {
  bellpuig: { published: '2026-06-09', modified: '2026-09-02' },
  coib: { published: '2026-06-09', modified: '2026-09-10' },
  'esquerra-republicana': { published: '2026-06-09', modified: '2026-06-09' },
  'new-belarus': { published: '2026-06-09', modified: '2026-06-09' },
  'omnium-cultural': { published: '2026-06-09', modified: '2026-06-09' },
}

/**
 * Returns the curated published/modified dates for a learn guide or case study page,
 * or undefined for any other route (including the hub pages /learn and /case-studies).
 * Never falls back to build time.
 */
export function getContentDates(urlLogical: string): ContentDates | undefined {
  if (urlLogical.startsWith('/learn/')) {
    const slug = urlLogical.slice('/learn/'.length)
    return slug ? learnDates[slug] : undefined
  }
  if (urlLogical.startsWith('/case-studies/')) {
    const slug = urlLogical.slice('/case-studies/'.length)
    return slug ? caseStudyDates[slug] : undefined
  }
  return undefined
}
