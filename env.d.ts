/// <reference types="vite/client" />

declare const PLAUSIBLE_DOMAIN: string
declare const SITE_URL: string
// True on non-production deploys (dev site, PR previews); see vite.config.ts
declare const NOINDEX: boolean
// Product URLs (app + integrator dashboard) defined in vite.config.ts
declare const APP_URL: string
declare const PLATFORM_URL: string
// SaaS backend serving the public price list (GET /pricing), defined in vite.config.ts
declare const SAAS_URL: string
declare const GTM_ID: string
declare const POSTHOG_KEY: string
declare const POSTHOG_HOST: string
// EmailJS configuration variables defined in vite.config.ts
declare const EMAILJS_PUBLIC_KEY: string
declare const EMAILJS_SERVICE_ID: string
declare const EMAILJS_TEMPLATE_ID: string
// The pricing request form has its own template, so it never overwrites the contact form's
declare const EMAILJS_PRICING_TEMPLATE_ID: string
// reCAPTCHA configuration variable defined in vite.config.ts
declare const RECAPTCHA_SITE_KEY: string
// Wasaaaapp
declare const WHATSAPP_PHONE_NUMBER: string
// Commit SHA defined in vite.config.ts
declare const __COMMIT_SHA__: string
// The environment this build is for: dev, stg, lts, preview or local
declare const SITE_ENV: string
// The docs commit and saas-backend version baked into the build, null for a local docs checkout
declare const __DOCS_SHA__: string | null
declare const __API_VERSION__: string | null
// The version tags of vocdoni-docs up to that commit, oldest first
declare const __DOCS_TAGS__: import('./lib/docs/changelog.mjs').DocsTag[]
// Extend Vike types
declare namespace Vike {
  interface Config {
    image?: string
  }

  interface ConfigResolved {
    image?: string
  }

  interface PageContext {
    locale?: string
    initialLocale?: string
    initialI18nStore?: Record<string, any>
    urlLogical?: string
  }

  interface PageContextServer extends PageContext {}
  interface PageContextClient extends PageContext {}
}
