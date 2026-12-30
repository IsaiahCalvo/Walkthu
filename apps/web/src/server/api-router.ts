import * as mcpMetadata from "@/lib/agent/oauth-resource";
import * as accountRoute from "@/app/api/account/route";
import * as agentTemplatesRoute from "@/app/api/agent/templates/route";
import * as agentToolsRoute from "@/app/api/agent/tools/route";
import * as agentFloorsRoute from "@/app/api/agent/walkthroughs/[walkthroughId]/floors/route";
import * as agentKvjobRoute from "@/app/api/agent/walkthroughs/[walkthroughId]/kvjob/route";
import * as mcpRoute from "@/app/api/mcp/route";
import * as billingCheckoutRoute from "@/app/api/billing/checkout/route";
import * as billingPortalRoute from "@/app/api/billing/portal/route";
import * as billingSuiteSyncRoute from "@/app/api/billing/suite-sync/route";
import * as devEmbedpdfSampleFileRoute from "@/app/api/dev/embedpdf-sample/file/route";
import * as devSaveLogsRoute from "@/app/api/dev/save-logs/route";
import * as floorAssetFileRoute from "@/app/api/floor-assets/[assetId]/file/route";
import * as floorAssetPreviewRoute from "@/app/api/floor-assets/[assetId]/preview/route";
import * as floorAssetR2MissRoute from "@/app/api/floor-assets/[assetId]/r2-miss/route";
import * as internalAudioCleanupRoute from "@/app/api/internal/audio-cleanup/route";
import * as internalCrashSummaryRoute from "@/app/api/internal/crash-summary/route";
import * as sharedTokenAssetRoute from "@/app/api/shared/[token]/asset/route";
import * as sharedTokenPasswordRoute from "@/app/api/shared/[token]/password/route";
import * as stripeWebhookRoute from "@/app/api/stripe/webhook/route";
import * as suiteProjectsRoute from "@/app/api/suite/projects/route";
import * as walkthroughsHomeRoute from "@/app/api/walkthroughs/home/route";
import * as walkthroughAiJobsRoute from "@/app/api/walkthroughs/[id]/ai-jobs/route";
import * as walkthroughAnnotationsAllRoute from "@/app/api/walkthroughs/[id]/annotations/all/route";
import * as walkthroughAnnotationsRoute from "@/app/api/walkthroughs/[id]/annotations/route";
import * as walkthroughAssetUrlsRoute from "@/app/api/walkthroughs/[id]/asset-urls/route";
import * as walkthroughDetailsRoute from "@/app/api/walkthroughs/[id]/details/route";
import * as walkthroughDownloadRoute from "@/app/api/walkthroughs/[id]/download/route";
import * as walkthroughFirstPagePreviewRoute from "@/app/api/walkthroughs/[id]/first-page-preview/route";
import * as walkthroughKvjobRoute from "@/app/api/walkthroughs/[id]/kvjob/route";
import * as walkthroughNamesRoute from "@/app/api/walkthroughs/[id]/names/route";
import * as walkthroughNodeListRoute from "@/app/api/walkthroughs/[id]/node-list/route";
import * as recordingAuthorizeUploadRoute from "@/app/api/walkthroughs/[id]/recordings/[recordingId]/authorize-upload/route";
import * as recordingDeviceTraceRoute from "@/app/api/walkthroughs/[id]/recordings/[recordingId]/device-trace/route";
import * as recordingEndRoute from "@/app/api/walkthroughs/[id]/recordings/[recordingId]/end/route";
import * as recordingFinalizeUploadRoute from "@/app/api/walkthroughs/[id]/recordings/[recordingId]/finalize-upload/route";
import * as recordingRoute from "@/app/api/walkthroughs/[id]/recordings/[recordingId]/route";
import * as recordingTranscriptContextRoute from "@/app/api/walkthroughs/[id]/recordings/[recordingId]/transcript-context/route";
import * as transcriptTextRoute from "@/app/api/walkthroughs/[id]/transcripts/[transcriptId]/text/route";
import * as workspaceRoute from "@/app/api/workspace/route";
import * as authCallbackRoute from "@/app/auth/callback/route";
import manifest from "@/app/manifest";
import { categoryCollection, categoryItem, nodeCollection, nodeItem, nodeNote, templateItem, walkthroughCollection, walkthroughItem } from "@/lib/agent/rest";
import {
  isStorageSignedUrlProxyPath,
  STORAGE_SIGNED_URL_PROXY_PREFIX,
} from "@/lib/storage-signed-url-proxy";
import { isNotFoundSignal, isRedirectSignal } from "@/lib/web-runtime/navigation";
import { getRequestContext, runWithRequestContext } from "@/lib/web-runtime/request-context";
import { NextRequest } from "@/lib/web-runtime/server";
import { handleServerActionRequest } from "./action-registry";
import {
  handleAuthStateRequest,
  handleBootstrapRequest,
  handleHomePageDataRequest,
  handleSharedWalkthroughCheckRequest,
  handleSharedWalkthroughDataRequest,
  handleSurveyProjectWalkDataRequest,
  sessionCheckUnavailable,
} from "./page-data";

