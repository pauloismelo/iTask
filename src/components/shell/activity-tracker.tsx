"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

// Views are reported by the browser, not while rendering: Next.js renders pages ahead that nobody opens.
export function ActivityTracker() {
  const pathname = usePathname();
  const reported = useRef<string>(undefined);

  useEffect(() => {
    if (reported.current === pathname) return;
    reported.current = pathname;
    // Lost on failure: a view is not worth interrupting anyone for.
    fetch("/api/activity", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path: pathname }),
      keepalive: true,
    }).catch(() => {});
  }, [pathname]);

  return null;
}
