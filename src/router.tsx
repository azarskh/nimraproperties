import { QueryClient } from "@tanstack/react-query";
import { createRouter } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { internalCustomerPath, publicCustomerPath } from "./lib/customer-paths";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: true,
    defaultPreloadStaleTime: 0,
    rewrite: {
      input: ({ url }) => {
        url.pathname = internalCustomerPath(url.pathname);
        return url;
      },
      output: ({ url }) => {
        url.pathname = publicCustomerPath(url.pathname);
        return url;
      },
    },
  });

  return router;
};
