import { useState, type ReactNode } from "react";
import { SlidersHorizontal } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { emptyRecordFilters, type useAdminRecordFilters } from "@/lib/admin-record-filters";

export function AdminRecordFilters({
  filters,
  label,
  onReset,
  fields,
  onApply,
  active = [],
}: {
  filters: ReturnType<typeof useAdminRecordFilters>;
  label: string;
  onReset: () => void;
  fields?: ReactNode;
  onApply?: (form: FormData) => void;
  active?: { label: string; clear: () => void }[];
}) {
  const { value, setValue } = filters;
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  const count =
    Number(Boolean(value.from)) + Number(Boolean(value.to)) + Number(value.oldest) + active.length;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Sheet
        open={open}
        onOpenChange={(next) => {
          if (next) setDraft(value);
          setOpen(next);
        }}
      >
        <SheetTrigger asChild>
          <Button variant="outline">
            <SlidersHorizontal aria-hidden="true" /> Filters {count ? `(${count})` : ""}
          </Button>
        </SheetTrigger>
        <SheetContent side="right" className="overflow-y-auto">
          <SheetHeader>
            <SheetTitle>Filter records</SheetTitle>
            <SheetDescription>Narrow the list and choose how records are ordered.</SheetDescription>
          </SheetHeader>
          <form
            className="mt-5 grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              onApply?.(new FormData(event.currentTarget));
              setValue(draft);
              setOpen(false);
            }}
          >
            {fields && (
              <fieldset className="grid gap-3">
                <legend className="sr-only">Record filters</legend>
                {fields}
              </fieldset>
            )}
            <label className="block text-xs">
              {label} from (IST)
              <Input
                className="mt-1 w-fit"
                type="date"
                value={draft.from}
                max={draft.to || undefined}
                onChange={(event) => setDraft({ ...draft, from: event.target.value })}
              />
            </label>
            <label className="block text-xs">
              {label} to (IST)
              <Input
                className="mt-1 w-fit"
                type="date"
                value={draft.to}
                min={draft.from || undefined}
                onChange={(event) => setDraft({ ...draft, to: event.target.value })}
              />
            </label>
            <label className="block text-xs">
              Sort by date
              <select
                value={draft.oldest ? "oldest" : "newest"}
                onChange={(event) =>
                  setDraft({ ...draft, oldest: event.target.value === "oldest" })
                }
                className="mt-1 block h-9 rounded-md border bg-background px-3 pr-8 text-sm"
              >
                <option value="newest">Newest first</option>
                <option value="oldest">Oldest first</option>
              </select>
            </label>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Apply</Button>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setValue(emptyRecordFilters);
                  onReset();
                  setOpen(false);
                }}
              >
                Clear filters
              </Button>
            </div>
          </form>
        </SheetContent>
      </Sheet>
      {active.map(({ label, clear }) => (
        <button
          key={label}
          type="button"
          className="min-h-8 max-w-full break-words rounded-full bg-accent px-3 text-xs text-primary"
          aria-label={`Remove ${label} filter`}
          onClick={clear}
        >
          {label} ×
        </button>
      ))}
    </div>
  );
}
