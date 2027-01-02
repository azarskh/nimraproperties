import { z } from "zod";
import { serviceQueueEntry } from "@/lib/concierge";
import { inAppointmentPeriod } from "@/lib/appointment-dates";

const parentSchema = serviceQueueEntry.array();
const lineSchema = z.array(
  z.object({
    id: z.string(),
    concierge_request_id: z.string().nullable(),
    property_id: z.string().nullable().optional(),
    owner_id: z.string().nullable().optional(),
    service_code: z.string(),
    status: z.string(),
    request_notes: z.string(),
    created_at: z.string().optional(),
    updated_at: z.string().optional(),
  }),
);
const appointmentSchema = z.array(
  z.object({
    id: z.string(),
    kind: z.string(),
    title: z.string().nullable(),
    status: z.string(),
    service_status: z.string().nullable().optional(),
    reference: z.string().nullable().optional(),
    owner: z.string().nullable().optional(),
    property_id: z.string().nullable().optional(),
    buyer: z.string().nullable().optional(),
    locality: z.string().nullable().optional(),
    start: z.string().nullable().optional(),
    created_at: z.string().optional(),
    updated_at: z.string().optional(),
    payment: z.string().nullable().optional(),
  }),
);
const catalogueSchema = z.array(z.object({ code: z.string(), title: z.string() }));
type Parent = z.infer<typeof serviceQueueEntry>;
export type ServiceIndexLine = {
  id: string;
  title: string;
  status: string;
  appointmentStatus: string;
  notes: string;
  start: string | null;
  created: string;
  updated: string;
  payment: string | null;
};
export type ServiceIndexEntry = {
  id: string;
  kind: "current" | "earlier";
  reference: string;
  title: string;
  contact: string;
  location: string;
  source: string;
  phone: string;
  propertyId: string | null;
  applicationId?: string | null;
  propertyTitle: string;
  ownerId: string | null;
  ownerName: string;
  lines: ServiceIndexLine[];
  created: string;
  updated: string;
  parent?: Parent;
};
const closed = new Set(["closed", "completed", "cancelled", "no_show", "declined", "rejected"]);
export function needsServiceAttention(line: ServiceIndexLine) {
  return (
    !closed.has(line.status) &&
    !["scheduled", "completed", "cancelled", "no_show"].includes(line.appointmentStatus)
  );
}
export function buildServiceRequestIndex(
  queue: unknown,
  records: unknown,
  catalogue: unknown,
  appointments: unknown,
): { entries: ServiceIndexEntry[]; parentByAppointment: Record<string, string> } {
  const parents = parentSchema.parse(queue),
    lines = lineSchema.parse(records),
    titles = Object.fromEntries(catalogueSchema.parse(catalogue).map((x) => [x.code, x.title])),
    rows = appointmentSchema.parse(appointments);
  const byId = new Map(rows.map((x) => [x.id, x]));
  const known = new Set(lines.filter((x) => x.concierge_request_id !== null).map((x) => x.id));
  const parentByAppointment: Record<string, string> = {};
  const additionalIds = [
    ...new Set(lines.flatMap((x) => (x.concierge_request_id ? [x.concierge_request_id] : []))),
  ].filter((id) => !parents.some((p) => p.id === id));
  const allParents = [
    ...parents,
    ...additionalIds.map((id) => ({
      id,
      reference: "Service request",
      location: "",
      source: "",
      full_name: "Open request for customer details",
      phone: "",
      verified_at: null,
      contact_id: "",
      contact_via: "",
    })),
  ];
  const entries: ServiceIndexEntry[] = allParents.map((parent) => {
    const linkedLines = lines.filter((x) => x.concierge_request_id === parent.id);
    const propertyIds = [
      ...new Set(
        linkedLines
          .flatMap((x) => [x.property_id, byId.get(x.id)?.property_id])
          .filter((v): v is string => Boolean(v)),
      ),
    ];
    const ownerIds = [
      ...new Set(linkedLines.map((x) => x.owner_id).filter((v): v is string => Boolean(v))),
    ];
    const propertyId = propertyIds.length === 1 ? propertyIds[0]! : null;
    const ownerId = ownerIds.length === 1 ? ownerIds[0]! : null;
    const propertyAppointment = linkedLines
      .map((x) => byId.get(x.id))
      .find((a) => propertyId && a?.property_id === propertyId);
    const items = linkedLines.map((x) => {
      parentByAppointment[x.id] = parent.id;
      const a = byId.get(x.id);
      return {
        id: x.id,
        title: titles[x.service_code] ?? x.service_code.replaceAll("_", " "),
        status: x.status,
        appointmentStatus: a?.status ?? x.status,
        notes: x.request_notes,
        start: a?.start ?? null,
        created: x.created_at ?? a?.created_at ?? "",
        updated: x.updated_at ?? a?.updated_at ?? x.created_at ?? "",
        payment: a?.payment ?? null,
      };
    });
    return {
      id: parent.id,
      kind: "current",
      reference: parent.reference,
      title: parent.full_name,
      contact: parent.full_name,
      location: propertyAppointment?.locality ?? parent.location,
      source: parent.source,
      phone: parent.phone,
      propertyId,
      applicationId: "application_id" in parent ? (parent.application_id ?? null) : null,
      propertyTitle:
        propertyAppointment?.title ??
        ("application_title" in parent ? (parent.application_title ?? "") : ""),
      ownerId,
      ownerName: ownerId ? (propertyAppointment?.owner ?? parent.full_name) : "",
      lines: items,
      created:
        items
          .map((x) => x.created)
          .sort()
          .at(0) ?? "",
      updated:
        items
          .map((x) => x.updated)
          .sort()
          .at(-1) ?? "",
      parent,
    };
  });
  // Earlier requests do not have a shared request parent. Never duplicate a current line.
  for (const a of rows.filter((x) => x.kind === "assistance" && !known.has(x.id))) {
    const line = lines.find((x) => x.id === a.id);
    const title = a.title ?? (line ? titles[line.service_code] : null) ?? "Listing assistance";
    entries.push({
      id: a.id,
      kind: "earlier",
      reference: a.reference ?? "Earlier request",
      title,
      contact: a.owner ?? a.buyer ?? "",
      location: a.locality ?? "",
      source: "Earlier request",
      phone: "",
      propertyId: line?.property_id ?? a.property_id ?? null,
      propertyTitle: a.property_id ? (a.title ?? "") : "",
      ownerId: line?.owner_id ?? null,
      ownerName: a.owner ?? "",
      created: a.created_at ?? line?.created_at ?? "",
      updated: a.updated_at ?? line?.updated_at ?? "",
      lines: [
        {
          id: a.id,
          title,
          status: a.service_status ?? line?.status ?? a.status,
          appointmentStatus: a.status,
          notes: line?.request_notes ?? "",
          start: a.start ?? null,
          created: a.created_at ?? line?.created_at ?? "",
          updated: a.updated_at ?? line?.updated_at ?? "",
          payment: a.payment ?? null,
        },
      ],
    });
  }
  return { entries, parentByAppointment };
}

