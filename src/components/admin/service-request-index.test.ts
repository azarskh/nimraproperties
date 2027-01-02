import { describe, it, expect } from "vitest";
import {
  buildServiceRequestIndex,
  filterServiceRequests,
  groupServiceRequests,
  serviceProgress,
  serviceIndexDefaults,
} from "./service-request-index";
const parent = {
  id: "parent",
  reference: "CS-2027-001",
  location: "Dhanori",
  source: "whatsapp",
  full_name: "Synthetic Owner",
  phone: "+919999990001",
  verified_at: null,
  contact_id: "contact",
  contact_via: "whatsapp",
};
const records = [
  {
    id: "line1",
    concierge_request_id: "parent",
    service_code: "cleaning",
    status: "new",
    request_notes: "Clean kitchen",
    created_at: "2027-01-02T00:00:00Z",
  },
  {
    id: "line2",
    concierge_request_id: "parent",
    service_code: "painting",
    status: "quoted",
    request_notes: "Paint room",
    created_at: "2027-01-02T00:00:00Z",
  },
  {
    id: "legacy",
    concierge_request_id: null,
    service_code: "maintenance",
    status: "closed",
    request_notes: "Earlier assistance",
  },
  {
    id: "missing-parent-line",
    concierge_request_id: "older-parent",
    service_code: "cleaning",
    status: "new",
    request_notes: "Outside queue cap",
  },
];
const catalogue = [
  { code: "cleaning", title: "Cleaning" },
  { code: "painting", title: "Painting" },
];
const appointments = [
  { id: "line1", kind: "assistance", title: "Cleaning", status: "requested", start: null },
  {
    id: "line2",
    kind: "assistance",
    title: "Painting",
    status: "scheduled",
    start: "2027-02-04T10:00:00Z",
  },
  {
    id: "legacy",
    kind: "assistance",
    title: "Earlier listing assistance",
    status: "completed",
    start: "2027-01-01T10:00:00Z",
  },
  { id: "shoot", kind: "shoot", title: "Photoshoot", status: "scheduled", start: null },
];
describe("Service request index", () => {
  it("groups current lines once, keeps older unrelated assistance and avoids photoshoot duplication", () => {
    const result = buildServiceRequestIndex([parent], records, catalogue, appointments);
    expect(result.entries).toHaveLength(3);
    expect(result.entries.find((e) => e.id === "parent")?.lines.map((x) => x.id)).toEqual([
      "line1",
      "line2",
    ]);
    expect(result.entries.find((e) => e.id === "legacy")?.kind).toBe("earlier");
    expect(result.entries.find((e) => e.id === "older-parent")?.lines[0]?.id).toBe(
      "missing-parent-line",
    );
    expect(result.parentByAppointment).toEqual({
      line1: "parent",
      line2: "parent",
      "missing-parent-line": "older-parent",
    });
  });
  it("groups only exact linked pending application for the same Owner", () => {
    const first = buildServiceRequestIndex(
      [
        {
          ...parent,
          application_id: "app-a",
          application_reference: "APP-A",
          application_title: "Private pending property",
        },
      ],
      records,
      catalogue,
      appointments,
    ).entries.find((e) => e.id === "parent")!;
    expect(first.applicationId).toBe("app-a");
    expect(first.propertyTitle).toBe("Private pending property");
    const group = groupServiceRequests([
      first,
      { ...first, id: "same-application" },
      { ...first, id: "other-application", applicationId: "app-b" },
      { ...first, id: "other-owner", ownerId: "other-owner" },
    ]);
    expect(group).toHaveLength(3);
    expect(group.find((g) => g.applicationId === "app-a")?.entries).toHaveLength(2);
  });
  it("groups separate requests only by explicit linked property and owner and retains complete group progress", () => {
    const { entries } = buildServiceRequestIndex([parent], records, catalogue, appointments);
    const first = entries.find((x) => x.id === "parent")!;
    const linked = {
      ...first,
      propertyId: "property-A",
      propertyTitle: "Palladium Plus",
      ownerId: "owner-A",
    };
    const second = {
      ...linked,
      id: "second",
      reference: "CS-002",
      lines: [
        { ...linked.lines[0]!, id: "third-line", status: "closed", appointmentStatus: "completed" },
      ],
    };
    const anotherOwner = { ...second, id: "third", ownerId: "owner-B" };
    const unlinked = { ...second, id: "fourth", propertyId: null };
    const groups = groupServiceRequests(
      [linked, second, anotherOwner, unlinked],
      [second, anotherOwner, unlinked],
    );
    expect(groups).toHaveLength(3);
    expect(groups[0]?.entries.map((e) => e.id)).toEqual(["parent", "second"]);
    expect(serviceProgress(groups[0]!.entries.flatMap((e) => e.lines))).toEqual({
      total: 3,
      completed: 1,
      scheduled: 1,
      closed: 0,
      pending: 1,
    });
  });
  it("searches reference, contact and service and uses same-line status / date matching", () => {
    const { entries } = buildServiceRequestIndex([parent], records, catalogue, appointments);
    expect(
      filterServiceRequests(entries, { ...serviceIndexDefaults, query: "paint" }).map((e) => e.id),
    ).toEqual(["parent"]);
    expect(
      filterServiceRequests(entries, { ...serviceIndexDefaults, kind: "earlier" }).map((e) => e.id),
    ).toEqual(["legacy"]);
    expect(
      filterServiceRequests(entries, {
        ...serviceIndexDefaults,
        status: "new",
        period: "custom",
        from: "2027-02-04",
        to: "2027-02-04",
      }),
    ).toEqual([]);
    expect(
      filterServiceRequests(entries, {
        ...serviceIndexDefaults,
        status: "scheduled",
        period: "custom",
        from: "2027-02-04",
        to: "2027-02-04",
      }).map((e) => e.id),
    ).toEqual(["parent"]);
  });
});
