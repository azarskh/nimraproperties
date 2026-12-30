import { useEffect, useState } from "react";
import { appointmentDay } from "./appointment-dates";

type Filter = { from: string; to: string; oldest: boolean };
export const emptyRecordFilters: Filter = { from: "", to: "", oldest: false };

export function useAdminRecordFilters(key: string) {
  const [value, setValue] = useState<Filter>(emptyRecordFilters);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(
        sessionStorage.getItem("nimra-admin-filter:" + key) ?? "null",
      ) as Partial<Filter> | null;
      if (saved)
        setValue({
          from: typeof saved.from === "string" ? saved.from : "",
          to: typeof saved.to === "string" ? saved.to : "",
          oldest: saved.oldest === true,
        });
    } catch {
      // Filters still work for the current view when browser storage is unavailable.
    }
    setLoaded(true);
  }, [key]);
  useEffect(() => {
    if (!loaded) return;
    try {
      sessionStorage.setItem("nimra-admin-filter:" + key, JSON.stringify(value));
    } catch {
      // Private browsing can disable session storage.
    }
  }, [key, loaded, value]);

  return {
    value,
    setValue,
    matches: (created: string) => {
      if (!value.from && !value.to) return true;
      if (!Number.isFinite(Date.parse(created))) return false;
      const date = appointmentDay(new Date(created));
      return (!value.from || date >= value.from) && (!value.to || date <= value.to);
    },
    compare: (left: string, right: string) =>
      (value.oldest ? 1 : -1) * (Date.parse(left) - Date.parse(right)),
  };
}

export function useRecordPage<T>(rows: T[], size = 30) {
  const [requested, select] = useState(1);
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Math.min(requested, pages);
  return {
    page,
    pages,
    select,
    items: rows.slice((page - 1) * size, page * size),
  };
}
