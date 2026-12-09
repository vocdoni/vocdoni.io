import { resolveRootLocale } from '../../lib/locale-match.ts'
import { localeDefault, locales } from '../../locales/index.ts'

/**
 * Redirects the bare `/` to the visitor's locale: the `nf_lang` cookie, then the full Accept-Language
 * list, then English. Netlify's `Language=` rules only read the first Accept-Language entry, hence
 * this function. `onError: 'bypass'` serves the prerendered shell, whose client-side detection still runs.
 */
export default (request: Request): Response => {
  const locale = resolveRootLocale(
    request.headers.get('cookie'),
    request.headers.get('accept-language'),
    locales,
    localeDefault
  )
  const { search } = new URL(request.url)

  return new Response(null, {
    status: 302,
    headers: {
      location: `/${locale}/${search}`,
      vary: 'Accept-Language, Cookie',
      'cache-control': 'private, no-store',
    },
  })
}

export const config = { path: '/', onError: 'bypass' }
