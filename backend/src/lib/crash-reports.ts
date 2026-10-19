import * as Sentry from '@sentry/node'
import { env, isProduction } from '../config/env.js'
import { AppError } from '../utils/AppError.js'

// Addresses can carry secrets in their query (signed links, API keys, podcast tokens): keep the path
const withoutQuery = (url: unknown) => (typeof url === 'string' ? url.split('?')[0] : url)

const enabled = isProduction && !!env.SENTRY_DSN

/**
 * Server error reports (Sentry), when SENTRY_DSN is set: errors the code didn't expect, in requests
 * and background jobs, and crashes. An AppError is an outcome the code chose (a refused request, a
 * voice provider that's down) and stays in the logs only. No request bodies, headers, IP addresses
 * or account details are sent.
 * Started when this file is first imported, which server.ts and worker.ts do before anything else.
 */
if (enabled) {
  Sentry.init({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT,
    // Sentry collects all of these by default. Variables in a stack frame can hold a document's
    // text, an email or a token, so the stack trace and code lines are all a report carries
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
      queues: false,
      genAI: { inputs: false, outputs: false },
      stackFrameVariables: false,
    },
    // Errors only, no performance tracing
    defaultIntegrations: Sentry.getDefaultIntegrationsWithoutPerformance(),
    beforeSend(event) {
      delete event.user
      if (event.request) event.request = { method: event.request.method, url: withoutQuery(event.request.url) as string | undefined }
      return event
    },
    beforeBreadcrumb(breadcrumb) {
      if (breadcrumb.data?.url) breadcrumb.data.url = withoutQuery(breadcrumb.data.url)
      return breadcrumb
    },
  })
}

/** Sends an unexpected error to Sentry, tagged with where it happened (an AppError is expected, so it isn't) */
export function reportError(error: unknown, where: Record<string, string>) {
  if (!enabled || error instanceof AppError) return
  Sentry.captureException(error, { tags: where })
}

/** Waits for reports still being sent, before the process exits */
export async function flushErrorReports() {
  if (enabled) await Sentry.flush(2000)
}
