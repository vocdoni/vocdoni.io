import { load as loadYaml } from 'js-yaml'
import rehypeHighlight from 'rehype-highlight'
import rehypeSlug from 'rehype-slug'
import rehypeStringify from 'rehype-stringify'
import remarkDirective from 'remark-directive'
import remarkGfm from 'remark-gfm'
import remarkParse from 'remark-parse'
import remarkRehype from 'remark-rehype'
import { unified } from 'unified'
import { SKIP, visit } from 'unist-util-visit'

import { DOCS_GROUP_ORDER, type DocsNav } from '@/components/developers/docs-nav'
import { HEADING_ANCHOR_CLASS, HEADING_ANCHOR_LABEL, HEADING_GROUP_CLASS, PILCROW } from '@/lib/docs/heading-anchor'
import { resolveTokens } from '@/lib/docs/tokens'
import { getLocalizedPath } from '@/lib/localized-path'
import { localeDefault, type Locale } from '@/locales'

export { resolveTokens, tokenMap } from '@/lib/docs/tokens'

// ---------------------------------------------------------------------------
// Pure markdown -> HTML pipeline for the developer docs.
//
// This module is deliberately free of `import.meta.glob` and of Node-only
// modules, so it can be imported from the browser bundle as well: every source
// of markdown (the build-time content glob in lib/docs/markdown.ts, or docs
// fetched at runtime) is passed in as a `DocFileMap`. That is also why
// frontmatter is parsed by `parseFrontmatter` below instead of gray-matter,
// which casts every input through `Buffer.from()` and therefore throws
// `ReferenceError: Buffer is not defined` in a browser. Compilation is sync and
// self-contained; the only client-side behaviour the output relies on is the
// code copy button (a tiny vanilla script in the docs layout) which keys off
// `[data-copy]`.
//
// Authoring conventions (see the docs migration plan):
//  - GitHub admonitions `> [!NOTE|INFO|TIP|WARNING|CAUTION|DANGER|ERROR]`
//  - block container `:::steps` (headings become numbered steps)
//  - `{{TOKEN}}` placeholders resolved from lib/developers.ts
// ---------------------------------------------------------------------------

export const DOCS_BASE = '/developers/docs'
export const OVERVIEW_SLUG = 'overview'
const CONTENT_PREFIX = '/content/developers/docs/'

// `tokenMap` / `resolveTokens` are re-exported from ./tokens above.

// --- Icons (inlined lucide SVGs, matching the React components) -------------

const ICON_PATHS = {
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4"/><path d="M12 8h.01"/>',
  lightbulb:
    '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5"/><path d="M9 18h6"/><path d="M10 22h4"/>',
  triangleAlert:
    '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/>',
  shieldAlert:
    '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
} as const

