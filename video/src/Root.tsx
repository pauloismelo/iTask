import { Composition } from "remotion";
import { DURATION, FPS, Tour } from "./Tour";

export const Root = () => (
  <Composition id="Tour" component={Tour} durationInFrames={DURATION} fps={FPS} width={1920} height={1080} />
);
