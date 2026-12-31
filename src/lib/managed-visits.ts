import { z } from "zod";

const stopsSchema = z.array(
  z.object({
    appointment_id: z.string(),
    position: z.number(),
    reference: z.string().nullable(),
    title: z.string(),
    locality: z.string(),
    admin_access: z
      .object({
        name: z.string().nullable(),
        phone: z.string().nullable(),
        email: z.string().nullable(),
        availability: z.unknown(),
      })
      .nullish(),
    start: z.string().nullable(),
    finish: z.string().nullable(),
    access_status: z.enum(["pending", "confirmed", "unavailable"]),
    access_version: z.string(),
    status: z.string(),
    duration_minutes: z.number(),
    grouping_approved: z.boolean(),
    free_guided_visit: z.boolean().optional(),
    meeting_point: z.string().nullable().optional(),
    meeting_map: z
      .string()
      .url()
      .refine((url) => url.startsWith("https://"))
      .nullish()
      .catch(null),
    fee_paise: z.number().nullable(),
  }),
);

export type ManagedVisitStop = z.infer<typeof stopsSchema>[number];

export function parseManagedStops(value: unknown) {
  const parsed = stopsSchema.safeParse(value);
  return parsed.success ? parsed.data : [];
}