const svgIcon = (inner: string, className: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="${className}" aria-hidden="true">${inner}</svg>`

// --- Callout (admonition) styling, mirrored from components/developers/Callout.tsx

type CalloutVariant = 'note' | 'tip' | 'warning' | 'danger'

const ADMONITION_VARIANTS: Record<string, CalloutVariant> = {
  NOTE: 'note',
  INFO: 'note',
  TIP: 'tip',
  IMPORTANT: 'tip',
  WARNING: 'warning',
  CAUTION: 'danger',
  DANGER: 'danger',
  ERROR: 'danger',
}

const CALLOUT_BASE = 'my-6 flex gap-3 rounded-xl border p-3.5 text-[13px] leading-5 [&_p]:text-[13px] [&_p]:leading-5'
const CALLOUT_VARIANT_CLASS: Record<CalloutVariant, string> = {
  note: 'border-border/70 bg-muted/40 text-foreground',
  tip: 'border-primary/25 bg-primary/5 text-foreground',
  warning: 'border-warning/30 bg-warning/10 text-foreground',
  danger: 'border-destructive/30 bg-destructive/10 text-foreground',
}
const CALLOUT_ICON: Record<CalloutVariant, string> = {
  note: ICON_PATHS.info,
  tip: ICON_PATHS.lightbulb,
  warning: ICON_PATHS.triangleAlert,
  danger: ICON_PATHS.shieldAlert,
}
const CALLOUT_ICON_COLOR: Record<CalloutVariant, string> = {
  note: 'text-muted-foreground',
  tip: 'text-primary',
  warning: 'text-warning',
  danger: 'text-destructive',
}
const CALLOUT_BODY_CLASS =
  'text-muted-foreground [&_a]:font-medium [&_a]:text-primary [&_a]:underline-offset-4 hover:[&_a]:underline [&_code]:rounded [&_code]:bg-background/70 [&_code]:px-1 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.85em]'

// --- Step styling, mirrored from Steps.tsx ----------------------------------

// Steps render as divs (not ol/li) so Prose's list rules don't fight them.
const STEP_OL = 'my-6 space-y-6'
const STEP_LI = 'relative flex gap-4'
const STEP_BADGE_WRAP = 'flex flex-col items-center'
const STEP_BADGE =
  'z-10 inline-flex size-8 shrink-0 items-center justify-center rounded-full border border-primary/30 bg-primary/10 font-mono text-sm font-semibold text-primary'
const STEP_CONNECTOR = 'mt-1 w-px flex-1 bg-border'
const STEP_CONTENT = 'min-w-0 flex-1 pb-2'
// Compact step title, overriding Prose's h2/h3 styling (important wins over the
// descendant selectors). Mirrors the old <Step> title.
const STEP_HEADING = 'mt-0! mb-2! text-base! font-semibold! tracking-normal!'

const CODE_WRAPPER =
  'relative my-6 min-w-0 max-w-full overflow-hidden rounded-xl border border-border/60 bg-zinc-950 shadow-sm'
// overflow-x-auto makes the <pre> itself the sole horizontal scroller; min-w-0 +
// max-w-full keep it from pushing the page wider than the content column (so on
// mobile a long line scrolls inside the box, never the whole page).
const CODE_PRE = 'min-w-0 max-w-full overflow-x-auto p-4 font-mono text-[13px] leading-6 text-zinc-100'
const CODE_COPY_BTN =
  'press-scale absolute right-3 top-3 inline-flex size-8 items-center justify-center rounded-md border border-white/10 bg-white/5 text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/40'

// --- Tabbed code-group: shares the dark surface tokens above. The outer
// wrapper owns the border/bg; the tab bar sits on its top edge; each panel's
// inner surface is borderless (CODE_TAB_SURFACE) to avoid a double box.
const CODE_TABS_WRAPPER = CODE_WRAPPER
const CODE_TABS_CAPTION =
  'border-b border-white/10 px-4 py-1.5 font-mono text-[11px] uppercase tracking-wide text-white/70'
const CODE_TABS_LIST = 'flex flex-wrap items-stretch gap-1 border-b border-white/10 bg-white/5 px-2 pt-1.5'
const CODE_TAB_BTN =
  'press-scale -mb-px rounded-t-md border-b-2 border-transparent px-3 py-1.5 font-mono text-xs text-white/45 transition-colors hover:text-white/80 aria-selected:border-primary aria-selected:bg-zinc-950 aria-selected:font-semibold aria-selected:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-white/40'
const CODE_TAB_SURFACE = 'relative min-w-0 max-w-full'

// --- Endpoint pill, mirrored from the old Endpoint.tsx (per-method colours) --

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'DELETE', 'PATCH'] as const
type HttpMethod = (typeof HTTP_METHODS)[number]

const ENDPOINT_ROW =
  'my-3 flex items-center gap-3 overflow-x-auto rounded-lg border border-border/60 bg-muted/30 px-3 py-2'
const ENDPOINT_PILL_BASE =
  'inline-flex shrink-0 items-center rounded-md px-2 py-0.5 font-mono text-xs font-semibold uppercase ring-1 ring-inset'
const ENDPOINT_PATH = 'whitespace-nowrap font-mono text-[13px] text-foreground'
const METHOD_STYLES: Record<HttpMethod, string> = {
  GET: 'bg-sky-500/10 text-sky-700 dark:text-sky-300 ring-sky-500/20',
  POST: 'bg-zinc-500/10 text-zinc-600 dark:text-zinc-300 ring-zinc-500/20',
  PUT: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 ring-amber-500/20',
  DELETE: 'bg-red-500/10 text-red-600 dark:text-red-400 ring-red-500/20',
  PATCH: 'bg-violet-500/10 text-violet-700 dark:text-violet-300 ring-violet-500/20',
}

// --- Property table, mirrored from the old PropertyTable.tsx -----------------

// overflow-x-auto (not hidden) so a table wider than the content column scrolls
// inside its own box instead of being clipped; min-w-0 + max-w-full keep the
// wrapper from pushing the page wider, mirroring CODE_PRE.
const TABLE_WRAP = 'my-6 min-w-0 max-w-full overflow-x-auto rounded-xl border border-border/60'
const TABLE = 'w-full border-collapse text-left text-sm'
const TABLE_HEAD_ROW = 'bg-muted/50 text-xs uppercase tracking-wide text-muted-foreground'
const TABLE_TH = 'px-4 py-2.5 font-medium'
const TABLE_BODY_ROW = 'border-t border-border/60 align-top'
const TABLE_TD = 'px-4 py-3 text-muted-foreground'
const TABLE_TD_NAME = 'whitespace-nowrap px-4 py-3'
const TABLE_TD_TYPE = 'whitespace-nowrap px-4 py-3 font-mono text-[13px] text-muted-foreground'
const TABLE_CODE_NAME = 'font-mono text-[13px] text-foreground'
const REQUIRED_PILL =
  'ml-2 rounded bg-destructive/15 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-destructive'

// A field cell may carry the literal marker `(required)`; it renders as the red
// REQUIRED pill (label localized; the marker itself stays an English keyword so
// the raw markdown is explicit for both humans and LLMs).
const REQUIRED_MARKER = /\s*\(required\)\s*/i
const REQUIRED_LABEL: Record<string, string> = {
  en: 'Required',
  es: 'Obligatorio',
  ca: 'Obligatori',
  de: 'Erforderlich',
  el: 'Απαιτείται',
  eu: 'Beharrezkoa',
  fr: 'Requis',
  hi: 'आवश्यक',
  it: 'Obbligatorio',
  pt: 'Obrigatório',
}

// --- Tiny hast helpers ------------------------------------------------------

type HastNode = any

const h = (tagName: string, properties: Record<string, unknown>, children: HastNode[] = []): HastNode => ({
  type: 'element',
  tagName,
  properties,
  children,
})
const t = (value: string): HastNode => ({ type: 'text', value })
const raw = (value: string): HastNode => ({ type: 'raw', value })

const hasClass = (node: HastNode, name: string): boolean => {
  const c = node?.properties?.className
  if (Array.isArray(c)) return c.includes(name)
  if (typeof c === 'string') return c.split(/\s+/).includes(name)
  return false
}

const isWhitespace = (node: HastNode): boolean => node.type === 'text' && /^\s*$/.test(node.value)

const hastText = (node: HastNode): string => {
  if (node.type === 'text') return node.value
  if (node.type === 'raw') return ''
  if (Array.isArray(node.children)) return node.children.map(hastText).join('')
  return ''
}

const findDescendant = (node: HastNode, tagName: string): HastNode | undefined => {
  if (!node.children) return undefined
  for (const child of node.children) {
    if (child.type === 'element' && child.tagName === tagName) return child
    const nested = findDescendant(child, tagName)
    if (nested) return nested
  }
  return undefined
}

// --- remark: map the :::steps / :::code-tabs directives to placeholder divs --

// `remark-directive` claims every `:name` in prose as a text directive, including
// the ones nobody wrote on purpose: `10:00`, `CAN/DGSI 111-1:2024`. Unclaimed
// directives fall through to `mdast-util-to-hast`, whose default handler emits an
// empty `<div>` and drops the source text. Put the literal text back instead.
function directiveAttributes(node: HastNode): string {
  const attributes = node.attributes as Record<string, string | null | undefined> | undefined
  if (!attributes) return ''
  const parts: string[] = []
  for (const [key, value] of Object.entries(attributes)) {
    if (value === null || value === undefined) continue
    if (key === 'id') parts.push(`#${value}`)
    else if (key === 'class')
      parts.push(
        ...value
          .split(/\s+/)
          .filter(Boolean)
          .map((name) => `.${name}`)
      )
    // A valueless attribute parses to '', so write it back bare rather than as `k=""`.
    else if (value === '') parts.push(key)
    // Quote with whichever delimiter the value does not itself contain. A value
    // can only carry `"` by being single-quoted and `'` by being double-quoted,
    // and unquoted rejects both, so no directive can produce a value holding
    // both — the escape below is defensive and currently unreachable.
    else if (value.includes('"') && !value.includes("'")) parts.push(`${key}='${value}'`)
    else parts.push(`${key}="${value.replace(/"/g, '\\"')}"`)
  }
  return parts.length ? `{${parts.join(' ')}}` : ''
}

