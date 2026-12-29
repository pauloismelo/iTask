import { AbsoluteFill, spring, useCurrentFrame, useVideoConfig } from "remotion";

export const Title = ({ title, subtitle }: { title: string; subtitle: string }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const rise = (delay: number) => {
    const at = spring({ frame: frame - delay * fps, fps, config: { damping: 200 } });
    return { opacity: at, transform: `translateY(${(1 - at) * 40}px)` };
  };

  return (
    <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 28 }}>
      <div style={{ fontSize: 112, fontWeight: 800, letterSpacing: -3, ...rise(0.1) }}>{title}</div>
      <div style={{ fontSize: 40, color: "#a9abc0", ...rise(0.35) }}>{subtitle}</div>
    </AbsoluteFill>
  );
};
