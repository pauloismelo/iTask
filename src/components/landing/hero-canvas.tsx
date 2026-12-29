"use client";

import { useEffect, useRef } from "react";

/** The hero's scene. Decoration only: without it the page is complete. */
export function HeroCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    let stop: (() => void) | undefined;
    let gone = false;
    import("./scene")
      .then(({ startScene }) => {
        if (!gone && ref.current) stop = startScene(ref.current);
      })
      // No WebGL, or the code did not arrive: the background stays plain.
      .catch(() => {});
    return () => {
      gone = true;
      stop?.();
    };
  }, []);

  return <canvas ref={ref} aria-hidden className="size-full" />;
}
