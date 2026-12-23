import { load } from 'js-yaml'

// `changelog/<version or date>/<slug>.md`; unreleased/ and anything else is left out of the page.
const ENTRY_RE = /^changelog\/(v?\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?|\d{4}-\d{2}-\d{2})\/([^/]+)\.md$/

const HEAD = `---
title: Changelog
lead: What changed for integrators in each version of the Vocdoni API, newest first.
group: integrator_platform
order: 90
seo:
  en:
    title: API changelog | Vocdoni
    description: What changed for integrators in each version of the Vocdoni API, newest first, with breaking changes marked.
---
`

function parse(source) {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(source)
  const data = match ? load(match[1]) : null
  return { data: data && typeof data === 'object' ? data : {}, body: (match ? match[2] : source).trim() }
}

// YAML reads an unquoted 2026-12-23 as a Date.
const day = (value) => (value instanceof Date ? value.toISOString().slice(0, 10) : '')

/** The changelog page as one docs markdown file, newest version first, breaking changes first in each. */
export function changelogDoc(files) {
  const versions = new Map()
  for (const [path, source] of Object.entries(files)) {
    const match = ENTRY_RE.exec(path)
    if (!match) continue
    const [, name, slug] = match
    if (!versions.has(name)) versions.set(name, { name, date: '', entries: [] })
    const version = versions.get(name)
    const { data, body } = parse(source)
    if (slug === 'index') version.date = day(data.date)
    else version.entries.push({ title: String(data.title ?? slug), breaking: data.breaking === true, body })
  }

  const sections = [...versions.values()]
    .filter((version) => version.entries.length > 0)
    .sort((a, b) => b.date.localeCompare(a.date) || b.name.localeCompare(a.name, 'en', { numeric: true }))
    .map(({ name, date, entries }) => {
      const parts = entries
        .sort((a, b) => Number(b.breaking) - Number(a.breaking) || a.title.localeCompare(b.title))
        .map((e) => `### ${e.title}\n\n${e.breaking ? '**Breaking change.**\n\n' : ''}${e.body}`)
      const dated = date && date !== name ? [`*${date}*`] : []
      return [`## ${name}`, ...dated, ...parts].join('\n\n')
    })

  return `${HEAD}\n${sections.length > 0 ? sections.join('\n\n') : 'No version has been published yet.'}\n`
}