function unwrapDirective(node: HastNode, index: number, parent: HastNode, marker: string): [typeof SKIP, number] {
  const label: HastNode[] = node.children ?? []
  const replacement: HastNode[] = [t(`${marker}${node.name ?? ''}`)]
  // Bracket literals are built inline rather than through the local `t` helper:
  // the i18next extractor treats a single-quoted argument to any `t` as a key.
  if (label.length) replacement.push({ type: 'text', value: '[' }, ...label, { type: 'text', value: ']' })
  const attributes = directiveAttributes(node)
  if (attributes) replacement.push(t(attributes))
  // A leaf directive occupies a block slot, so its text needs a paragraph to live
  // in; a text directive is already inline and splices in as-is.
  const nodes = marker === '::' ? [{ type: 'paragraph', children: replacement }] : replacement
  parent.children.splice(index, 1, ...nodes)
  // Resume at this index (so a directive nested in the label is repaired too) but
  // SKIP the detached node's own children, which are no longer part of the tree.
  return [SKIP, index]
}

function remarkDocDirectives() {
  return (tree: HastNode) => {
    visit(tree, (node: HastNode, index: number | undefined, parent: HastNode | undefined) => {
      if (node.type === 'textDirective') {
        if (!parent || index === undefined) return
        return unwrapDirective(node, index, parent, ':')
      }
      if (node.type !== 'containerDirective' && node.type !== 'leafDirective') return
      if (node.name === 'steps') {
        const data = node.data || (node.data = {})
        data.hName = 'div'
        data.hProperties = { className: ['steps-root'] }
        return
      }
      if (node.name === 'code-tabs') {
        // Optional title via the directive label: `:::code-tabs[create a process]`.
        // remark-directive emits it as a child paragraph flagged `directiveLabel`.
        let label = ''
        const labelNode = node.children?.find((c: HastNode) => c.data?.directiveLabel)
        if (labelNode) {
          label = hastText(labelNode).trim()
          node.children = node.children.filter((c: HastNode) => c !== labelNode)
        }
        const data = node.data || (node.data = {})
        data.hName = 'div'
        data.hProperties = { className: ['code-tabs-root'], ...(label ? { 'data-tabs-label': label } : {}) }
        return
      }
      // Same reasoning as text directives: an unclaimed `::name` is prose, not markup.
      if (node.type === 'leafDirective' && parent && index !== undefined) {
        return unwrapDirective(node, index, parent, '::')
      }
    })
  }
}

// --- rehype: GitHub admonitions -> Callout markup ---------------------------

