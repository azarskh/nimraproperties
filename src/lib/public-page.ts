import type { BeforeSend } from "@vercel/analytics/react";
import { productionOrigin } from "./production-url";
export const publicPage: BeforeSend = (event) => {
  const url = new URL(event.url, productionOrigin);
  if (url.origin !== productionOrigin || event.type !== "pageview") return null;
  const path = url.pathname;
  if (/^\/(about|contact|properties|list-property)?$/.test(path))
    return { ...event, url: productionOrigin + path };
  if (/^\/properties\/[^/]+$/.test(path))
    return { ...event, url: productionOrigin + "/properties/detail" };
  return null;
};
