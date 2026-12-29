"use client";

import { useEffect, useRef } from "react";

/** Plays while it is on screen, unless the person asked for less motion. It has no sound. */
export function TourVideo({ label }: { label: string }) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const video = ref.current;
    if (!video || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const view = new IntersectionObserver(
      ([entry]) => {
        // A browser may refuse to start it: the controls are there.
        if (entry.isIntersecting) video.play().catch(() => {});
        else video.pause();
      },
      { threshold: 0.4 },
    );
    view.observe(video);
    return () => view.disconnect();
  }, []);

  return (
    <video
      ref={ref}
      aria-label={label}
      className="aspect-video w-full rounded-2xl border border-white/15 shadow-2xl shadow-primary/20"
      src="/landing/tour.mp4"
      poster="/landing/tour-poster.jpg"
      width={1920}
      height={1080}
      preload="none"
      controls
      muted
      loop
      playsInline
    />
  );
}
