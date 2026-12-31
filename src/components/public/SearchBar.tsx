import { useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Home, IndianRupee, MapPin, Search, Tags } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
    <div className="flex flex-1 items-center gap-3 border-b px-4 py-3 last:border-b-0 sm:odd:border-r lg:border-b-0 lg:border-r lg:odd:border-r-0 lg:last:border-r-0">
      <Icon className="h-5 w-5 shrink-0 text-primary" />
      <div className="min-w-0 flex-1">
        <div className="text-xs font-medium text-foreground">{label}</div>
        {children}
      </div>
    </div>
  );
}

const triggerCls =
  "h-6 border-0 bg-transparent p-0 text-sm text-muted-foreground shadow-none focus-visible:ring-2";

export function SearchBar() {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [purpose, setPurpose] = useState("any");
  const [type, setType] = useState("any");
  const [budget, setBudget] = useState("0");

  function go(e: React.FormEvent) {
    e.preventDefault();
    const b = BUDGET_PRESETS[Number(budget)] ?? BUDGET_PRESETS[0]!;
    navigate({
      to: "/properties",
      search: {
        q: q.trim() || undefined,
        purpose: purpose === "any" ? undefined : (purpose as "sell" | "rent" | "lease"),
        type: type === "any" ? undefined : [type],
        min: b.min,
        max: b.max,
      },
    });
  }

  return (
    <form
      onSubmit={go}
      className="flex flex-col gap-3 rounded-xl md:border md:bg-card/95 md:p-2 md:shadow-card md:backdrop-blur lg:flex-row lg:items-center lg:gap-0"
    >
      <div className="grid flex-1 grid-cols-1 overflow-hidden rounded-xl bg-card shadow-card sm:grid-cols-2 lg:grid-cols-4 lg:shadow-none">
        <Cell icon={MapPin} label="Location">
          <input
            aria-label="Location or society"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Locality or society"
            maxLength={100}
            className="w-full bg-transparent text-sm text-foreground rounded-sm focus-visible:outline-2 focus-visible:outline-primary placeholder:text-muted-foreground"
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
        <Cell icon={Home} label="Property Type">
          <Select value={type} onValueChange={setType}>
            <SelectTrigger aria-label="Property type" className={triggerCls}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="any">Any</SelectItem>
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
              {BUDGET_PRESETS.map((b, i) => (
                <SelectItem key={b.label} value={String(i)}>
                  {b.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Cell>
      </div>
      <Button type="submit" size="lg" className="h-12 w-full px-8 lg:ml-2 lg:w-auto">
        <Search className="h-5 w-5" /> Search
      </Button>
    </form>
  );
}
