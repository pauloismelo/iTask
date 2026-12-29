import { AbsoluteFill, Easing, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

/** The captured screen, in the pixels the app was laid out in. */
const SCREEN = { width: 1440, height: 900 };
const WINDOW = { left: 240, top: 40 };

export type Point = { x: number; y: number };

export type SceneProps = {
  image: string;
  /** Shown once the pointer has clicked. */
  after?: string;
  caption: string;
  /** Where the camera closes in, and how far. */
  focus: Point;
  zoom: number;
  /** The pointer's way, ending in a click. */
  pointer?: { from: Point; to: Point };
};

const clamp = { extrapolateLeft: "clamp", extrapolateRight: "clamp" } as const;
const between = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export const Scene = ({ image, after, caption, focus, zoom, pointer }: SceneProps) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const ease = Easing.inOut(Easing.cubic);

  const close = interpolate(frame, [0.4 * fps, durationInFrames - 0.4 * fps], [0, 1], { ...clamp, easing: ease });
  const scale = 1 + (zoom - 1) * close;
  // The screen always fills its window, however close the camera is.
  const x = between(SCREEN.width / 2 - focus.x * scale, SCREEN.width * (1 - scale), 0);
  const y = between(SCREEN.height / 2 - focus.y * scale, SCREEN.height * (1 - scale), 0);
  const follow = (scale - 1) / (zoom - 1 || 1);

  const arrive = 1.6 * fps;
  const travel = interpolate(frame, [0.5 * fps, arrive], [0, 1], { ...clamp, easing: ease });
  const ripple = interpolate(frame, [arrive, arrive + 0.5 * fps], [0, 1], clamp);
  const clicked = frame >= arrive + 4;
  const words = spring({ frame: frame - 0.2 * fps, fps, config: { damping: 200 } });

  return (
    <AbsoluteFill>
      <div
        style={{
          position: "absolute",
          ...WINDOW,
          ...SCREEN,
          overflow: "hidden",
          borderRadius: 18,
          border: "1px solid rgba(255,255,255,0.16)",
          boxShadow: "0 40px 120px rgba(0,0,0,0.55)",
        }}
      >
        <div style={{ position: "absolute", ...SCREEN, transformOrigin: "0 0", transform: `translate(${x * follow}px, ${y * follow}px) scale(${scale})` }}>
          <Img src={staticFile(`${after && clicked ? after : image}.png`)} style={SCREEN} />
          {pointer && (
            <div
              style={{
                position: "absolute",
                left: pointer.from.x + (pointer.to.x - pointer.from.x) * travel,
                top: pointer.from.y + (pointer.to.y - pointer.from.y) * travel,
              }}
            >
              <div
                style={{
                  position: "absolute",
                  left: -30,
                  top: -30,
                  width: 60,
                  height: 60,
                  borderRadius: 30,
                  border: "3px solid #5aa9ff",
                  opacity: ripple > 0 ? 1 - ripple : 0,
                  transform: `scale(${0.2 + ripple})`,
                }}
              />
              <svg width="26" height="30" viewBox="0 0 26 30" style={{ position: "absolute", left: -3, top: -2 }}>
                <path d="M3 2l20 14-9 1.5 5 9.5-5 2.5-5-9.5-6 6z" fill="#fff" stroke="#0b0d1f" strokeWidth="2" />
              </svg>
            </div>
          )}
        </div>
      </div>
      <div
        style={{
          position: "absolute",
          bottom: 30,
          width: "100%",
          textAlign: "center",
          fontSize: 40,
          fontWeight: 700,
          opacity: words,
          transform: `translateY(${(1 - words) * 24}px)`,
        }}
      >
        {caption}
      </div>
    </AbsoluteFill>
  );
};
