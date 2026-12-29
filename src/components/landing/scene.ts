// three.js, loaded on its own by HeroCanvas, after the landing page is shown.
import {
  CanvasTexture,
  Fog,
  Group,
  Mesh,
  MeshBasicMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { heroLayout, settle } from "@/lib/hero-scene";

// One column for each default status.
const STATUS_COLORS = ["#8b93ad", "#3b82f6", "#fbbf24", "#22c55e", "#a78bfa"];
const CARDS = 60;

/** A ticket card drawn on a canvas: its status stripe and two lines of "text". */
function cardTexture(color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 160;
  const context = canvas.getContext("2d")!;
  const block = (x: number, y: number, width: number, height: number, fill: string) => {
    context.fillStyle = fill;
    context.beginPath();
    context.roundRect(x, y, width, height, Math.min(height / 2, 24));
    context.fill();
  };

  block(4, 4, 504, 152, "rgba(40, 48, 92, 0.92)");
  context.strokeStyle = "rgba(255, 255, 255, 0.18)";
  context.lineWidth = 4;
  context.stroke();
  block(28, 32, 14, 96, color);
  block(70, 42, 300, 22, "rgba(230, 231, 238, 0.85)");
  block(70, 96, 130, 30, color);
  block(424, 90, 44, 44, "rgba(230, 231, 238, 0.35)");

  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

/** Draws into `canvas` until the returned function is called. Throws where there is no WebGL. */
export function startScene(canvas: HTMLCanvasElement) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));

  const scene = new Scene();
  scene.fog = new Fog("#0b0d1f", 20, 46);
  const camera = new PerspectiveCamera(45, 1, 0.1, 100);
  const board = new Group();
  scene.add(board);

  const geometry = new PlaneGeometry(3.6, 1.125);
  const textures = STATUS_COLORS.map(cardTexture);
  const materials = textures.map(
    (map) => new MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.75 }),
  );
  const cards = heroLayout(CARDS, STATUS_COLORS.length).map((card) => {
    const mesh = new Mesh(geometry, materials[card.column]);
    board.add(mesh);
    return { ...card, mesh };
  });

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const pointer = { x: 0, y: 0 };
  let progress = 0;
  let visible = true;
  let frame = 0;

  const draw = (time: number) => {
    const seconds = still ? 0 : time / 1000;
    const target = still ? 0 : settle(window.scrollY, canvas.clientHeight);
    progress += (target - progress) * 0.08;
    const eased = progress * progress * (3 - 2 * progress);
    const scattered = 1 - eased;

    for (const { mesh, scattered: from, board: to, phase } of cards) {
      mesh.position.set(
        from.x * scattered + to.x * eased,
        (from.y + Math.sin(seconds * 0.4 + phase) * 0.7) * scattered + to.y * eased,
        from.z * scattered + to.z * eased,
      );
      mesh.rotation.set(
        Math.sin(seconds * 0.3 + phase) * 0.35 * scattered,
        Math.cos(seconds * 0.25 + phase) * 0.5 * scattered,
        Math.sin(phase) * 0.2 * scattered,
      );
    }
    board.rotation.x = -0.25 * eased;
    board.rotation.y += (pointer.x * 0.12 - board.rotation.y) * 0.05;
    camera.position.x += (pointer.x * 1.2 - camera.position.x) * 0.04;
    camera.position.y += (-pointer.y * 0.8 - camera.position.y) * 0.04;
    camera.lookAt(0, 0, 0);
    renderer.render(scene, camera);
  };

  const loop = (time: number) => {
    draw(time);
    frame = requestAnimationFrame(loop);
  };
  // Only while it can be seen: in view, in a tab that is shown, and not asked to hold still.
  const run = () => {
    cancelAnimationFrame(frame);
    if (!still && visible && !document.hidden) frame = requestAnimationFrame(loop);
  };

  const resize = new ResizeObserver(() => {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    // A narrow screen steps back, to keep the columns in view.
    camera.position.z = Math.max(24, 30 / camera.aspect);
    camera.far = camera.position.z + 40;
    scene.fog = new Fog("#0b0d1f", camera.position.z - 4, camera.position.z + 22);
    camera.updateProjectionMatrix();
    draw(performance.now());
  });
  resize.observe(canvas);

  const view = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    run();
  });
  view.observe(canvas);

  const move = (event: PointerEvent) => {
    pointer.x = event.clientX / window.innerWidth - 0.5;
    pointer.y = event.clientY / window.innerHeight - 0.5;
  };
  window.addEventListener("pointermove", move, { passive: true });
  document.addEventListener("visibilitychange", run);
  run();

  return () => {
    cancelAnimationFrame(frame);
    resize.disconnect();
    view.disconnect();
    window.removeEventListener("pointermove", move);
    document.removeEventListener("visibilitychange", run);
    geometry.dispose();
    materials.forEach((material) => material.dispose());
    textures.forEach((texture) => texture.dispose());
    renderer.dispose();
  };
}