export type ServiceRequestGroup = {
  key: string;
  propertyId: string | null;
  applicationId?: string | null;
  propertyTitle: string;
  location: string;
  ownerName: string;
  contact: string;
  phone: string;
  entries: ServiceIndexEntry[];
};

export function serviceLineStage(
  line: ServiceIndexLine,
): "completed" | "scheduled" | "closed" | "pending" {
  if (line.appointmentStatus === "completed") return "completed";
  if (
    ["cancelled", "no_show"].includes(line.appointmentStatus) ||
    ["cancelled", "declined", "rejected", "closed"].includes(line.status)
  )
    return "closed";
  if (line.appointmentStatus === "scheduled") return "scheduled";
  return "pending";
}

export function serviceProgress(lines: ServiceIndexLine[]) {
  const counts = { total: lines.length, completed: 0, scheduled: 0, closed: 0, pending: 0 };
  for (const line of lines) counts[serviceLineStage(line)]++;
  return counts;
}

// Never merge unrelated free-text addresses or similarly named people.
export function serviceRequestGroupKey(entry: ServiceIndexEntry) {
  const ownerKey = entry.ownerId
    ? "owner:" + entry.ownerId
    : entry.parent?.contact_id
      ? "contact:" + entry.parent.contact_id
      : null;
  return entry.propertyId && ownerKey
    ? "property:" + entry.propertyId + ":" + ownerKey
    : entry.applicationId && ownerKey
      ? "application:" + entry.applicationId + ":" + ownerKey
      : "request:" + entry.kind + ":" + entry.id;
}