function rehypeAdmonitions() {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode, index: number | undefined, parent: HastNode | undefined) => {
      if (node.tagName !== 'blockquote' || !parent || index === undefined) return
      const firstP = node.children.find((c: HastNode) => c.type === 'element' && c.tagName === 'p')
      if (!firstP) return
      const firstText = firstP.children.find((c: HastNode) => c.type === 'text')
      if (!firstText) return

      const match = /^\s*\[!(\w+)\]([^\n]*)\n?([\s\S]*)$/.exec(firstText.value)
      if (!match) return
      const variant = ADMONITION_VARIANTS[match[1].toUpperCase()]
      if (!variant) return

      const title = match[2].trim()
      const remainder = match[3]
      firstText.value = remainder
      // Drop the first paragraph if the marker line was all it held.
      if (firstP.children.every((c: HastNode) => (c.type === 'text' ? c.value === '' : false))) {
        node.children = node.children.filter((c: HastNode) => c !== firstP)
      }

      const innerChildren: HastNode[] = []
      if (title) innerChildren.push(h('p', { className: 'font-semibold text-foreground' }, [t(title)]))
      innerChildren.push(h('div', { className: CALLOUT_BODY_CLASS }, node.children))

      parent.children[index] = h(
        'div',
        { className: `${CALLOUT_BASE} ${CALLOUT_VARIANT_CLASS[variant]} [&_p]:my-0!`, role: 'note' },
        [
          raw(svgIcon(CALLOUT_ICON[variant], `mt-0.5 size-4 shrink-0 ${CALLOUT_ICON_COLOR[variant]}`)),
          h('div', { className: 'min-w-0 space-y-1' }, innerChildren),
        ]
      )
    })
  }
}

// --- rehype: hover-reveal ¶ permalink on section headings -------------------

const ANCHORED_HEADINGS = new Set(['h2', 'h3', 'h4'])

// rehype-slug gives every heading an id (so deep links to any subsection work);
// this appends a ¶ permalink to h2/h3/h4 that stays hidden until the heading is
// hovered or the link is focused. Runs after rehypeSteps so numbered step
// titles (STEP_HEADING) are skipped - they are not standalone sections.
function rehypeMainSectionAnchors() {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode) => {
      if (!ANCHORED_HEADINGS.has(node.tagName as string)) return
      if (node.properties?.className === STEP_HEADING) return
      const id = node.properties?.id
      if (!id) return
      node.properties.className = [node.properties.className, HEADING_GROUP_CLASS].filter(Boolean).join(' ')
      node.children.push(
        h('a', { href: `#${id}`, className: HEADING_ANCHOR_CLASS, ariaLabel: HEADING_ANCHOR_LABEL }, [
          h('span', { ariaHidden: 'true' }, [t(PILCROW)]),
        ])
      )
    })
  }
}

// --- rehype: :::steps -> numbered steps -------------------------------------

function rehypeSteps() {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode, index: number | undefined, parent: HastNode | undefined) => {
      if (!hasClass(node, 'steps-root') || !parent || index === undefined) return
      const children: HastNode[] = node.children.filter((c: HastNode) => !isWhitespace(c))

      const preamble: HastNode[] = []
      const groups: { heading: HastNode; body: HastNode[] }[] = []
      for (const child of children) {
        if (child.type === 'element' && /^h[1-6]$/.test(child.tagName)) {
          groups.push({ heading: child, body: [] })
        } else if (groups.length) {
          groups[groups.length - 1].body.push(child)
        } else {
          preamble.push(child)
        }
      }

      if (!groups.length) {
        // Nothing to number - unwrap the content as-is.
        parent.children.splice(index, 1, ...children)
        return [SKIP, index]
      }

      const items = groups.map((group, i) => {
        // Override Prose's heading styling so the step title stays compact.
        group.heading.properties = group.heading.properties || {}
        group.heading.properties.className = STEP_HEADING
        return h('div', { className: STEP_LI, role: 'listitem' }, [
          h(
            'div',
            { className: STEP_BADGE_WRAP },
            [
              h('span', { className: STEP_BADGE }, [t(String(i + 1))]),
              i < groups.length - 1 ? h('span', { className: STEP_CONNECTOR, 'aria-hidden': 'true' }, []) : null,
            ].filter(Boolean) as HastNode[]
          ),
          h('div', { className: STEP_CONTENT }, [group.heading, ...group.body]),
        ])
      })

      const replacement = [...preamble, h('div', { className: STEP_OL, role: 'list' }, items)]
      parent.children.splice(index, 1, ...replacement)
      return [SKIP, index + replacement.length]
    })
  }
}

// --- rehype: endpoint lists -> method-pill rows -----------------------------

// A list item is an endpoint when it is `**METHOD** \`/path\`` -> a <strong>
// holding an HTTP method plus a <code> holding the path.
function endpointFromItem(li: HastNode): { method: HttpMethod; path: string } | null {
  const strong = findDescendant(li, 'strong')
  const code = findDescendant(li, 'code')
  if (!strong || !code) return null
  const method = hastText(strong).trim().toUpperCase()
  if (!HTTP_METHODS.includes(method as HttpMethod)) return null
  return { method: method as HttpMethod, path: hastText(code).trim() }
}

function rehypeEndpoints() {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode, index: number | undefined, parent: HastNode | undefined) => {
      if (node.tagName !== 'ul' || !parent || index === undefined) return
      const items: HastNode[] = node.children.filter((c: HastNode) => c.type === 'element' && c.tagName === 'li')
      if (!items.length) return
      const endpoints = items.map(endpointFromItem)
      if (endpoints.some((e) => e === null)) return // only convert pure endpoint lists

      const rows = endpoints.map((e) =>
        h('div', { className: ENDPOINT_ROW }, [
          h('span', { className: `${ENDPOINT_PILL_BASE} ${METHOD_STYLES[e!.method]}` }, [t(e!.method)]),
          h('span', { className: ENDPOINT_PATH }, [t(e!.path)]),
        ])
      )
      parent.children.splice(index, 1, ...rows)
      return [SKIP, index + rows.length]
    })
  }
}

// --- rehype: style GFM tables like the old PropertyTable --------------------

