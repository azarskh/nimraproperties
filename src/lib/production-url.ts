export const productionOrigin = "https://nimraproperties.vercel.app";

export function canonicalPage(request: Request, environment?: string) {
  if (environment !== "production" || !["GET", "HEAD"].includes(request.method)) return;
  const url = new URL(request.url);
  if (!/^nimraproperties-[a-z0-9-]+-nimra-fb17\.vercel\.app$/.test(url.hostname)) return;
  if (url.pathname.startsWith("/_") || url.pathname.startsWith("/api/")) return;
  return new Response(null, {
    status: 307,
    headers: {
      Location: productionOrigin + url.pathname + url.search,
      "Cache-Control": "no-store",
    },
  });
}
