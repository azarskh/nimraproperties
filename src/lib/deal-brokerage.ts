import { z } from "zod";
export const tokenPartyFinanceSchema = z.object({
  party: z.enum(["owner", "seeker"]),
  fee: z.number(),
  paid: z.number(),
  retention_cap: z.number(),
  review: z
    .object({
      retain: z.number(),
      refund: z.number(),
      refunded_at: z.string().nullable(),
      category: z.string(),
    })
    .nullable(),
});
