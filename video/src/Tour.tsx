import { loadFont } from "@remotion/google-fonts/Figtree";
import { linearTiming, TransitionSeries } from "@remotion/transitions";
import { fade } from "@remotion/transitions/fade";
import { Fragment } from "react";
import { AbsoluteFill } from "remotion";
import { Scene, type SceneProps } from "./Scene";
import shots from "./shots.json";
import { Title } from "./Title";

const { fontFamily } = loadFont("normal", { weights: ["400", "700", "800"], subsets: ["latin"] });

export const FPS = 30;
const FADE = 12;

type Box = { x: number; y: number; width: number; height: number };
const centre = (box: Box) => ({
  x: Math.min(box.x + box.width / 2, 1400),
  y: Math.min(box.y + box.height / 2, 870),
});
const click = (box: Box, from = { x: 1100, y: 700 }) => ({ from, to: centre(box) });

const newTicket = shots.board as Box;
const create = shots.form as Box;
const row = shots.created as Box;
const status = shots["status-before"] as Box;

const screens: (SceneProps & { seconds: number })[] = [
  { seconds: 3.5, image: "board", after: "form", caption: "Open a ticket in seconds", focus: { x: 620, y: 300 }, zoom: 1.35, pointer: click(newTicket) },
  { seconds: 3, image: "form", after: "created", caption: "Say what is wrong, and how urgent it is", focus: centre(create), zoom: 1.45, pointer: click(create, { x: 900, y: 420 }) },
  { seconds: 3, image: "created", caption: "It lands on the board, with its target running", focus: { x: 640, y: centre(row).y }, zoom: 1.5 },
  { seconds: 3.5, image: "status-before", after: "status-after", caption: "Work it right where you see it", focus: centre(status), zoom: 1.6, pointer: click(status) },
  { seconds: 4, image: "ticket", caption: "Talk it through, inside the ticket", focus: { x: 1100, y: 620 }, zoom: 1.35 },
  { seconds: 3.5, image: "kanban", caption: "The same tickets as a Kanban", focus: { x: 800, y: 500 }, zoom: 1.15 },
  { seconds: 3.5, image: "timeline", caption: "Or planned on a Timeline", focus: { x: 860, y: 560 }, zoom: 1.2 },
  { seconds: 3.5, image: "sla", caption: "Service targets for each company", focus: { x: 620, y: 500 }, zoom: 1.3 },
];

const scenes = [
  { seconds: 3, node: <Title title="Every ticket in its place" subtitle="A short tour of ITask" /> },
  ...screens.map(({ seconds, ...props }) => ({ seconds, node: <Scene {...props} /> })),
  { seconds: 3, node: <Title title="ITask" subtitle="Tickets and tasks for your group of companies" /> },
];

export const DURATION = scenes.reduce((total, { seconds }) => total + seconds * FPS, 0) - (scenes.length - 1) * FADE;

export const Tour = () => (
  <AbsoluteFill
    style={{
      fontFamily,
      color: "#e6e7ee",
      background: "radial-gradient(70% 60% at 50% 30%, rgba(0,115,234,0.3), transparent), #0b0d1f",
    }}
  >
    <TransitionSeries>
      {scenes.map(({ seconds, node }, index) => (
        <Fragment key={index}>
          {index > 0 && <TransitionSeries.Transition presentation={fade()} timing={linearTiming({ durationInFrames: FADE })} />}
          <TransitionSeries.Sequence durationInFrames={seconds * FPS}>{node}</TransitionSeries.Sequence>
        </Fragment>
      ))}
    </TransitionSeries>
  </AbsoluteFill>
);
