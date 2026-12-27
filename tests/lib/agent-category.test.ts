import { describe, expect, it } from 'vitest'

import { classifyAgent } from '@/lib/agent-category'

const CHROME =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'

describe('classifyAgent', () => {
  it.each([
    ['AI Crawler', 'crawler;ai'],
    ['AI Search', 'crawler;ai-search'],
    ['AI Assistant', 'ai-agent;user'],
    ['Search Engine Crawler', 'crawler;search'],
    ['Search Engine Optimization', 'crawler;seo'],
    ['Monitoring & Analytics', 'crawler'],
  ])('maps the verified category %s to %s', (verified, category) => {
    expect(classifyAgent(CHROME, verified)).toEqual({ category, source: 'cloudflare' })
  })

  it('trusts the verified category over the user agent', () => {
    expect(classifyAgent('GPTBot/1.2', 'Search Engine Crawler')).toEqual({
      category: 'crawler;search',
      source: 'cloudflare',
    })
  })

  it('treats an empty verified category as absent', () => {
    expect(classifyAgent('GPTBot/1.2', '')).toEqual({ category: 'crawler;ai', source: 'user-agent' })
  })

  it.each([
    ['ChatGPT-User/1.0', 'ai-agent;user'],
    ['Claude-User/1.0', 'ai-agent;user'],
    ['Perplexity-User/1.0', 'ai-agent;user'],
    ['MistralAI-User/1.0', 'ai-agent;user'],
    ['DuckAssistBot/1.1', 'ai-agent;user'],
    ['meta-externalfetcher/1.1', 'ai-agent;user'],
    ['OAI-SearchBot/1.0', 'crawler;ai-search'],
    ['Claude-SearchBot/1.0', 'crawler;ai-search'],
    ['GPTBot/1.2', 'crawler;ai'],
    ['ClaudeBot/1.0', 'crawler;ai'],
    ['anthropic-ai', 'crawler;ai'],
    ['CCBot/2.0', 'crawler;ai'],
    ['Bytespider', 'crawler;ai'],
    ['Amazonbot/0.1', 'crawler;ai'],
    ['Applebot-Extended/1.0', 'crawler;ai'],
    ['meta-externalagent/1.1', 'crawler;ai'],
    ['PerplexityBot/1.0', 'crawler;ai'],
    ['cohere-ai', 'crawler;ai'],
    ['Diffbot/0.1', 'crawler;ai'],
    ['AhrefsBot/7.0', 'crawler;seo'],
    ['SemrushBot/7', 'crawler;seo'],
    ['MJ12bot/v1.4.8', 'crawler;seo'],
    ['DotBot/1.2', 'crawler;seo'],
    ['DataForSeoBot/1.0', 'crawler;seo'],
    ['Googlebot/2.1', 'crawler;search'],
    ['bingbot/2.0', 'crawler;search'],
    ['DuckDuckBot/1.1', 'crawler;search'],
    ['YandexBot/3.0', 'crawler;search'],
    ['Baiduspider/2.0', 'crawler;search'],
    ['Applebot/0.1', 'crawler;search'],
    ['Mozilla/5.0 (compatible; Yahoo! Slurp)', 'crawler;search'],
    ['Mozilla/5.0 (compatible; Google-InspectionTool/1.0;)', 'crawler;search'],
    ['facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)', 'crawler'],
    ['Mozilla/5.0 (compatible; GoogleOther)', 'crawler'],
    ['WhatsApp/2.23.20.0', 'crawler'],
  ])('matches %s as %s from the user agent', (userAgent, category) => {
    expect(classifyAgent(userAgent)).toEqual({ category, source: 'user-agent' })
  })

  it('matches case-insensitively', () => {
    expect(classifyAgent('gptbot/1.2')).toEqual({ category: 'crawler;ai', source: 'user-agent' })
  })

  // Similar tokens resolve to the more specific category, so the order of the lists matters.
  it.each([
    ['Applebot-Extended/1.0', 'crawler;ai'],
    ['Applebot/0.1', 'crawler;search'],
    ['Claude-SearchBot/1.0', 'crawler;ai-search'],
    ['Claude-User/1.0', 'ai-agent;user'],
    ['ClaudeBot/1.0', 'crawler;ai'],
    ['Perplexity-User/1.0', 'ai-agent;user'],
    ['PerplexityBot/1.0', 'crawler;ai'],
    ['meta-externalfetcher/1.1', 'ai-agent;user'],
    ['meta-externalagent/1.1', 'crawler;ai'],
  ])('keeps the more specific match for %s', (userAgent, category) => {
    expect(classifyAgent(userAgent)).toEqual({ category, source: 'user-agent' })
  })

  it('falls back to a generic crawler for unlisted bots', () => {
    expect(classifyAgent('ExampleBot/1.0')).toEqual({ category: 'crawler', source: 'user-agent' })
    expect(classifyAgent('Mozilla/5.0 (compatible; Foo-Spider/1.0)')).toEqual({
      category: 'crawler',
      source: 'user-agent',
    })
  })

  it('does not classify a Cubot phone as a crawler, but still matches a real bot elsewhere in its user agent', () => {
    const cubot =
      'Mozilla/5.0 (Linux; Android 10; CUBOT_X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36'
    expect(classifyAgent(cubot)).toBeNull()
    expect(classifyAgent(`${cubot} (compatible; GPTBot/1.2)`)).toEqual({ category: 'crawler;ai', source: 'user-agent' })
    expect(classifyAgent(`${cubot} ExampleBot/1.0`)).toEqual({ category: 'crawler', source: 'user-agent' })
  })

  it.each([CHROME, '', null])('returns null for a browser, empty or missing user agent (%j)', (userAgent) => {
    expect(classifyAgent(userAgent)).toBeNull()
  })

  it('returns null when there is neither a verified category nor a user agent', () => {
    expect(classifyAgent(null, null)).toBeNull()
  })
})
