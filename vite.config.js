import { defineConfig } from 'vite'
import { sentryVitePlugin } from '@sentry/vite-plugin'

export default defineConfig({
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    chunkSizeWarningLimit: 1000,
    // Every HTML page that must exist in production is listed here. Anything
    // else in the repo root is NOT copied to dist — static assets (manifest,
    // service worker, icons, robots.txt) live in public/ for that reason.
    rollupOptions: {
      input: {
        main: 'index.html',
        privacy: 'privacy.html',
        terms: 'terms.html',
        reset: 'reset-password.html',
      },
    },
    sourcemap: true, // required for Sentry to map minified stack traces back to source
  },
  define: {
    // Matches the release name the plugin below uploads source maps under —
    // without this, Sentry.init()'s release tag can drift from what actually
    // has maps attached, and stack traces stay unmapped even after upload.
    __SENTRY_RELEASE__: JSON.stringify(process.env.VERCEL_GIT_COMMIT_SHA || 'dev'),
  },
  test: {
    // Unit tests only; tests/*.spec.js are Playwright end-to-end tests.
    include: ['tests/unit/**/*.test.js'],
    environment: 'node',
  },
  plugins: [
    // Only uploads (and requires an auth token) when SENTRY_AUTH_TOKEN is set —
    // safe to leave in for local/PR builds where it's absent, it just no-ops.
    sentryVitePlugin({
      org: process.env.SENTRY_ORG,
      project: process.env.SENTRY_PROJECT,
      authToken: process.env.SENTRY_AUTH_TOKEN,
      release: { name: process.env.VERCEL_GIT_COMMIT_SHA || undefined },
      disable: !process.env.SENTRY_AUTH_TOKEN,
    }),
  ],
})
