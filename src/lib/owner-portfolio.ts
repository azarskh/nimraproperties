import { z } from "zod";

export const ownerPortfolioActivity = z.record(
  z.string(),
  z.object({
    views: z.number().int().nonnegative(),
    completed_visits: z.number().int().nonnegative(),
  }),
);

export type OwnerPortfolioActivity = z.infer<typeof ownerPortfolioActivity>;

export const ownerCurrentReview = z.object({
  id: z.string().uuid(),
  status: z.string(),
  available: z.boolean(),
});
