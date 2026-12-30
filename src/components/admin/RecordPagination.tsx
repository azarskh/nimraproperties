import { Button } from "@/components/ui/button";

export function RecordPagination({
  page,
  pages,
  select,
}: {
  page: number;
  pages: number;
  select: (next: number) => void;
}) {
  if (pages <= 1) return null;
  return (
    <nav aria-label="Record pages" className="my-3 flex flex-wrap items-center gap-2">
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page <= 1}
        onClick={() => select(page - 1)}
      >
        Previous
      </Button>
      <span className="text-sm">
        Page {page} of {pages}
      </span>
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={page >= pages}
        onClick={() => select(page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}