function rehypeTables(requiredLabel: string) {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode, index: number | undefined, parent: HastNode | undefined) => {
      if (node.tagName !== 'table' || !parent || index === undefined) return
      if (hasClass(parent, 'table-wrap')) return

      node.properties = { ...(node.properties || {}), className: TABLE }

      visit(node, 'element', (el: HastNode) => {
        if (el.tagName === 'thead') {
          visit(el, 'element', (h2: HastNode) => {
            if (h2.tagName === 'tr') h2.properties = { ...(h2.properties || {}), className: TABLE_HEAD_ROW }
            if (h2.tagName === 'th') h2.properties = { ...(h2.properties || {}), className: TABLE_TH }
          })
        }
        if (el.tagName === 'tbody') {
          for (const row of el.children) {
            if (row.type !== 'element' || row.tagName !== 'tr') continue
            row.properties = { ...(row.properties || {}), className: TABLE_BODY_ROW }
            const cells = row.children.filter((c: HastNode) => c.type === 'element' && c.tagName === 'td')
            cells.forEach((td: HastNode, col: number) => {
              if (col === 0) {
                td.properties = { ...(td.properties || {}), className: TABLE_TD_NAME }
                const code = findDescendant(td, 'code')
                if (code) code.properties = { ...(code.properties || {}), className: TABLE_CODE_NAME }
                // `(required)` marker -> red REQUIRED pill next to the field name.
                if (REQUIRED_MARKER.test(hastText(td))) {
                  visit(td, 'text', (textNode: HastNode) => {
                    textNode.value = textNode.value.replace(REQUIRED_MARKER, '')
                  })
                  td.children.push(h('span', { className: REQUIRED_PILL }, [t(requiredLabel)]))
                }
              } else if (col === 1) {
                td.properties = { ...(td.properties || {}), className: TABLE_TD_TYPE }
              } else {
                td.properties = { ...(td.properties || {}), className: TABLE_TD }
              }
            })
          }
        }
      })

      parent.children[index] = h('div', { className: `table-wrap ${TABLE_WRAP}` }, [node])
      return [SKIP, index]
    })
  }
}

// --- rehype: :::code-tabs -> WAI-ARIA tabbed code group ---------------------

// Language class (`language-xxx`) -> human tab label. Labels are technical
// proper nouns, so they stay out of i18n (like the code identifiers themselves).
export const TAB_LABELS: Record<string, string> = {
  bash: 'cURL',
  sh: 'cURL',
  shell: 'cURL',
  curl: 'cURL',
  // Package-manager pseudo-languages: highlighted as bash (see rehypeHighlight
  // aliases below) but kept as distinct `language-*` classes so tabs sharing the
  // shell syntax don't collide on `data-code-tab`.
  npm: 'npm',
  pnpm: 'pnpm',
  yarn: 'Yarn',
  bun: 'Bun',
  csharp: 'C#',
  cs: 'C#',
  python: 'Python',
  py: 'Python',
  json: 'JSON',
  jsonc: 'JSON',
  ts: 'TypeScript',
  typescript: 'TypeScript',
  js: 'JavaScript',
  javascript: 'JavaScript',
}

const preLanguage = (pre: HastNode): string => {
  const code = pre.children?.find((c: HastNode) => c.type === 'element' && c.tagName === 'code')
  const cls = code?.properties?.className
  const arr = Array.isArray(cls) ? cls : typeof cls === 'string' ? cls.split(/\s+/) : []
  const lang = arr.find((c: string) => typeof c === 'string' && c.startsWith('language-'))
  return lang ? lang.slice('language-'.length) : ''
}

function rehypeCodeTabs() {
  return (tree: HastNode) => {
    let group = 0 // per-compile counter -> stable ids, no Date/random
    visit(tree, 'element', (node: HastNode) => {
      if (!hasClass(node, 'code-tabs-root')) return
      const label = typeof node.properties?.['data-tabs-label'] === 'string' ? node.properties['data-tabs-label'] : ''
      const panes: HastNode[] = node.children.filter((c: HastNode) => c.type === 'element' && c.tagName === 'pre')

      // Fewer than two languages: not a tab group. Unwrap so rehypeCodeSurface
      // renders the bare code block(s) normally.
      if (panes.length < 2) {
        node.tagName = 'div'
        node.properties = {}
        node.children = panes
        return
      }

      const gid = group++
      const tabs: HastNode[] = []
      const panels: HastNode[] = []
      panes.forEach((pre: HastNode, i: number) => {
        const lang = preLanguage(pre)
        const key = lang.toLowerCase()
        const tabLabel = TAB_LABELS[key] || lang || `Tab ${i + 1}`
        const tabId = `tab-${gid}-${i}`
        const panelId = `panel-${gid}-${i}`
        const active = i === 0

        tabs.push(
          h(
            'button',
            {
              type: 'button',
              role: 'tab',
              id: tabId,
              className: CODE_TAB_BTN,
              'aria-selected': active ? 'true' : 'false',
              'aria-controls': panelId,
              'data-code-tab': key,
              tabIndex: active ? 0 : -1,
            },
            [t(tabLabel)]
          )
        )

        // Mark the inner surface `code-surface-inner` so rehypeCodeSurface skips
        // it; replicate its copy button so each panel keeps copy-to-clipboard.
        pre.properties = pre.properties || {}
        pre.properties.className = CODE_PRE
        const copyBtn = h(
          'button',
          { type: 'button', className: CODE_COPY_BTN, 'data-copy': '', 'aria-label': 'Copy' },
          [raw(svgIcon(ICON_PATHS.copy, 'size-4'))]
        )
        panels.push(
          h('div', { role: 'tabpanel', id: panelId, 'aria-labelledby': tabId, tabIndex: 0, className: 'min-w-0' }, [
            h('div', { className: `code-surface-inner ${CODE_TAB_SURFACE}` }, [copyBtn, pre]),
          ])
        )
      })

      const children: HastNode[] = []
      if (label) children.push(h('div', { className: CODE_TABS_CAPTION }, [t(label)]))
      // Tab bar starts hidden: with JS off, users see the stacked panels below
      // and never a dead, non-functional tab bar.
      children.push(h('div', { role: 'tablist', className: CODE_TABS_LIST, hidden: true }, tabs))
      children.push(...panels)

      node.tagName = 'div'
      node.properties = { className: ['code-tabs', ...CODE_TABS_WRAPPER.split(' ')] }
      node.children = children
    })
  }
}

