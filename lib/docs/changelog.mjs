import { load } from 'js-yaml'

// The README is no entry.
const ENTRY_RE = /^changelog\/([a-z0-9]+(?:-[a-z0-9]+)*)\.md$/
const API_RE = /^v\d+\.\d+\.\d+$/

const HEAD = `---
title: Changelog
lead: What changed for integrators in the Vocdoni API and its SDK, newest first.
group: integrator_platform
order: 90
seo:
  en:
    title: API changelog | Vocdoni
    description: What changed for integrators in the Vocdoni API and its SDK, newest first, with breaking changes marked.
---
`

function parse(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source)
  const data = match ? load(match[1]) : null
  return { data: data && typeof data === 'object' ? data : {}, body: (match ? match[2] : source).trim() }
}

const longDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' })

/** "January 12, 2027 · API v4.1.0", without the version while saas-backend has none. */
function heading({ date, message }) {
  const api = message.replace(/^API /, '')
  return [longDate.format(new Date(date)), ...(API_RE.test(api) ? [`API ${api}`] : [])].join(' · ')
}

/**
 * The changelog page as one docs markdown file: each entry under the first tag that has it, newest tag first, breaking
 * changes first in each. Entries without a tag come on top, under `apiVersion` or, without one, as the next version's.
 */
export function changelogDoc(files, tags = [], apiVersion = null) {
  const left = new Map()
  for (const [path, source] of Object.entries(files)) {
    const slug = ENTRY_RE.exec(path)?.[1]
    if (!slug) continue
    const { data, body } = parse(source)
    left.set(path, { title: String(data.title ?? slug), breaking: data.breaking === true, body })
  }

  const groups = []
  for (const tag of tags) {
    const entries = tag.files.filter((file) => left.has(file)).map((file) => left.get(file))
    for (const file of tag.files) left.delete(file)
    groups.unshift({ title: heading(tag), entries })
  }
  const next = API_RE.test(apiVersion ?? '') ? `API ${apiVersion}` : 'Next version'
  groups.unshift({ title: next, entries: [...left.values()] })

  const sections = groups
    .filter(({ entries }) => entries.length > 0)
    .map(({ title, entries }) => {
      const parts = entries
        .sort((a, b) => Number(b.breaking) - Number(a.breaking) || a.title.localeCompare(b.title))
        .map((e) => `### ${e.title}\n\n${e.breaking ? '**Breaking change.**\n\n' : ''}${e.body}`)
      return [`## ${title}`, ...parts].join('\n\n')
    })

  return `${HEAD}\n${sections.length > 0 ? sections.join('\n\n') : 'No version has been published yet.'}\n`
}
