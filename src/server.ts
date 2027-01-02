import { canonicalPage, productionOrigin } from "./lib/production-url";
import "./lib/error-capture";

import { consumeLastCapturedError } from "./lib/error-capture";
import { renderErrorPage } from "./lib/error-page";
import { applicationMode, visualPreview } from "./lib/visual-preview";
import { productionRuntimeReady, isolatedReviewEnvironment } from "./lib/release-mode";
import { publicCustomerPath } from "./lib/customer-paths";

type ServerEntry = {
  fetch: (request: Request, env: unknown, ctx: unknown) => Promise<Response> | Response;
};

let serverEntryPromise: Promise<ServerEntry> | undefined;

async function getServerEntry(): Promise<ServerEntry> {
  if (!serverEntryPromise) {
    serverEntryPromise = import("@tanstack/react-start/server-entry").then(
      (m) => (m.default ?? m) as ServerEntry,
    );
  }
  return serverEntryPromise;
}

// h3 swallows in-handler throws into a normal 500 Response with body
// {"unhandled":true,"message":"HTTPError"} — try/catch alone never fires for those.
async function normalizeCatastrophicSsrResponse(response: Response): Promise<Response> {
  if (response.status < 500) return response;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.includes("application/json")) return response;

  const body = await response.clone().text();
  if (!isH3SwallowedErrorBody(body)) return response;

  console.error(consumeLastCapturedError() ?? new Error(`h3 swallowed SSR error: ${body}`));
  return new Response(renderErrorPage(), {
    status: 500,
    headers: { "content-type": "text/html; charset=utf-8" },
  });
}

function isH3SwallowedErrorBody(body: string): boolean {
  try {
    const payload = JSON.parse(body) as { unhandled?: unknown; message?: unknown };
    return payload.unhandled === true && payload.message === "HTTPError";
  } catch {
    return false;
  }
}

export default {
  async fetch(request: Request, env: unknown, ctx: unknown) {
    try {
      const path = new URL(request.url).pathname;
      if (applicationMode === "isolated-review") {
        if (!isolatedReviewEnvironment(process.env))
          return new Response("Synthetic review runtime misconfiguration", {
            status: 503,
            headers: { "X-Robots-Tag": "noindex, nofollow" },
          });
        process.env["SUPABASE_URL"] = "https://nimra-synthetic.invalid";
        process.env["SUPABASE_PUBLISHABLE_KEY"] = "synthetic-review";
        process.env["SUPABASE_SERVICE_ROLE_KEY"] = "synthetic-disabled";
        if (path.startsWith("/__nimra_review/")) {
          const { reviewFixtureFetch } = await import("./lib/review-fixture.server.mjs");
          return reviewFixtureFetch(request);
        }
        if (["/api/workbooks", "/sitemap.xml"].includes(path))
          return new Response(null, { status: 404 });
      } else if (path.startsWith("/__nimra_review/")) return new Response(null, { status: 404 });
      if (applicationMode === "local-fixture") {
        const localHost = new URL(request.url).hostname;
        const fixture = process.env["SUPABASE_URL"] ?? "";
        if (
          !["127.0.0.1", "localhost"].includes(localHost) ||
          !/^http:\/\/127\.0\.0\.1:\d+$/.test(fixture)
        ) {
          return new Response("The authentication test build requires a local fixture.", {
            status: 503,
            headers: { "X-Robots-Tag": "noindex, nofollow" },
          });
        }
      }
      if (
        applicationMode === "production" &&
        !productionRuntimeReady(process.env, import.meta.env["VITE_SUPABASE_PUBLISHABLE_KEY"])
      ) {
        return new Response("Production configuration is not ready.", {
          status: 503,
          headers: { "X-Robots-Tag": "noindex, nofollow", "Cache-Control": "no-store" },
        });
      }
      const redirect = canonicalPage(request, process.env["VERCEL_ENV"]);
      if (redirect) return redirect;
      if (applicationMode === "production" && new URL(request.url).origin !== productionOrigin) {
        return new Response("Use the official Nimra website.", { status: 421 });
      }
      const { pathname, search } = new URL(request.url);
      const customerPath = publicCustomerPath(pathname);
      if ((request.method === "GET" || request.method === "HEAD") && customerPath !== pathname) {
        return new Response(null, {
          status: 308,
          headers: { Location: customerPath + search, "X-Robots-Tag": "noindex, nofollow" },
        });
      }
      if (visualPreview && ["/api/workbooks", "/sitemap.xml"].includes(pathname)) {
        return new Response(null, {
          status: 404,
          headers: { "X-Robots-Tag": "noindex, nofollow" },
        });
      }
      if (pathname === "/api/workbooks") {
        const { workbookExport } = await import("./lib/workbooks.server");
        return workbookExport(request);
      }
      if (pathname === "/sitemap.xml") {
        const paths = [
          "/",
          "/about",
          "/contact",
          "/properties",
          "/services",
          "/list-property",
          "/terms",
        ];
        const endpoint = new URL("/rest/v1/properties", process.env["SUPABASE_URL"]);
        endpoint.searchParams.set("select", "slug");
        endpoint.searchParams.set("status", "eq.published");
        endpoint.searchParams.set("order", "slug.asc");
        for (let offset = 0; ; offset += 500) {
          endpoint.searchParams.set("offset", String(offset));
          endpoint.searchParams.set("limit", "500");
          const result = await fetch(endpoint, {
            headers: { apikey: process.env["SUPABASE_PUBLISHABLE_KEY"]! },
          });
          if (!result.ok) return new Response("Sitemap unavailable", { status: 503 });
          const rows = (await result.json()) as { slug: string }[];
          for (const row of rows)
            if (!row.slug.startsWith("demo-"))
              paths.push("/properties/" + encodeURIComponent(row.slug));
          if (rows.length < 500) break;
        }
        return new Response(
          '<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">' +
            paths.map((path) => "<url><loc>" + productionOrigin + path + "</loc></url>").join("") +
            "</urlset>",
          { headers: { "content-type": "application/xml", "cache-control": "public,max-age=300" } },
        );
      }
      const handler = await getServerEntry();
      const response = await handler.fetch(request, env, ctx);
      if (
        /^\/(collection|request-status|listing-review|service-status|visit-feedback|property-intake|deal-agreement|owner-account)(\/|$)/.test(
          pathname,
        )
      ) {
        response.headers.set("Cache-Control", "private, no-store");
        response.headers.set("Referrer-Policy", "no-referrer");
        response.headers.set("X-Robots-Tag", "noindex, nofollow");
      }
      if (visualPreview || applicationMode === "isolated-review")
        response.headers.set("Content-Security-Policy", "connect-src 'self'");
      if (
        visualPreview ||
        process.env["VERCEL_ENV"] === "preview" ||
        /^\/(admin|owner|seeker|seller|buyer|saved)(\/|$)|^\/properties\/demo-/.test(pathname)
      )
        response.headers.set("X-Robots-Tag", "noindex, nofollow");
      return await normalizeCatastrophicSsrResponse(response);
    } catch (error) {
      console.error(error);
      return new Response(renderErrorPage(), {
        status: 500,
        headers: { "content-type": "text/html; charset=utf-8" },
      });
    }
  },
};