// --- rehype: dark code surface + copy button --------------------------------

function rehypeCodeSurface() {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode, index: number | undefined, parent: HastNode | undefined) => {
      if (node.tagName !== 'pre' || !parent || index === undefined) return
      if (hasClass(parent, 'code-surface-inner')) return
      node.properties = node.properties || {}
      node.properties.className = CODE_PRE
      const button = h('button', { type: 'button', className: CODE_COPY_BTN, 'data-copy': '', 'aria-label': 'Copy' }, [
        raw(svgIcon(ICON_PATHS.copy, 'size-4')),
      ])
      parent.children[index] = h('div', { className: `code-surface-inner ${CODE_WRAPPER}` }, [button, node])
      return [SKIP, index]
    })
  }
}

// --- rehype: localize internal links ----------------------------------------

function rehypeLocalizeLinks(locale: Locale) {
  return (tree: HastNode) => {
    visit(tree, 'element', (node: HastNode) => {
      if (node.tagName !== 'a') return
      const href = node.properties?.href
      if (typeof href !== 'string' || !href.startsWith('/')) return
      node.properties.href = getLocalizedPath(href, locale)
    })
  }
}

// --- rehype: neutralise author-supplied raw HTML + unsafe URLs --------------
//
// The pipeline enables `allowDangerousHtml` so our own plugins can emit trusted
// SVG icons (see `raw()`). That same passthrough would otherwise render any
// literal HTML an editor types into a post/doc body verbatim - a persistent XSS
// vector, since blog/author content is authored through Keystatic. This plugin
// runs right after remark-rehype and *before* our plugins inject their trusted
// SVGs, so at this point every `raw` node is author-supplied source HTML. We
// turn those into inert text and drop dangerous link/media URL schemes. Markdown
// can only produce dangerous markup via raw HTML or `javascript:`-style URLs, so
// handling both fully closes the injection surface (no sanitiser schema needed).

const DANGEROUS_URL_SCHEME = /^(?:javascript|vbscript|data|file):/i
const SAFE_DATA_URL = /^data:image\//i

const isDangerousUrl = (value: unknown): boolean => {
  if (typeof value !== 'string') return false
  const cleaned = value.replace(/[^\x21-\x7e]/g, '')
  return DANGEROUS_URL_SCHEME.test(cleaned) && !SAFE_DATA_URL.test(cleaned)
}

function rehypeSanitizeSource() {
  return (tree: HastNode) => {
    // Escape literal source HTML to visible text: `<script>` becomes inert and
    // `<placeholder>` tokens survive as-is instead of being dropped.
    visit(tree, (node: HastNode) => {
      if (node.type === 'raw') node.type = 'text'
    })
    // Strip javascript:/vbscript:/etc. from links and media sources.
    visit(tree, 'element', (node: HastNode) => {
      const props = node.properties
      if (!props) return
      if (node.tagName === 'a' && isDangerousUrl(props.href)) delete props.href
      if (isDangerousUrl(props.src)) delete props.src
    })
  }
}

// --- compile ----------------------------------------------------------------

export interface CompileOptions {
  locale?: Locale
  tokens?: Record<string, string>
}

// Compiles a markdown body (frontmatter already stripped) to an HTML string.
export function compile(markdown: string, options: CompileOptions = {}): string {
  const locale = options.locale ?? localeDefault
  const requiredLabel = REQUIRED_LABEL[locale] ?? REQUIRED_LABEL[localeDefault]
  const resolved = resolveTokens(markdown, options.tokens)
  const file = unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkDirective)
    .use(remarkDocDirectives)
    .use(remarkRehype, { allowDangerousHtml: true })
    .use(rehypeSanitizeSource)
    .use(rehypeSlug)
    .use(rehypeAdmonitions)
    .use(rehypeSteps)
    .use(rehypeMainSectionAnchors)
    .use(rehypeEndpoints)
    .use(rehypeTables, requiredLabel)
    // Build-time syntax highlighting: tokenises fenced code into hljs spans
    // (styled in layouts/style.css). Sync, so the .processSync() chain stays
    // sync. Must run while `<pre><code class="language-x">` is intact, i.e.
    // before the code blocks are restructured into tabs/surfaces below.
    .use(rehypeHighlight, {
      detect: false,
      ignoreMissing: true,
      aliases: { json: ['jsonc'], bash: ['npm', 'pnpm', 'yarn', 'bun'] },
    })
    .use(rehypeCodeTabs)
    .use(rehypeCodeSurface)
    .use(rehypeLocalizeLinks, locale)
    .use(rehypeStringify, { allowDangerousHtml: true })
    .processSync(resolved)
  return String(file)
}

