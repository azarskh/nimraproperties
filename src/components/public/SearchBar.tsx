import { useState } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { Home, IndianRupee, MapPin, Search, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { BUDGET_PRESETS, PROPERTY_TYPES_BY_CATEGORY } from "@/lib/constants";

function Cell({
  icon: Icon,
  label,
  children,
}: {
  icon: typeof Home;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 border-b px-3 py-1.5 last:border-0 md:px-4">
      <Icon className="h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-foreground">{label}</div>
        {children}
      </div>
    </div>
  );
}

const triggerCls =
  "h-8 w-full border-0 bg-transparent px-0 py-0 text-sm text-foreground shadow-none focus-visible:ring-2";

export function SearchBar({ hero = false, onSearch }: { hero?: boolean; onSearch?: () => void }) {
  const navigate = useNavigate();
  const current = useSearch({ strict: false });
  const currentTypes = "type" in current && Array.isArray(current.type) ? current.type : [];
  const min = "min" in current ? current.min : undefined;
  const max = "max" in current ? current.max : undefined;
  const preset = BUDGET_PRESETS.findIndex((item) => item.min === min && item.max === max);
  const [q, setQ] = useState("q" in current && typeof current.q === "string" ? current.q : "");
  const [purpose, setPurpose] = useState(
    "purpose" in current && typeof current.purpose === "string" ? current.purpose : "any",
  );
  const [type, setType] = useState(
    currentTypes.length > 1 ? "current" : (currentTypes[0] ?? "any"),
  );
  const [budget, setBudget] = useState(preset < 0 ? "current" : String(preset));

  function go(e: React.FormEvent) {
    e.preventDefault();
    const b = BUDGET_PRESETS[Number(budget)] ?? BUDGET_PRESETS[0]!;
    void navigate({
      to: "/properties",
      search: (previous) => ({
        ...previous,
        page: undefined,
        q: q.trim() || undefined,
        purpose: purpose === "any" ? undefined : (purpose as "sell" | "rent" | "lease"),
        type: type === "current" ? currentTypes : type === "any" ? undefined : [type],
        min: budget === "current" && typeof min === "number" ? min : b.min,
        max: budget === "current" && typeof max === "number" ? max : b.max,
      }),
    });
    onSearch?.();
  }

  return (
    <form
      onSubmit={go}
      className={cn(
        "grid gap-2 rounded-xl",
        hero &&
          "border border-white/75 bg-card/85 p-2 shadow-card backdrop-blur-sm lg:flex lg:items-center",
      )}
    >
      <div
        className={cn(
          "grid min-w-0 flex-1 grid-cols-1 sm:grid-cols-2",
          hero &&
            "lg:grid-cols-4 lg:[&>div]:border-b-0 lg:[&>div]:border-r lg:[&>div:last-child]:border-r-0",
        )}
      >
        <Cell icon={MapPin} label="Location">
          <input
            aria-label="Location or society"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Locality or society"
            maxLength={100}
            className="h-8 w-full bg-transparent text-sm text-foreground rounded-sm focus-visible:outline-2 focus-visible:outline-primary placeholder:text-muted-foreground"
          />
        </Cell>
        <Cell icon={Tags} label="Buy / Rent / Lease">
          <Select value={purpose} onValueChange={setPurpose}>
            <SelectTrigger aria-label="Listing purpose" className={triggerCls}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any</SelectItem>
              <SelectItem value="sell">For Sale</SelectItem>
              <SelectItem value="rent">For Rent</SelectItem>
              <SelectItem value="lease">For Lease</SelectItem>
            </SelectContent>
          </Select>
        </Cell>
        <Cell icon={Home} label="Property type">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger aria-label="Property type" className={triggerCls}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any</SelectItem>
              {currentTypes.length > 1 && <SelectItem value="current">Selected types</SelectItem>}
              {Object.values(PROPERTY_TYPES_BY_CATEGORY)
                .flat()
                .map((t) => (
                  <SelectItem key={t} value={t}>
                    {t}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </Cell>
        <Cell icon={IndianRupee} label="Budget">
          <Select value={budget} onValueChange={setBudget}>
            <SelectTrigger aria-label="Budget" className={triggerCls}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {preset < 0 && <SelectItem value="current">Current price range</SelectItem>}
              {BUDGET_PRESETS.map((b, i) => (
                <SelectItem key={b.label} value={String(i)}>
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Cell>
      </div>
      <Button type="submit" size="lg" className={cn("h-11 w-full px-6", hero && "lg:w-auto")}>
        <Search className="h-5 w-5" /> Search
      </Button>
    </form>
  );
}
