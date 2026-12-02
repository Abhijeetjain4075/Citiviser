// instrumentation.ts — Next.js server instrumentation.
//
// `onRequestError` fires for every error Next.js catches while rendering a page,
// route handler or server action that the code itself did not handle. Without
// it those failures only reached the platform log stream: no Sentry event, no
// alert, no breadcrumb — the highest-severity errors were the least visible.
//
// The import is dynamic and inside the handler on purpose: `lib/sentry.ts`
// initialises @sentry/nextjs lazily and only when SENTRY_DSN is set, so a
// deployment without a DSN pays nothing and never loads the SDK.

export const onRequestError: import("next").Instrumentation.onRequestError =
  async (err, request, context) => {
    const { captureException } = await import("@/lib/sentry");

    await captureException(err, {
      // Request metadata only — never headers or cookies, which carry sessions.
      method: request.method,
      path: request.path,
      routerKind: context.routerKind,
      routePath: context.routePath,
      routeType: context.routeType,
      renderSource: context.renderSource,
    });
  };
