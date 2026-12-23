import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { execSync } from 'node:child_process'
import vike from 'vike/plugin'
import { ConfigEnv, defineConfig, loadEnv } from 'vite'
import { localeDefault, locales } from './locales'
import { agentSkillsPlugin } from './plugins/agent-skills'
import { ardPlugin } from './plugins/ard'
import { blogMarkdownPlugin } from './plugins/blog-markdown'
import { blogRssPlugin } from './plugins/blog-rss'
import { docsMarkdownPlugin } from './plugins/docs-markdown'
import { docsSourcePlugin } from './plugins/docs-source'
import { keystaticApiPlugin } from './plugins/keystatic-api'
import { legacyRedirectsPlugin } from './plugins/legacy-redirects'
import { vikeSitemapPlugin } from './plugins/vike-sitemap'
import { DEFAULT_POSTHOG_HOST, DEFAULT_SAAS_URL, wellKnownPlugin } from './plugins/well-known'

const viteconfig = ({ mode }: ConfigEnv) => {
  process.env = { ...process.env, ...loadEnv(mode, process.cwd(), '') }

  // Shared by the POSTHOG_HOST define and the CSP connect-src in _headers, so they cannot drift.
  const posthogHost = process.env.POSTHOG_HOST || DEFAULT_POSTHOG_HOST

  let commitSha = 'unknown'
  try {
    commitSha = execSync('git rev-parse --short HEAD').toString().trim()
  } catch {}

  // Absolute URLs (canonical, og:image, sitemap, RSS) are built from this. CI passes SITE_URL per
  // deploy: production uses the canonical domain, while the dev site and preview deploys pass their
  // own URL (see .github/workflows/deploy-netlify.yml) so shared links resolve to the host that
  // actually serves that build's assets. Local builds fall back to prod.
  const siteUrl = process.env.SITE_URL || 'https://vocdoni.io'

  // Only the production deploy is indexable. The dev site and PR previews are production deploys of
  // their own Netlify site, so Netlify does not noindex them for us - the build has to.
  const noindex = process.env.NOINDEX === 'true'

  // The pricing calculator's API (lib/pricing/api.ts): the define and the CSP share it. SAAS_URL
  // sets it per build (CI sets it per GitHub environment); unset or empty, it is the development backend.
  const saasUrl = process.env.SAAS_URL || DEFAULT_SAAS_URL

  return defineConfig({
    plugins: [
      // First so its dev middleware handles /api/keystatic before Vike's routing.
      keystaticApiPlugin(),
      vike(),
      react(),
      tailwindcss(),
      docsSourcePlugin(),
      docsMarkdownPlugin(),
      blogMarkdownPlugin(),
      legacyRedirectsPlugin(),
      vikeSitemapPlugin({
        hostname: siteUrl,
        locales,
        defaultLocale: localeDefault,
        noindex,
      }),
      blogRssPlugin({
        hostname: siteUrl,
        locales,
        defaultLocale: localeDefault,
      }),
      wellKnownPlugin({
        hostname: siteUrl,
        defaultLocale: localeDefault,
        locales,
        noindex,
        posthogHost,
        saasUrl,
      }),
      ardPlugin({
        hostname: siteUrl,
        defaultLocale: localeDefault,
      }),
      agentSkillsPlugin(),
    ],

    build: {
      target: 'es2022',
      rollupOptions: {
        output: {
          manualChunks(id) {
            // Split framer-motion into its own chunk - large animation library, not on critical path
            if (id.includes('framer-motion') || id.includes('motion/react')) return 'vendor-framer-motion'
            // Split lucide-react icons into one chunk - large icon set
            if (id.includes('lucide-react')) return 'vendor-lucide'
          },
        },
      },
    },

    resolve: {
      alias: {
        '@': new URL('./', import.meta.url).pathname,
      },
    },

    define: {
      SITE_URL: JSON.stringify(siteUrl),
      NOINDEX: JSON.stringify(noindex),
      APP_URL: JSON.stringify(process.env.APP_URL || 'https://app.vocdoni.io'),
      PLATFORM_URL: JSON.stringify(process.env.PLATFORM_URL || 'https://platform.vocdoni.io'),
      SAAS_URL: JSON.stringify(saasUrl),
      PLAUSIBLE_DOMAIN: JSON.stringify(process.env.PLAUSIBLE_DOMAIN || ''),
      GTM_ID: JSON.stringify(process.env.GTM_ID || ''),
      POSTHOG_KEY: JSON.stringify(process.env.POSTHOG_KEY || ''),
      POSTHOG_HOST: JSON.stringify(posthogHost),
      EMAILJS_PUBLIC_KEY: JSON.stringify(process.env.EMAILJS_PUBLIC_KEY || ''),
      EMAILJS_SERVICE_ID: JSON.stringify(process.env.EMAILJS_SERVICE_ID || ''),
      EMAILJS_TEMPLATE_ID: JSON.stringify(process.env.EMAILJS_TEMPLATE_ID || ''),
      EMAILJS_PRICING_TEMPLATE_ID: JSON.stringify(process.env.EMAILJS_PRICING_TEMPLATE_ID || ''),
      RECAPTCHA_SITE_KEY: JSON.stringify(process.env.RECAPTCHA_SITE_KEY || ''),
      WHATSAPP_PHONE_NUMBER: JSON.stringify(process.env.WHATSAPP_PHONE_NUMBER || '+34 621 501 155'),
      __COMMIT_SHA__: JSON.stringify(commitSha),
    },
  })
}

export default viteconfig
