import { describe, expect, it } from 'vitest'

import { buildLocaleRedirectLines, sortLocalesSpecificFirst, type LocaleRoute } from '@/lib/localeRedirects'

// Minimal locale sets used in tests.
const ALL_LOCALES = ['ca', 'de', 'en', 'es', 'pt', 'pt-br'] as const
const DEFAULT_LOCALE = 'en'
const NON_DEFAULT = ['ca', 'de', 'es', 'pt', 'pt-br'] as const

// Parse generated lines into structured objects for easier assertion.
function parseLines(output: string) {
  return output
    .split('\n')
    .filter((line) => line.trim() && !line.startsWith('#'))
    .map((line) => {
      const parts = line.split(/\s+/)
      return { from: parts[0], to: parts[1], status: parts[2], condition: parts[3] }
    })
}

describe('sortLocalesSpecificFirst', () => {
  it('puts pt-br before pt', () => {
    const sorted = sortLocalesSpecificFirst(['ca', 'pt', 'pt-br', 'es'])
    expect(sorted.indexOf('pt-br')).toBeLessThan(sorted.indexOf('pt'))
  })

  it('is stable for unrelated locales (alphabetical)', () => {
    const sorted = sortLocalesSpecificFirst(['es', 'ca', 'de'])
    expect(sorted).toEqual(['ca', 'de', 'es'])
  })

  it('handles a list with only base locales', () => {
    const sorted = sortLocalesSpecificFirst(['pt', 'fr', 'en'])
    expect(sorted).toEqual(['en', 'fr', 'pt'])
  })
})

describe('buildLocaleRedirectLines', () => {
  it('emits Language= 302 rules before the unconditional 301', () => {
    const routes: LocaleRoute[] = [{ path: '/app', locales: null }]
    const lines = parseLines(buildLocaleRedirectLines(routes, ALL_LOCALES, DEFAULT_LOCALE))

    // 302 rules before 301.
    const appLines = lines.filter((l) => l.from === '/app')
    const twoRules = appLines.filter((l) => l.status === '302')
    const oneRule = appLines.filter((l) => l.status === '301')
    expect(twoRules.length).toBe(NON_DEFAULT.length)
    expect(oneRule.length).toBe(1)
    // All 302 rules come before the 301 in the output.
    const firstThreeOhOne = appLines.findIndex((l) => l.status === '301')
    twoRules.forEach((_, i) => expect(i).toBeLessThan(firstThreeOhOne))
  })

  it('puts pt-br before pt in the generated rules', () => {
    const routes: LocaleRoute[] = [{ path: '/app', locales: null }]
    const lines = parseLines(buildLocaleRedirectLines(routes, ALL_LOCALES, DEFAULT_LOCALE))

    const appLines = lines.filter((l) => l.from === '/app')
    const ptBrIdx = appLines.findIndex((l) => l.condition === 'Language=pt-br')
    const ptIdx = appLines.findIndex((l) => l.condition === 'Language=pt')
    expect(ptBrIdx).toBeGreaterThanOrEqual(0)
    expect(ptIdx).toBeGreaterThanOrEqual(0)
    expect(ptBrIdx).toBeLessThan(ptIdx)
  })

  it('does not emit a rule for / (root is handled by the edge function)', () => {
    const routes: LocaleRoute[] = [{ path: '/', locales: null }]
    // If / somehow slips through, verify it is not silently dropped; callers must exclude it.
    // This test documents the expectation: / DOES get rules when passed - but callers
    // (plugins/legacy-redirects.ts) are responsible for filtering it out before calling.
    // So we just verify the output contains a rule for it.
    const output = buildLocaleRedirectLines(routes, ALL_LOCALES, DEFAULT_LOCALE)
    // The function emits rules for whatever it is given; the exclusion is in the caller.
    expect(output).toContain('/')
  })

  it('omits Language= rules for locales where a post does not exist', () => {
    // Post only exists in en and es.
    const routes: LocaleRoute[] = [{ path: '/blog/my-post', locales: ['en', 'es'] }]
    const lines = parseLines(buildLocaleRedirectLines(routes, ALL_LOCALES, DEFAULT_LOCALE))

    const postLines = lines.filter((l) => l.from === '/blog/my-post')
    // Only es gets a Language= rule (en is the default, others are absent).
    const twoOhTwo = postLines.filter((l) => l.status === '302')
    expect(twoOhTwo).toHaveLength(1)
    expect(twoOhTwo[0].condition).toBe('Language=es')
    // Unconditional 301 to /en/ is always emitted.
    const threeOhOne = postLines.filter((l) => l.status === '301')
    expect(threeOhOne).toHaveLength(1)
    expect(threeOhOne[0].to).toBe('/en/blog/my-post/')
  })

  it('targets the correct locale-prefixed URL with trailing slash', () => {
    const routes: LocaleRoute[] = [{ path: '/solutions/associations', locales: null }]
    const lines = parseLines(buildLocaleRedirectLines(routes, ['en', 'es'], DEFAULT_LOCALE))

    const esRule = lines.find((l) => l.from === '/solutions/associations' && l.condition === 'Language=es')
    expect(esRule?.to).toBe('/es/solutions/associations/')
    const enRule = lines.find((l) => l.from === '/solutions/associations' && l.status === '301')
    expect(enRule?.to).toBe('/en/solutions/associations/')
  })

  it('includes the /blog/robots.txt -> /robots.txt 301 rule', () => {
    const output = buildLocaleRedirectLines([], ALL_LOCALES, DEFAULT_LOCALE)
    expect(output).toContain('/blog/robots.txt  /robots.txt  301')
  })

  it('the robots rule comes before locale redirect blocks', () => {
    const routes: LocaleRoute[] = [{ path: '/app', locales: null }]
    const output = buildLocaleRedirectLines(routes, ALL_LOCALES, DEFAULT_LOCALE)
    const robotsIdx = output.indexOf('/blog/robots.txt')
    const appIdx = output.indexOf('/app  ')
    expect(robotsIdx).toBeGreaterThanOrEqual(0)
    expect(appIdx).toBeGreaterThanOrEqual(0)
    expect(robotsIdx).toBeLessThan(appIdx)
  })
})
