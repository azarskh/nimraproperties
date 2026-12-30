import { useEffect, useState } from "react";
import { appointmentDay } from "./appointment-dates";

type Filter = { from: string; to: string; oldest: boolean };
export const emptyRecordFilters: Filter = { from: "", to: "", oldest: false };

export function useRecordPreference(key: string | undefined, initial: string) {
  const [value, setValue] = useState(initial);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    if (!key) return;
    try {
      setValue(sessionStorage.getItem("nimra-record:" + key) ?? initial);
    } catch {
      setValue(initial);
    }
    setLoaded(true);
  }, [initial, key]);
  useEffect(() => {
    if (!key || !loaded) return;
    try {
      sessionStorage.setItem("nimra-record:" + key, value);
    } catch {
      // The current view works without session storage.
    }
  }, [key, loaded, value]);
  return [value, setValue] as const;
}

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

export function useRecordPage<T>(rows: T[], size = 30, key?: string) {
  const [sessionPage, savePage] = useRecordPreference(key ? key + ":page" : undefined, "1");
  const [requested, selectLocal] = useState(1);
  const selected = key ? Number(sessionPage) : requested;
  const pages = Math.max(1, Math.ceil(rows.length / size));
  const page = Number.isSafeInteger(selected) ? Math.max(1, Math.min(selected, pages)) : 1;
  return {
    page,
    pages,
    select: (next: number) => (key ? savePage(String(next)) : selectLocal(next)),
    items: rows.slice((page - 1) * size, page * size),
  };
}
