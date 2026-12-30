import { Input } from "@/components/ui/input";

export function AppointmentDateFilter({
  value,
  from,
  to,
  onValue,
  onFrom,
  onTo,
  attention = false,
}: {
  value: string;
  from: string;
  to: string;
  onValue: (value: string) => void;
  onFrom: (value: string) => void;
  onTo: (value: string) => void;
  attention?: boolean;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      <select
        className="h-10 rounded border bg-background px-3 pr-9"
        aria-label="Appointment date range"
        value={value}
        onChange={(event) => onValue(event.target.value)}
      >
        {attention && <option value="attention">Action required</option>}
        <option value="today">Today (IST)</option>
        <option value="tomorrow">Tomorrow</option>
        <option value="upcoming">Upcoming</option>
        <option value="past">Past</option>
        <option value="all">All requests</option>
        <option value="custom">Custom date range</option>
      </select>
      {value === "custom" && (
        <>
          <Input
            className="w-fit"
            type="date"
            aria-label="From date (IST)"
            value={from}
            max={to || undefined}
            onChange={(event) => onFrom(event.target.value)}
          />
          <Input
            className="w-fit"
            type="date"
            aria-label="To date (IST)"
            value={to}
            min={from || undefined}
            onChange={(event) => onTo(event.target.value)}
          />
        </>
      )}
    </div>
  );
}