export function groupServiceRequests(
  all: ServiceIndexEntry[],
  matching: ServiceIndexEntry[] = all,
): ServiceRequestGroup[] {
  const byKey = new Map<string, ServiceRequestGroup>();
  for (const entry of all) {
    const key = serviceRequestGroupKey(entry);
    const existing = byKey.get(key);
    if (existing) {
      existing.entries.push(entry);
      if (!existing.phone && entry.phone) existing.phone = entry.phone;
      if (!existing.ownerName && entry.ownerName) existing.ownerName = entry.ownerName;
      if (!existing.propertyTitle && entry.propertyTitle)
        existing.propertyTitle = entry.propertyTitle;
    } else {
      byKey.set(key, {
        key,
        propertyId: entry.propertyId,
        applicationId: entry.applicationId ?? null,
        propertyTitle: entry.propertyTitle,
        location: entry.location,
        ownerName: entry.ownerName,
        contact: entry.contact,
        phone: entry.phone,
        entries: [entry],
      });
    }
  }
  const visibleKeys = [...new Set(matching.map(serviceRequestGroupKey))];
  return visibleKeys.flatMap((key) => {
    const group = byKey.get(key);
    return group ? [group] : [];
  });
}
export type ServiceIndexFilter = {
  query: string;
  status: string;
  kind: string;
  period: string;
  from: string;
  to: string;
  sort: string;
};
export const serviceIndexDefaults: ServiceIndexFilter = {
  query: "",
  status: "all",
  kind: "all",
  period: "all",
  from: "",
  to: "",
  sort: "newest",
};
export function filterServiceRequests(entries: ServiceIndexEntry[], filters: ServiceIndexFilter) {
  const search = filters.query.trim().toLowerCase();
  return entries
    .filter((entry) => {
      const kindMatches = filters.kind === "all" || entry.kind === filters.kind;
      const text = [
        entry.reference,
        entry.title,
        entry.contact,
        entry.location,
        entry.source,
        entry.phone,
        entry.propertyTitle,
        entry.ownerName,
        ...entry.lines.flatMap((x) => [x.title, x.notes]),
      ].some((x) => x.toLowerCase().includes(search));
      // Status and appointment-date conditions must match the same line.
      const lineMatches = entry.lines.some(
        (x) =>
          (filters.status === "all" ||
            x.status === filters.status ||
            x.appointmentStatus === filters.status) &&
          (filters.period === "attention"
            ? needsServiceAttention(x)
            : inAppointmentPeriod(x.start, filters.period, filters.from, filters.to)),
      );
      return (
        kindMatches &&
        text &&
        (lineMatches ||
          (entry.lines.length === 0 && filters.status === "all" && filters.period === "all"))
      );
    })
    .sort((a, b) =>
      filters.sort === "updated"
        ? b.updated.localeCompare(a.updated)
        : filters.sort === "schedule"
          ? (
              a.lines
                .map((x) => x.start)
                .filter(Boolean)
                .sort()[0] ?? "9999"
            ).localeCompare(
              b.lines
                .map((x) => x.start)
                .filter(Boolean)
                .sort()[0] ?? "9999",
            )
          : b.created.localeCompare(a.created),
    );
}
