import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { emptyRecordFilters, type useAdminRecordFilters } from "@/lib/admin-record-filters";

export function AdminRecordFilters({
  filters,
  label,
  onReset,
}: {
  filters: ReturnType<typeof useAdminRecordFilters>;
  label: string;
  onReset: () => void;
}) {
  const { value, setValue } = filters;
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="block text-xs">
        {label} from (IST)
        <Input
          className="mt-1 w-fit"
          type="date"
          value={value.from}
          max={value.to || undefined}
          onChange={(event) => setValue({ ...value, from: event.target.value })}
        />
      </label>
      <label className="block text-xs">
        {label} to (IST)
        <Input
          className="mt-1 w-fit"
          type="date"
          value={value.to}
          min={value.from || undefined}
          onChange={(event) => setValue({ ...value, to: event.target.value })}
        />
      </label>
      <label className="block text-xs">
        Sort by date
        <select
          value={value.oldest ? "oldest" : "newest"}
          onChange={(event) => setValue({ ...value, oldest: event.target.value === "oldest" })}
          className="mt-1 block h-9 rounded-md border bg-background px-3 pr-8 text-sm"
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
        </select>
      </label>
      <Button
        size="sm"
        variant="outline"
        onClick={() => {
          setValue(emptyRecordFilters);
          onReset();
        }}
      >
        Clear filters
      </Button>
    </div>
  );
}
