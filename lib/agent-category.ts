/**
 * Classifies a request as a crawler or AI agent. Dependency free, so the Cloudflare Worker and Vitest can both import it.
 */

export interface AgentCategory {
  category: string
  source: 'cloudflare' | 'user-agent'
}

const VERIFIED_CATEGORIES: Record<string, string> = {
  'AI Crawler': 'crawler;ai',
  'AI Search': 'crawler;ai-search',
  'AI Assistant': 'ai-agent;user',
  'Search Engine Crawler': 'crawler;search',
  'Search Engine Optimization': 'crawler;seo',
}

// Order matters: Applebot-Extended contains Applebot, so the longer token is checked first.
const USER_AGENT_CATEGORIES: ReadonlyArray<readonly [string, string[]]> = [
  [
    'ai-agent;user',
    ['ChatGPT-User', 'Claude-User', 'Perplexity-User', 'MistralAI-User', 'DuckAssistBot', 'meta-externalfetcher'],
  ],
  ['crawler;ai-search', ['OAI-SearchBot', 'Claude-SearchBot']],
  [
    'crawler;ai',
    [
      'GPTBot',
      'ClaudeBot',
      'anthropic-ai',
      'CCBot',
      'Bytespider',
      'Amazonbot',
      'Applebot-Extended',
      'meta-externalagent',
      'PerplexityBot',
      'cohere-ai',
      'Diffbot',
    ],
  ],
  ['crawler;seo', ['AhrefsBot', 'SemrushBot', 'MJ12bot', 'DotBot', 'DataForSeoBot']],
  [
    'crawler;search',
    ['Googlebot', 'Google-InspectionTool', 'bingbot', 'DuckDuckBot', 'YandexBot', 'Baiduspider', 'Applebot', 'Slurp'],
  ],
  // Link-preview and other fetchers that no sub-category covers.
  ['crawler', ['facebookexternalhit', 'GoogleOther', 'WhatsApp/']],
]

const GENERIC_BOT = /(bot|crawler|spider)(?![a-z])/i

/**
 * Cloudflare's verified category wins when set. Otherwise the user agent is matched, which can be spoofed,
 * so the result carries its source. Browsers, empty and missing user agents give `null`.
 */
export function classifyAgent(userAgent: string | null, verifiedBotCategory?: string | null): AgentCategory | null {
  if (verifiedBotCategory) {
    return { category: VERIFIED_CATEGORIES[verifiedBotCategory] ?? 'crawler', source: 'cloudflare' }
  }
  if (!userAgent) return null
  const lowered = userAgent.toLowerCase()
  for (const [category, tokens] of USER_AGENT_CATEGORIES) {
    if (tokens.some((token) => lowered.includes(token.toLowerCase()))) return { category, source: 'user-agent' }
  }
  // Cubot phones send `CUBOT_<model>`, which the generic `bot` token would match.
  if (GENERIC_BOT.test(userAgent.replace(/cubot/gi, ''))) return { category: 'crawler', source: 'user-agent' }
  return null
}