// --- Content files ----------------------------------------------------------

// A "reference" / "where to go next" navigation card. Defined in frontmatter
// (not the body) so it stays out of the LLM-facing markdown and can carry an
// icon. Rendered by components/developers/DocReference.tsx.
export interface DocReferenceItem {
  title: string
  description?: string
  href: string
  icon?: string
  external: boolean
}
export interface DocReference {
  title: string
  columns: 2 | 3
  items: DocReferenceItem[]
}

// --- Frontmatter ------------------------------------------------------------

// Browser-safe replacement for `gray-matter`, which cannot run here: it casts
// every input through `Buffer.from()` (lib/utils.js `toBuffer`), a Node global
// that does not exist in a browser and that Vite does not polyfill. js-yaml is
// pure JS and `load()` matches the safe schema gray-matter itself used.
//
// The delimiter handling mirrors gray-matter for the shapes this repo authors
// (see also `stripFrontmatter` in lib/docs/tokens.ts, which strips the same
// block from the raw `.md` served to LLMs): an opening `---` on the first line,
// a closing `\n---`, CRLF tolerated, and a BOM stripped up front.

const FRONTMATTER_OPEN = '---'
const FRONTMATTER_CLOSE = '\n---'

export interface ParsedFrontmatter {
  data: Record<string, unknown>
  content: string
}