type RouteHandler = (
  request: any,
  context: any,
) => Promise<Response> | Response;

type RouteModule = Partial<
  Record<"GET" | "POST" | "PUT" | "PATCH" | "DELETE" | "HEAD" | "OPTIONS", RouteHandler>
>;

type RouteEntry = {
  pattern: RegExp;
  paramNames: string[];
  module: RouteModule;
};

function compileRoute(template: string, module: RouteModule): RouteEntry {
  const paramNames: string[] = [];
  const regexStr = template
    .split("/")
    .map((segment) => {
      const match = /^\[(.+)\]$/.exec(segment);
      if (match) {
        paramNames.push(match[1]);
        return "([^/]+)";
      }
      return segment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    })
    .join("/");
  return {
    pattern: new RegExp(`^${regexStr}$`),
    paramNames,
    module,
  };
}

const API_ROUTES: RouteEntry[] = [
  compileRoute("/auth/callback", authCallbackRoute),
  compileRoute("/api/account", accountRoute),
  compileRoute("/api/mcp", mcpRoute),
  compileRoute(mcpMetadata.MCP_METADATA_PATH, mcpMetadata),
  compileRoute(mcpMetadata.MCP_METADATA_ALIAS, mcpMetadata),
  compileRoute("/api/agent/tools", agentToolsRoute),
  compileRoute("/api/agent/templates", agentTemplatesRoute),
  compileRoute("/api/agent/templates/[templateId]", templateItem),
  compileRoute("/api/agent/templates/[templateId]/categories", categoryCollection),
  compileRoute("/api/agent/templates/[templateId]/categories/[categoryId]", categoryItem),
  compileRoute("/api/agent/walkthroughs", walkthroughCollection),
  compileRoute("/api/agent/walkthroughs/[walkthroughId]", walkthroughItem),
  compileRoute("/api/agent/walkthroughs/[walkthroughId]/nodes", nodeCollection),
  compileRoute("/api/agent/walkthroughs/[walkthroughId]/nodes/[nodeId]", nodeItem),
  compileRoute("/api/agent/walkthroughs/[walkthroughId]/floors", agentFloorsRoute),
  compileRoute("/api/agent/walkthroughs/[walkthroughId]/nodes/[nodeId]/note", nodeNote),
  compileRoute("/api/agent/walkthroughs/[walkthroughId]/kvjob", agentKvjobRoute),
  compileRoute("/api/billing/checkout", billingCheckoutRoute),
  compileRoute("/api/billing/portal", billingPortalRoute),
  compileRoute("/api/billing/suite-sync", billingSuiteSyncRoute),
  compileRoute("/api/dev/embedpdf-sample/file", devEmbedpdfSampleFileRoute),
  compileRoute("/api/dev/save-logs", devSaveLogsRoute),
  compileRoute("/api/floor-assets/[assetId]/file", floorAssetFileRoute),
  compileRoute("/api/floor-assets/[assetId]/preview", floorAssetPreviewRoute),
  compileRoute("/api/floor-assets/[assetId]/r2-miss", floorAssetR2MissRoute),
  compileRoute("/api/internal/audio-cleanup", internalAudioCleanupRoute),
  compileRoute("/api/internal/crash-summary", internalCrashSummaryRoute),
  compileRoute("/api/shared/[token]/asset", sharedTokenAssetRoute),
  compileRoute("/api/shared/[token]/password", sharedTokenPasswordRoute),
  compileRoute("/api/stripe/webhook", stripeWebhookRoute),
  compileRoute("/api/suite/projects", suiteProjectsRoute),
  compileRoute("/api/walkthroughs/home", walkthroughsHomeRoute),
  compileRoute("/api/walkthroughs/[id]/ai-jobs", walkthroughAiJobsRoute),
  compileRoute("/api/walkthroughs/[id]/annotations/all", walkthroughAnnotationsAllRoute),
  compileRoute("/api/walkthroughs/[id]/annotations", walkthroughAnnotationsRoute),
  compileRoute("/api/walkthroughs/[id]/asset-urls", walkthroughAssetUrlsRoute),
  compileRoute("/api/walkthroughs/[id]/details", walkthroughDetailsRoute),
  compileRoute("/api/walkthroughs/[id]/download", walkthroughDownloadRoute),
  compileRoute("/api/walkthroughs/[id]/first-page-preview", walkthroughFirstPagePreviewRoute),
  compileRoute("/api/walkthroughs/[id]/kvjob", walkthroughKvjobRoute),
  compileRoute("/api/walkthroughs/[id]/names", walkthroughNamesRoute),
  compileRoute("/api/walkthroughs/[id]/node-list", walkthroughNodeListRoute),
  compileRoute(
    "/api/walkthroughs/[id]/recordings/[recordingId]/authorize-upload",
    recordingAuthorizeUploadRoute,
  ),
  compileRoute(
    "/api/walkthroughs/[id]/recordings/[recordingId]/device-trace",
    recordingDeviceTraceRoute,
  ),
  compileRoute(
    "/api/walkthroughs/[id]/recordings/[recordingId]/end",
    recordingEndRoute,
  ),
  compileRoute(
    "/api/walkthroughs/[id]/recordings/[recordingId]/finalize-upload",
    recordingFinalizeUploadRoute,
  ),
  compileRoute(
    "/api/walkthroughs/[id]/recordings/[recordingId]/transcript-context",
    recordingTranscriptContextRoute,
  ),
  compileRoute(
    "/api/walkthroughs/[id]/recordings/[recordingId]",
    recordingRoute,
  ),
  compileRoute(
    "/api/walkthroughs/[id]/transcripts/[transcriptId]/text",
    transcriptTextRoute,
  ),
  compileRoute("/api/workspace", workspaceRoute),
];

