export const key = "nimra.saved.v1";
export function guestIds() {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(list)
      ? [
          ...new Set(
            list.filter(
              (x): x is string =>
                typeof x === "string" && /^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x),
            ),
          ),
        ]
      : [];
  } catch {
    return [];
  }
}