export function parseFrontmatter(source: string): ParsedFrontmatter {
  const str = source.replace(/^﻿/, '')
  if (!str.startsWith(FRONTMATTER_OPEN)) return { data: {}, content: str }
  // `----` (or longer) is a horizontal rule, not an opening delimiter.
  if (str.charAt(FRONTMATTER_OPEN.length) === '-') return { data: {}, content: str }

  let rest = str.slice(FRONTMATTER_OPEN.length)

  // An explicit language tag right after the delimiter (`---yaml`). Unused in
  // this repo, but recognised so such a file is not parsed as YAML body text.
  const languageRaw = rest.slice(0, rest.search(/\r?\n/))
  if (languageRaw.trim()) rest = rest.slice(languageRaw.length)

  const closeIndex = rest.indexOf(FRONTMATTER_CLOSE)
  // No closing delimiter: the whole remainder is the block and there is no body.
  const block = closeIndex === -1 ? rest : rest.slice(0, closeIndex)
  let content = closeIndex === -1 ? '' : rest.slice(closeIndex + FRONTMATTER_CLOSE.length)
  if (content.startsWith('\r')) content = content.slice(1)
  if (content.startsWith('\n')) content = content.slice(1)

  // A block holding nothing but comments carries no data.
  if (block.replace(/^\s*#[^\n]+/gm, '').trim() === '') return { data: {}, content }

  let parsed: unknown
  try {
    parsed = loadYaml(block)
  } catch {
    // Malformed YAML must not take the page down: the body still renders, the
    // caller just falls back to its defaults (title = slug, no nav group).
    return { data: {}, content }
  }

  // Scalar or sequence frontmatter has no fields to read; treat it as empty
  // rather than handing callers something they would index into.
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { data: {}, content }
  return { data: parsed as Record<string, unknown>, content }
}

export interface DocFrontmatter {
  title: string
  lead?: string
  description?: string
  group?: string
  order?: number
  reference?: DocReference
  // Name of the agent skill relevant to this page. When set, DocPage renders an
  // "Agent skill" button linking to the skills marketplace (DEVELOPERS_SKILLS_URL).
  skill?: string
  // <title> and meta description for the requested locale, from the English file's `seo` map.
  seo?: DocSeo
}

export interface DocSeo {
  title: string
  description: string
}

// `seo` maps a locale to its copy; a locale without its own takes English.
function parseSeo(value: unknown, locale: Locale): DocSeo | undefined {
  if (!value || typeof value !== 'object') return undefined
  const map = value as Record<string, Partial<DocSeo> | undefined>
  const seo = map[locale] ?? map[localeDefault]
  if (typeof seo?.title !== 'string' || typeof seo.description !== 'string') return undefined
  return { title: seo.title, description: seo.description }
}

function parseReference(value: unknown, tokens?: Record<string, string>): DocReference | undefined {
  if (!value || typeof value !== 'object') return undefined
  const r = value as Record<string, unknown>
  if (typeof r.title !== 'string' || !Array.isArray(r.items)) return undefined

  const items: DocReferenceItem[] = []
  for (const entry of r.items) {
    if (!entry || typeof entry !== 'object') continue
    const it = entry as Record<string, unknown>
    if (typeof it.title !== 'string' || typeof it.href !== 'string') continue
    const href = resolveTokens(it.href, tokens)
    items.push({
      title: it.title,
      description: typeof it.description === 'string' ? it.description : undefined,
      href,
      icon: typeof it.icon === 'string' ? it.icon : undefined,
      external: it.external === true || /^https?:/.test(href),
    })
  }
  if (!items.length) return undefined
  return { title: r.title, columns: r.columns === 3 ? 3 : 2, items }
}

export interface LoadedDoc {
  slug: string
  locale: Locale
  usedLocale: Locale
  frontmatter: DocFrontmatter
  html: string
  rawHref: string
}

// Raw markdown sources keyed by content path, e.g.
// `/content/developers/docs/en/quickstart.md`. The build-time glob lives in
// lib/docs/markdown.ts; a runtime fetcher can build the same shape.
export type DocFileMap = Record<string, string>

const parseKey = (key: string): { locale: string; slug: string } | null => {
  if (!key.startsWith(CONTENT_PREFIX)) return null
  const rest = key.slice(CONTENT_PREFIX.length).replace(/\.md$/, '')
  const [locale, ...slugParts] = rest.split('/')
  if (!locale || !slugParts.length) return null
  return { locale, slug: slugParts.join('/') }
}

// locale -> slug -> raw source
function indexFiles(files: DocFileMap): Map<string, Map<string, string>> {
  const byLocale = new Map<string, Map<string, string>>()
  for (const [key, source] of Object.entries(files)) {
    const parsed = parseKey(key)
    if (!parsed) continue
    if (!byLocale.has(parsed.locale)) byLocale.set(parsed.locale, new Map())
    byLocale.get(parsed.locale)!.set(parsed.slug, source)
  }
  return byLocale
}

// Slugs available for routing/nav, taken from the canonical English folder and
// excluding the overview (which is served by the docs index route).
export function allDocSlugs(files: DocFileMap): string[] {
  const byLocale = indexFiles(files)
  const en = byLocale.get(localeDefault)
  if (!en) return []
  return Array.from(en.keys())
    .filter((slug) => slug !== OVERVIEW_SLUG)
    .sort()
}

export interface LoadDocOptions {
  // Token values for this load; the default map (production) when omitted.
  tokens?: Record<string, string>
}

// Loads one doc for a locale, falling back to English when the localized file
// is missing. Returns null when neither exists.
export function loadDoc(
  slug: string,
  locale: Locale,
  files: DocFileMap,
  options: LoadDocOptions = {}
): LoadedDoc | null {
  const byLocale = indexFiles(files)
  const localized = byLocale.get(locale)?.get(slug)
  const usedLocale: Locale = localized !== undefined ? locale : localeDefault
  const canonical = byLocale.get(localeDefault)?.get(slug)
  const source = localized ?? canonical
  if (source === undefined) return null

  const { data, content } = parseFrontmatter(source)
  const frontmatter: DocFrontmatter = {
    title: typeof data.title === 'string' ? data.title : slug,
    lead: typeof data.lead === 'string' ? data.lead : undefined,
    description: typeof data.description === 'string' ? data.description : undefined,
    group: typeof data.group === 'string' ? data.group : undefined,
    order: typeof data.order === 'number' ? data.order : undefined,
    reference: parseReference(data.reference, options.tokens),
    skill: typeof data.skill === 'string' ? data.skill : undefined,
    seo: parseSeo(source === canonical ? data.seo : parseFrontmatter(canonical ?? '').data.seo, locale),
  }

  return {
    slug,
    locale,
    usedLocale,
    frontmatter,
    html: compile(content, { locale, tokens: options.tokens }),
    // Mirror the page route: /<locale>/developers/docs/<slug>.md (overview at
    // /<locale>/developers/docs.md). Emitted per-locale by the build plugin, so
    // we use the requested locale even on en-fallback pages.
    rawHref: rawHrefFor(locale, slug),
  }
}

// Raw-markdown URL that mirrors the rendered page route + `.md`.
export function rawHrefFor(locale: string, slug: string): string {
  return slug === OVERVIEW_SLUG ? `/${locale}/developers/docs.md` : `/${locale}/developers/docs/${slug}.md`
}

export interface DocMeta {
  slug: string
  group: string
  order: number
  titles: Record<string, string>
}

// Frontmatter-only metadata for every slug across locales, used to build the
// navigation. Group/order come from the canonical English file.
export function listDocsMeta(files: DocFileMap): DocMeta[] {
  const byLocale = indexFiles(files)
  const en = byLocale.get(localeDefault)
  if (!en) return []

  const metas: DocMeta[] = []
  for (const slug of en.keys()) {
    const titles: Record<string, string> = {}
    let group = ''
    let order = 0
    for (const [locale, slugMap] of byLocale.entries()) {
      const source = slugMap.get(slug)
      if (source === undefined) continue
      const { data } = parseFrontmatter(source)
      if (typeof data.title === 'string') titles[locale] = data.title
      if (locale === localeDefault) {
        group = typeof data.group === 'string' ? data.group : ''
        order = typeof data.order === 'number' ? data.order : 0
      }
    }
    metas.push({ slug, group, order, titles })
  }
  return metas
}

// --- Navigation -------------------------------------------------------------

const hrefFor = (slug: string) => (slug === OVERVIEW_SLUG ? DOCS_BASE : `${DOCS_BASE}/${slug}`)

const labelFor = (meta: DocMeta, locale: Locale) => meta.titles[locale] || meta.titles[localeDefault] || meta.slug

// Builds the grouped navigation for a locale from the doc frontmatter:
// groups follow DOCS_GROUP_ORDER, items are sorted by `order`, labels come from
// the per-locale frontmatter title (en fallback).
export function buildDocsNav(locale: Locale, metas: DocMeta[]): DocsNav {
  const nav: DocsNav = []
  for (const groupId of DOCS_GROUP_ORDER) {
    const items = metas
      .filter((meta) => meta.group === groupId)
      .sort((a, b) => a.order - b.order)
      .map((meta) => ({ slug: meta.slug, href: hrefFor(meta.slug), label: labelFor(meta, locale) }))
    if (items.length) nav.push({ id: groupId, items })
  }
  return nav
}