function attachSetCookies(response: Response, setCookies: string[]): Response {
  if (setCookies.length === 0) return response;
  const headers = new Headers(response.headers);
  for (const cookie of setCookies) {
    headers.append("set-cookie", cookie);
  }
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function proxySignedStorageRequest(
  request: Request,
  url: URL,
): Promise<Response> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  if (!supabaseUrl) {
    return new Response("Storage proxy is not configured.", { status: 503 });
  }
  const target = new URL(`${url.pathname}${url.search}`, supabaseUrl);
  const forwardHeaders = new Headers();
  for (const name of ["range", "if-none-match", "if-modified-since", "accept"]) {
    const val = request.headers.get(name);
    if (val) forwardHeaders.set(name, val);
  }
  return fetch(target.toString(), {
    method: request.method,
    headers: forwardHeaders,
  });
}

export function isServerHandledPath(pathname: string): boolean {
  return (
    pathname.startsWith("/api/") ||
    pathname === mcpMetadata.MCP_METADATA_PATH ||
    pathname === mcpMetadata.MCP_METADATA_ALIAS ||
    pathname === "/auth/callback" ||
    pathname === "/manifest.webmanifest" ||
    pathname.startsWith(STORAGE_SIGNED_URL_PROXY_PREFIX)
  );
}

/**
 * Handles all Walkthru server routes (/api/*, /auth/callback, /manifest.webmanifest,
 * and /storage/v1/object/sign/walkthrough-assets/*) on Cloudflare Pages Functions
 * and Vite dev server with zero Next.js runtime.
 */
