import { useEffect, useState } from "react";

// Refresh data in place. Do not reload routes or discard locally entered fields.
export function useAdminRefreshTick(paused = false) {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (paused) return;
    let lastRefresh = Date.now();
    function refresh() {
      if (document.visibilityState === "hidden" || Date.now() - lastRefresh < 5_000) return;
      lastRefresh = Date.now();
      setTick((value) => value + 1);
    }
    const timer = window.setInterval(refresh, 30_000);
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [paused]);
  return tick;
}
