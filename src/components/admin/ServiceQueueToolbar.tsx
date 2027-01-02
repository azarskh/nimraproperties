import type { ReactNode } from "react";
import { CalendarDays, List, Search, SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function ServiceQueueToolbar({
  view,
  onView,
  query,
  onQuery,
  filterCount,
  filters,
  summary,
}: {
  view: "list" | "calendar";
  onView: (view: "list" | "calendar") => void;
  query: string;
  onQuery: (query: string) => void;
  filterCount: number;
  filters: ReactNode;
  summary?: string;
}) {
  return (
    <div className="space-y-2">
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-3 sm:flex-row sm:items-center sm:justify-between">
        {view === "list" && (
          <div className="relative min-w-0 flex-1 sm:max-w-sm">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              className="pl-9"
              aria-label="Search requests"
              placeholder="Search reference, service or contact"
              value={query}
              onChange={(e) => onQuery(e.target.value)}
            />
          </div>
        )}
        <div className="flex flex-wrap gap-2 items-center sm:ml-auto">
          <div
            role="group"
            aria-label="Request view"
            className="inline-flex rounded-lg border p-0.5"
          >
            <Button
              type="button"
              size="sm"
              variant={view === "list" ? "default" : "ghost"}
              aria-pressed={view === "list"}
              onClick={() => onView("list")}
            >
              <List aria-hidden="true" />
              List
            </Button>
            <Button
              type="button"
              size="sm"
              variant={view === "calendar" ? "default" : "ghost"}
              aria-pressed={view === "calendar"}
              onClick={() => onView("calendar")}
            >
              <CalendarDays aria-hidden="true" />
              Calendar
            </Button>
          </div>
          {view === "list" && filters}
        </div>
      </div>
      {view === "list" && summary && (
        <p className="text-xs text-muted-foreground">
          {summary}
          {filterCount > 0
            ? " · " + filterCount + " active filter" + (filterCount === 1 ? "" : "s")
            : ""}
        </p>
      )}
    </div>
  );
}
export function FilterTriggerContent({ count }: { count: number }) {
  return (
    <>
      <SlidersHorizontal aria-hidden="true" />
      Filters{" "}
      {count > 0 && (
        <span className="rounded-full bg-secondary px-1.5 py-0.5 text-xs text-secondary-foreground">
          {count}
        </span>
      )}
    </>
  );
}