export async function handleServerRequest(
  request: Request,
  options?: {
    env?: Record<string, unknown>;
    waitUntil?: (promise: Promise<unknown>) => void;
  },
): Promise<Response | null> {
  const url = new URL(request.url, "http://localhost");
  const { pathname } = url;

  if (!isServerHandledPath(pathname)) {
    return null;
  }

  // Storage signed-URL proxy: forward directly to Supabase without running app auth.
  if (isStorageSignedUrlProxyPath(pathname) && url.searchParams.get("token")) {
    return proxySignedStorageRequest(request, url);
  }

  if (pathname === "/manifest.webmanifest") {
    // It never changes between releases: a day in the browser saves a Function
    // call on every visit (#759).
    return Response.json(manifest(), {
      headers: {
        "content-type": "application/manifest+json; charset=utf-8",
        "cache-control": "public, max-age=86400",
      },
    });
  }

  const nextReq =
    request instanceof NextRequest ? request : new NextRequest(request);

  const { result: response, setCookieHeaders } = await runWithRequestContext(
    {
      request: nextReq,
      env: options?.env,
      waitUntil: options?.waitUntil,
    },
    async () => {
      try {
        // 1. Server Action RPC endpoints: POST /api/_actions/<encodedModuleId>/<exportName>
        // Match both encoded (%2F) and edge-decoded (/) module paths before the final export segment.
        const actionMatch = /^\/api\/_actions\/(.+)\/([^/]+)$/.exec(pathname);
        if (actionMatch) {
          return await handleServerActionRequest(
            nextReq,
            decodeURIComponent(actionMatch[1]),
            decodeURIComponent(actionMatch[2]),
          );
        }

        // 2. Page-data JSON endpoints for the Vite SPA
        if (pathname === "/api/_page-data/bootstrap") {
          return await handleBootstrapRequest();
        }
        if (pathname === "/api/_page-data/auth-state") {
          return await handleAuthStateRequest();
        }
        if (pathname === "/api/_page-data/home") {
          return await handleHomePageDataRequest();
        }
        const sharedCheckMatch = /^\/api\/_page-data\/shared\/([^/]+)\/check$/.exec(pathname);
        if (sharedCheckMatch) {
          return await handleSharedWalkthroughCheckRequest(decodeURIComponent(sharedCheckMatch[1]));
        }
        const sharedMatch = /^\/api\/_page-data\/shared\/([^/]+)$/.exec(pathname);
        if (sharedMatch) {
          return await handleSharedWalkthroughDataRequest(decodeURIComponent(sharedMatch[1]), nextReq.headers.get("cookie"));
        }
        const projectWalkMatch =
          /^\/api\/_page-data\/survey-project-walk\/([^/]+)\/([^/]+)$/.exec(pathname);
        if (projectWalkMatch) {
          return await handleSurveyProjectWalkDataRequest(
            decodeURIComponent(projectWalkMatch[1]),
            decodeURIComponent(projectWalkMatch[2]),
          );
        }

        // 3. Registered API routes and the auth callback
        for (const route of API_ROUTES) {
          const match = route.pattern.exec(pathname);
          if (!match) continue;

          const method = nextReq.method.toUpperCase() as keyof RouteModule;
          const handler = route.module[method] ?? (method === "HEAD" ? route.module.GET : undefined);
          if (!handler) {
            return Response.json({ error: "Method not allowed." }, { status: 405 });
          }

          const params: Record<string, string> = {};
          route.paramNames.forEach((name, index) => {
            params[name] = decodeURIComponent(match[index + 1] ?? "");
          });

          const answer = await handler(nextReq, { params: Promise.resolve(params) });
          // The route saw no user because the check failed, not a sign-out.
          return answer.status === 401 && getRequestContext()?.sessionCheckUnavailable
            ? sessionCheckUnavailable()
            : answer;
        }

        return Response.json({ error: "Not found." }, { status: 404 });
      } catch (error) {
        if (isRedirectSignal(error)) {
          const location =
            ("url" in error && typeof error.url === "string"
              ? error.url
              : String(error.digest ?? "").split(";")[2]) || "/auth";
          // A script asking for data gets an answer it can read, not the
          // sign-in page's HTML. Someone opening the address still goes there.
          if (
            pathname.startsWith("/api/") &&
            /^\/auth(?:\?|$)/.test(location) &&
            request.headers.get("sec-fetch-mode") !== "navigate"
          ) {
            return getRequestContext()?.sessionCheckUnavailable
              ? sessionCheckUnavailable()
              : Response.json({ error: "Unauthorized" }, { status: 401 });
          }
          return Response.redirect(new URL(location, url.origin).toString(), 307);
        }
        if (isNotFoundSignal(error)) {
          return Response.json({ error: "Not found." }, { status: 404 });
        }
        throw error;
      }
    },
  );

  return attachSetCookies(response, setCookieHeaders);
}
