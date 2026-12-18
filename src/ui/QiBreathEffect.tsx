import { useEffect, useRef } from "react";
import { cyclePhase, easeInQuad, easeOutCubic, hash01, qiStage, smoothstep } from "./qiBreath";

export interface QiBreathLook {
  /** Where the qi gathers, as fractions of the box (the dantian, or the core between two palms). */
  readonly core: { readonly x: number; readonly y: number };
  /** Centres of the halos above heads, as fractions of the box. */
  readonly halos: readonly { readonly x: number; readonly y: number }[];
  /** How far the effect reaches, as a fraction of the shorter side. */
  readonly reach: number;
  /** Main qi colour and the bright accent, as "r, g, b". */
  readonly qi: string;
  readonly accent: string;
  readonly gold: string;
  /** How much qi moves, 1 for the full effect (fewer streams and fainter light below it). */
  readonly intensity?: number;
  /** The sign of the realm drawn over the breathing. */
  readonly signature?: QiSignature;
  /** From 元嬰 on, the nascent soul and its sword stay with him through the later realms; this is the stage they have reached (1–4). */
  readonly soul?: number;
  /** How far the canvas reaches above the picture, as a share of its size, when a realm needs more headroom (default: the usual bleed). */
  readonly topBleed?: number;
  /** Leaves out the ring of light on the ground that most realms share. */
  readonly noGroundRing?: boolean;
  /** The minor stage within the realm (1-based); 凝氣 shows its ten layers with it. */
  readonly layer?: number;
  /** The wings' style (1–5, grander with each step); from 半神. */
  readonly wings?: number;
  /**
   * A drawn picture of the wings, used instead of the drawn-in-code ones once it has loaded: a square image
   * whose two wing roots meet at its centre, `rootY` of the way down; drawn `width` times the qi's reach wide.
   */
  readonly wingImage?: { readonly src: string; readonly rootY: number; readonly width: number };
}

export type QiSignature = "wisps" | "runes" | "core" | "infant" | "pillar" | "lightning" | "flame" | "bagua" | "stars" | "eternal";

export const SOLO_QI: QiBreathLook = { core: { x: 0.5, y: 0.62 }, halos: [{ x: 0.5, y: 0.1 }], reach: 0.5, qi: "112, 208, 255", accent: "220, 246, 255", gold: "255, 217, 138" };

const hexToRgb = (hex: string): [number, number, number] => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];
/** A colour part-way between two "#rrggbb" colours. */
const mixHex = (from: string, to: string, t: number): string => {
  const a = hexToRgb(from);
  const b = hexToRgb(to);
  return `rgb(${a.map((value, i) => Math.round(value + (b[i]! - value) * t)).join(", ")})`;
};
/** Threads of qi creeping in at each 凝氣 layer (1–10). */
const WISP_THREADS = [2, 3, 4, 5, 6, 8, 9, 11, 12, 14] as const;

/** Where 築基's jade talismans hover round the rune circle, in degrees; each stage adds the next one (1, 2, 3, 4 talismans). */
const PILLAR_ANGLES = [0, 180, 55, 125, 235, 305, 335, 205] as const;

/** The canvas reaches this share of the picture's size beyond each edge, so qi can stream in from outside it. */
export const QI_BLEED = 0.55;
/** Effects were drawn when the canvas reached 0.16 past the picture; they keep their size as it reaches further. */
const UNIT_SCALE = (1 + 2 * 0.16) / (1 + 2 * QI_BLEED);
const toBox = (fraction: number): number => (fraction + QI_BLEED) / (1 + 2 * QI_BLEED);

/**
 * Wing styles, from 半神 up, each grander than the last: pairs of wings (a second and third pair spread
 * lower and smaller), feathers per wing, and the feather's look.
 */
interface WingStyle { readonly pairs: number; readonly primaries: number; readonly secondaries: number; readonly covertRows: number; readonly scale: number; readonly kind: "light" | "flame" | "feather" | "crystal" | "seraph" }
const WING_STYLES: readonly WingStyle[] = [
  // 半神: small wings of light, a few long feathers.
  { pairs: 1, primaries: 5, secondaries: 3, covertRows: 0, scale: 0.72, kind: "light" },
  // 天尊: wings of flame, the feather tips flickering.
  { pairs: 1, primaries: 7, secondaries: 5, covertRows: 1, scale: 0.8, kind: "flame" },
  // 太古: full feathered wings, every feather group drawn.
  { pairs: 1, primaries: 9, secondaries: 7, covertRows: 2, scale: 0.88, kind: "feather" },
  // 主宰: two pairs of crystal wings that glint with stars.
  { pairs: 2, primaries: 9, secondaries: 6, covertRows: 2, scale: 0.88, kind: "crystal" },
  // 永恆: three pairs of gilded wings, like a seraph.
  { pairs: 3, primaries: 10, secondaries: 7, covertRows: 2, scale: 0.86, kind: "seraph" },
];

const INHALE_COUNT = 56;
const ORBIT_COUNT = 18;
const EXHALE_COUNT = 40;
const RING_COUNT = 3;

/** One soft round glow, drawn once and stamped for every particle. */
function makeGlow(colour: string): HTMLCanvasElement {
  const size = 64;
  const glow = document.createElement("canvas");
  glow.width = glow.height = size;
  const context = glow.getContext("2d");
  if (context) {
    const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    gradient.addColorStop(0, `rgba(${colour}, 1)`);
    gradient.addColorStop(0.3, `rgba(${colour}, 0.55)`);
    gradient.addColorStop(1, `rgba(${colour}, 0)`);
    context.fillStyle = gradient;
    context.fillRect(0, 0, size, size);
  }
  return glow;
}

/**
 * The qi of the meditation: streams that gather into the core as the hero
 * breathes in, a ribbon that circles the body, rings and halos at the peak,
 * and a glow that disperses as he breathes out. A canvas over the sprite,
 * looping with `periodMs`; people who prefer reduced motion get a still aura.
 */
/**
 * `front` draws only what must show over his body (結丹's core glowing through his robe); the normal
 * layer sits behind him.
 */
export function QiBreathEffect({ look, periodMs, front = false }: { readonly look: QiBreathLook; readonly periodMs: number; readonly front?: boolean }): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return undefined;
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    // Vertical position of a point given as a fraction of the picture's height: some realms reach further above it.
    const topBleed = look.topBleed ?? QI_BLEED;
    const toBoxY = (fraction: number): number => (fraction + topBleed) / (1 + topBleed + QI_BLEED);
    const soft = { qi: makeGlow(look.qi), accent: makeGlow(look.accent), gold: makeGlow(look.gold) };
    let width = 0;
    let height = 0;
    let frame = 0;

    const resize = (): void => {
      const rect = canvas.getBoundingClientRect();
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      canvas.width = Math.round(width * ratio);
      canvas.height = Math.round(height * ratio);
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    resize();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    observer?.observe(canvas);

    const stamp = (image: HTMLCanvasElement, x: number, y: number, size: number, alpha: number): void => {
      if (alpha <= 0.01 || size <= 0.5) return;
      context.globalAlpha = Math.min(1, alpha);
      context.drawImage(image, x - size / 2, y - size / 2, size, size);
    };

    const ring = (cx: number, cy: number, radius: number, squash: number, rgb: string, alpha: number, line: number): void => {
      if (alpha <= 0.01) return;
      context.globalAlpha = Math.min(1, alpha);
      context.strokeStyle = `rgb(${rgb})`;
      context.lineWidth = line;
      context.beginPath();
      context.ellipse(cx, cy, radius, radius * squash, 0, 0, Math.PI * 2);
      context.stroke();
    };

    let wingPicture: HTMLImageElement | null = null;
    if (look.wingImage) {
      const picture = new Image();
      // A still (reduced-motion) aura is drawn once, so draw it again with the picture.
      picture.onload = () => { wingPicture = picture; if (reduced) draw(0); };
      picture.src = look.wingImage.src;
    }
    // 元嬰's nascent soul is a drawn picture too.
    let infantPicture: HTMLImageElement | null = null;
    if (look.signature === "infant" || look.soul !== undefined) {
      const picture = new Image();
      picture.onload = () => { infantPicture = picture; if (reduced) draw(0); };
      picture.src = "/assets/realm/nascent-infant.webp";
    }
    // 元嬰's sword is a drawn picture (tip to the right); the sword drawn in code stands in until it has loaded.
    let swordPicture: HTMLImageElement | null = null;
    if (look.signature === "infant" || look.soul !== undefined) {
      const picture = new Image();
      picture.onload = () => { swordPicture = picture; if (reduced) draw(0); };
      picture.src = "/assets/realm/spirit-sword.webp";
    }
    // 天人's silk scarves: one picture (anchored end left), tinted a few ways, drawn as waving slices.
    const SCARF_TINTS: readonly (string | null)[] = [null, "255, 196, 214", "180, 226, 255", "255, 226, 150"];
    const scarfPictures: (HTMLCanvasElement | HTMLImageElement | null)[] = [null, null, null, null];
    if (look.signature === "pillar") {
      const picture = new Image();
      picture.onload = () => {
        SCARF_TINTS.forEach((tint, index) => {
          if (!tint) { scarfPictures[index] = picture; return; }
          const tinted = document.createElement("canvas");
          tinted.width = picture.width;
          tinted.height = picture.height;
          const tintContext = tinted.getContext("2d");
          if (!tintContext) { scarfPictures[index] = picture; return; }
          tintContext.drawImage(picture, 0, 0);
          tintContext.globalCompositeOperation = "source-atop";
          tintContext.globalAlpha = 0.38;
          tintContext.fillStyle = `rgb(${tint})`;
          tintContext.fillRect(0, 0, tinted.width, tinted.height);
          scarfPictures[index] = tinted;
        });
        if (reduced) draw(0);
      };
      picture.src = "/assets/realm/pibo-scarf.webp";
    }
    // 半神's trident: a drawn picture (tips up) hovering beside him, with violet arcs crackling about it.
    let tridentPicture: HTMLImageElement | null = null;
    if (look.signature === "lightning") {
      const picture = new Image();
      picture.onload = () => { tridentPicture = picture; if (reduced) draw(0); };
      picture.src = "/assets/realm/trident.webp";
    }
    // 太古's dragon phantom: a long picture (head to the right) bent round him in a loop, drawn in slices.
    let dragonPicture: HTMLImageElement | null = null;
    if (look.signature === "bagua") {
      const picture = new Image();
      picture.onload = () => { dragonPicture = picture; if (reduced) draw(0); };
      picture.src = "/assets/realm/dragon-phantom.webp";
    }
    // 太古's dragon-pattern array, laid flat on the ground under him and turning slowly.
    let sealPicture: HTMLImageElement | null = null;
    if (look.signature === "bagua") {
      const picture = new Image();
      picture.onload = () => { sealPicture = picture; if (reduced) draw(0); };
      picture.src = "/assets/realm/dragon-seal.webp";
    }
    // 天尊's sun-shooting bow (tall, string on the right) and its fire arrows (tip to the right).
    let bowPicture: HTMLImageElement | null = null;
    let arrowPicture: HTMLImageElement | null = null;
    if (look.signature === "flame") {
      const bow = new Image();
      bow.onload = () => { bowPicture = bow; if (reduced) draw(0); };
      bow.src = "/assets/realm/sun-bow.webp";
      const arrow = new Image();
      arrow.onload = () => { arrowPicture = arrow; if (reduced) draw(0); };
      arrow.src = "/assets/realm/fire-arrow.webp";
    }
    // 太古's life-bound treasure: the dragon seal, floating beside him.
    let sealItem: HTMLImageElement | null = null;
    if (look.signature === "bagua") {
      const seal = new Image();
      seal.onload = () => { sealItem = seal; if (reduced) draw(0); };
      seal.src = "/assets/realm/dragon-seal-item.webp";
    }
    // 永恆's pet: a white-gold phoenix that drifts beside him.
    let phoenixPet: HTMLImageElement | null = null;
    if (look.signature === "eternal") {
      const bird = new Image();
      bird.onload = () => { phoenixPet = bird; if (reduced) draw(0); };
      bird.src = "/assets/realm/phoenix-pet.webp";
    }
    const hasSoul = look.signature === "infant" || look.soul !== undefined;
    const soulStage = Math.min(4, Math.max(1, look.signature === "infant" ? look.layer ?? 1 : look.soul ?? 1));
    const intensity = look.intensity ?? 1;
    // Low realms move only a trickle of qi; it grows steeply with the realm.
    const inhaleCount = Math.round(INHALE_COUNT * Math.min(1.4, intensity ** 1.5));
    const orbitCount = Math.round(ORBIT_COUNT * Math.min(1.4, intensity ** 2));
    const exhaleCount = Math.round(EXHALE_COUNT * Math.min(1.4, intensity ** 1.5));

    /** Short jagged line from (x, y) in a direction, for lightning. */
    const bolt = (x: number, y: number, angle: number, length: number, seed: number, alpha: number): void => {
      context.globalAlpha = Math.min(1, alpha);
      context.strokeStyle = `rgb(${look.accent})`;
      context.lineWidth = 1.8;
      context.beginPath();
      context.moveTo(x, y);
      for (let step = 1; step <= 5; step += 1) {
        const along = (length * step) / 5;
        const jitter = (hash01(seed, step) - 0.5) * length * 0.35;
        context.lineTo(x + Math.cos(angle) * along - Math.sin(angle) * jitter, y + Math.sin(angle) * along + Math.cos(angle) * jitter);
      }
      context.stroke();
    };

    /** The jade talismans of 築基 at a stage: one more per stage, hovering over the rune circle and bobbing. */
    const talismanSpots = (stageNo: number, cx: number, reach: number, unit: number, t: number): { x: number; y: number; tilt: number; baseY: number; angle: number; index: number }[] => {
      const groundY = height * toBoxY(0.93);
      const r = reach * 0.85;
      return PILLAR_ANGLES.slice(0, stageNo).map((deg, index) => {
        const a = (deg * Math.PI) / 180;
        const baseY = groundY + Math.sin(a) * r * 0.2;
        const hover = unit * (0.13 + 0.01 * stageNo) + Math.sin(t * 1.6 + index * 1.3) * unit * 0.012;
        return { x: cx + Math.cos(a) * r, y: baseY - hover, tilt: Math.sin(t * 1.1 + index) * 0.1, baseY, angle: deg, index };
      });
    };

    /** A rounded plaque path, centred on (0, 0). */
    const plaque = (w: number, h: number, corner: number): void => {
      context.beginPath();
      context.moveTo(-w / 2 + corner, -h / 2);
      context.lineTo(w / 2 - corner, -h / 2);
      context.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + corner);
      context.lineTo(w / 2, h / 2 - corner);
      context.quadraticCurveTo(w / 2, h / 2, w / 2 - corner, h / 2);
      context.lineTo(-w / 2 + corner, h / 2);
      context.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - corner);
      context.lineTo(-w / 2, -h / 2 + corner);
      context.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + corner, -h / 2);
      context.closePath();
    };

    /** Talismans standing in front of him (below the circle's middle) are drawn over his body. */
    const isFrontTalisman = (angle: number): boolean => Math.sin((angle * Math.PI) / 180) > 0.01;

    /** The strokes of the rune carved on a plaque w × h, centred on (0, 0). */
    const runeStrokes = (w: number, h: number): void => {
      context.beginPath();
      context.moveTo(0, -h * 0.32);
      context.lineTo(0, h * 0.3);
      context.moveTo(-w * 0.28, -h * 0.14);
      context.lineTo(w * 0.28, -h * 0.14);
      context.moveTo(-w * 0.22, h * 0.08);
      context.lineTo(w * 0.22, h * 0.08);
      context.moveTo(-w * 0.16, h * 0.24);
      context.lineTo(w * 0.16, h * 0.24);
    };

    /** The jade plaques themselves, drawn solid: back ones first. Veined jade with a bevel, a carved frame and rune, and a cord. */
    const talismans = (stageNo: number, cx: number, reach: number, unit: number, t: number, part: "back" | "front"): void => {
      const w = unit * 0.056;
      const h = unit * 0.1;
      [...talismanSpots(stageNo, cx, reach, unit, t)].filter(spot => isFrontTalisman(spot.angle) === (part === "front")).sort((one, two) => one.baseY - two.baseY).forEach(spot => {
        context.save();
        context.translate(spot.x, spot.y);
        context.rotate(spot.tilt);
        context.globalAlpha = 1;
        // The cord looping up from the hanging hole.
        context.strokeStyle = "#a83a2a";
        context.lineWidth = 1.4;
        context.beginPath();
        context.moveTo(0, -h / 2 + h * 0.07);
        context.bezierCurveTo(-w * 0.28, -h * 0.72, w * 0.28, -h * 0.72, 0, -h / 2 + h * 0.07);
        context.stroke();
        // The jade body.
        const jade = context.createLinearGradient(-w / 2, -h / 2, w / 2, h / 2);
        jade.addColorStop(0, "#74b79a");
        jade.addColorStop(0.5, "#3d836b");
        jade.addColorStop(1, "#1b4a3d");
        context.fillStyle = jade;
        plaque(w, h, w * 0.3);
        context.fill();
        context.save();
        plaque(w, h, w * 0.3);
        context.clip();
        // Veins and clouds in the stone, different on each plaque.
        for (let v = 0; v < 4; v += 1) {
          const seed = spot.index * 7 + v;
          const y1 = (hash01(seed, 91) - 0.5) * h;
          const y2 = (hash01(seed, 92) - 0.5) * h;
          context.strokeStyle = v % 2 === 0 ? "rgba(214, 255, 232, 0.26)" : "rgba(8, 44, 34, 0.3)";
          context.lineWidth = w * (0.07 + 0.08 * hash01(seed, 93));
          context.beginPath();
          context.moveTo(-w / 2, y1);
          context.bezierCurveTo(-w * 0.15, y1 + (hash01(seed, 94) - 0.5) * h * 0.5, w * 0.15, y2 + (hash01(seed, 95) - 0.5) * h * 0.5, w / 2, y2);
          context.stroke();
        }
        for (let v = 0; v < 3; v += 1) {
          const seed = spot.index * 5 + v;
          const cloud = context.createRadialGradient((hash01(seed, 96) - 0.5) * w, (hash01(seed, 97) - 0.5) * h, 0, (hash01(seed, 96) - 0.5) * w, (hash01(seed, 97) - 0.5) * h, w * 0.4);
          cloud.addColorStop(0, "rgba(196, 245, 218, 0.3)");
          cloud.addColorStop(1, "rgba(196, 245, 218, 0)");
          context.fillStyle = cloud;
          context.fillRect(-w / 2, -h / 2, w, h);
        }
        // A soft gloss slanting across the top left.
        const gloss = context.createLinearGradient(-w / 2, -h / 2, w * 0.2, h * 0.1);
        gloss.addColorStop(0, "rgba(255, 255, 255, 0.32)");
        gloss.addColorStop(1, "rgba(255, 255, 255, 0)");
        context.fillStyle = gloss;
        context.fillRect(-w / 2, -h / 2, w, h);
        context.restore();
        // Bevel: a light edge top left, a dark edge bottom right.
        context.lineWidth = 1.2;
        context.strokeStyle = "rgba(255, 255, 255, 0.35)";
        context.save();
        context.translate(-0.6, -0.6);
        plaque(w * 0.94, h * 0.95, w * 0.28);
        context.stroke();
        context.restore();
        context.strokeStyle = "rgba(0, 0, 0, 0.4)";
        context.save();
        context.translate(0.6, 0.6);
        plaque(w * 0.94, h * 0.95, w * 0.28);
        context.stroke();
        context.restore();
        // Gold rim, a carved inner frame, and studs in the corners.
        context.strokeStyle = "#b8943f";
        context.lineWidth = 1.8;
        plaque(w, h, w * 0.3);
        context.stroke();
        context.strokeStyle = "rgba(214, 178, 88, 0.6)";
        context.lineWidth = 1;
        plaque(w * 0.78, h * 0.84, w * 0.2);
        context.stroke();
        context.fillStyle = "#d3ae58";
        for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]] as const) {
          context.beginPath();
          context.arc(sx * w * 0.34, sy * h * 0.39, w * 0.038, 0, Math.PI * 2);
          context.fill();
        }
        // The rune sits in a dark recess, engraved in dull gold.
        context.fillStyle = "rgba(6, 30, 24, 0.5)";
        plaque(w * 0.5, h * 0.62, w * 0.1);
        context.fill();
        context.strokeStyle = "rgba(190, 150, 60, 0.85)";
        context.lineWidth = 2;
        context.lineCap = "round";
        runeStrokes(w, h);
        context.stroke();
        // The hanging hole.
        context.fillStyle = "#0e211b";
        context.strokeStyle = "#b8943f";
        context.lineWidth = 1.2;
        context.beginPath();
        context.arc(0, -h / 2 + h * 0.07, w * 0.065, 0, Math.PI * 2);
        context.fill();
        context.stroke();
        // A tassel hanging from the bottom.
        context.strokeStyle = "#b8943f";
        context.lineWidth = 1.4;
        context.beginPath();
        context.moveTo(0, h / 2);
        context.lineTo(0, h / 2 + h * 0.18);
        context.stroke();
        context.fillStyle = "#a83a2a";
        context.beginPath();
        context.moveTo(-w * 0.1, h / 2 + h * 0.18);
        context.lineTo(w * 0.1, h / 2 + h * 0.18);
        context.lineTo(w * 0.14, h / 2 + h * 0.36);
        context.lineTo(-w * 0.14, h / 2 + h * 0.36);
        context.closePath();
        context.fill();
        context.restore();
      });
    };

    /** The light on talismans: a halo, the rune glowing, a thread of light down to the circle. */
    const talismanGlow = (spots: { x: number; y: number; tilt: number; baseY: number }[], unit: number, breath: number): void => {
      spots.forEach(spot => {
        stamp(soft.gold, spot.x, spot.y, unit * 0.12, 0.07 + 0.08 * breath);
        plaqueRune(spot.x, spot.y, spot.tilt, unit, 0.3 + 0.25 * breath);
        context.globalAlpha = 0.1 + 0.08 * breath;
        context.strokeStyle = `rgb(${look.gold})`;
        context.lineWidth = 1.2;
        context.beginPath();
        context.moveTo(spot.x, spot.y + unit * 0.06);
        context.lineTo(spot.x, spot.baseY);
        context.stroke();
        stamp(soft.gold, spot.x, spot.baseY, unit * 0.05, 0.15 + 0.15 * breath);
      });
    };

    /** A carved rune glowing on a plaque, in light. */
    const plaqueRune = (x: number, y: number, tilt: number, unit: number, alpha: number): void => {
      context.save();
      context.translate(x, y);
      context.rotate(tilt);
      context.globalAlpha = alpha;
      context.strokeStyle = `rgb(${look.gold})`;
      context.lineWidth = 2;
      context.lineCap = "round";
      runeStrokes(unit * 0.056, unit * 0.1);
      context.stroke();
      context.restore();
    };

    /**
     * 元嬰's life-bound sword: it circles him on a flat orbit, behind his back for half the turn and in front
     * for the other half; `part` says which half this layer draws.
     */
    const spiritSword = (part: "back" | "front", stageNo: number, cx: number, cy: number, unit: number, t: number, stage: ReturnType<typeof qiStage>): void => {
      const orbitX = unit * 0.36;
      const orbitY = unit * 0.1;
      const aliveAt = (angle: number): { x: number; y: number; depth: number; heading: number } => ({
        x: cx + Math.cos(angle) * orbitX,
        y: cy - unit * 0.04 + Math.sin(angle) * orbitY,
        depth: Math.sin(angle),
        heading: Math.atan2(Math.cos(angle) * orbitY, -Math.sin(angle) * orbitX) - 0.2,
      });
      const angle = t * 0.9;
      const now = aliveAt(angle);
      const trail = 4 + stageNo * 2;
      // A trail of faint afterimages, in light, on this layer's half of the orbit.
      context.globalCompositeOperation = "lighter";
      for (let k = 1; k <= trail; k += 1) {
        const past = aliveAt(angle - k * 0.07);
        if ((past.depth > 0) !== (part === "front")) continue;
        stamp(soft.gold, past.x, past.y, unit * (0.06 - k * 0.003), 0.3 * (1 - k / (trail + 1)) * (0.7 + 0.3 * stage.breath));
      }
      if ((now.depth > 0) === (part === "front")) {
        const scale = 1 + 0.12 * now.depth;
        const length = unit * (0.17 + 0.012 * stageNo) * scale;
        const w = length * 0.13;
        stamp(soft.gold, now.x, now.y, length * 1.3, 0.2 + 0.1 * stage.breath);
        context.globalCompositeOperation = "source-over";
        if (swordPicture) {
          // The picture's tip is at the right and its tassel at the left; its middle sits a little behind the sword's centre.
          const picW = length * 1.7;
          const picH = (picW * swordPicture.height) / swordPicture.width;
          context.save();
          context.translate(now.x, now.y);
          context.rotate(now.heading);
          context.globalAlpha = 1;
          context.drawImage(swordPicture, -length * 0.1 - picW / 2, -picH / 2, picW, picH);
          context.restore();
        } else {
        context.save();
        context.translate(now.x, now.y);
        context.rotate(now.heading);
        context.globalAlpha = 1;
        // Tassel, grip and guard.
        context.strokeStyle = "#c2413a";
        context.lineWidth = 1.4;
        context.beginPath();
        context.moveTo(-length * 0.5, 0);
        context.quadraticCurveTo(-length * 0.62, w * 0.8, -length * 0.7, w * 0.4);
        context.stroke();
        context.fillStyle = "#6a4a1c";
        context.fillRect(-length * 0.5, -w * 0.17, length * 0.15, w * 0.34);
        context.fillStyle = "#d9b25a";
        context.fillRect(-length * 0.36, -w * 0.62, length * 0.035, w * 1.24);
        // The blade, a little curved at the tip, silver shading to pale violet, with a bright ridge.
        const steel = context.createLinearGradient(0, -w * 0.5, 0, w * 0.5);
        steel.addColorStop(0, "#fff0b8");
        steel.addColorStop(0.5, "#e2b852");
        steel.addColorStop(1, "#a87a24");
        context.fillStyle = steel;
        context.beginPath();
        context.moveTo(-length * 0.325, -w * 0.4);
        context.lineTo(length * 0.3, -w * 0.42);
        context.quadraticCurveTo(length * 0.46, -w * 0.3, length * 0.52, -w * 0.12);
        context.lineTo(length * 0.3, w * 0.4);
        context.lineTo(-length * 0.325, w * 0.4);
        context.closePath();
        context.fill();
        context.strokeStyle = "rgba(255, 255, 255, 0.85)";
        context.lineWidth = 1;
        context.beginPath();
        context.moveTo(-length * 0.3, 0);
        context.lineTo(length * 0.46, -w * 0.1);
        context.stroke();
        context.restore();
        }
        context.globalCompositeOperation = "lighter";
        stamp(soft.accent, now.x + Math.cos(now.heading) * length * (swordPicture ? 0.75 : 0.45), now.y + Math.sin(now.heading) * length * (swordPicture ? 0.75 : 0.45), unit * 0.04, 0.5 + 0.3 * stage.breath);
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    };

    /** Where 元嬰's nascent soul floats above his head at a stage (the picture's height is `s`). */
    const infantSpot = (stageNo: number, cx: number, unit: number, t: number, lift: number): { x: number; y: number; s: number; hx: number; hy: number; r: number } => {
      const s = unit * (0.23 + 0.01 * stageNo);
      const x = cx;
      const y = s / 2 + unit * 0.012 + Math.sin(t * 2) * unit * 0.006 - lift * unit * 0.012;
      return { x, y, s, hx: x, hy: y - s * 0.24, r: s * 0.2 };
    };

    /**
     * The nascent soul itself: a drawn picture of a tiny spirit-version of him, half-seen at the first stage and
     * solid by the last, where it sits on a small cloud.
     */
    const infantBody = (stageNo: number, cx: number, unit: number, t: number, stage: ReturnType<typeof qiStage>): void => {
      if (!infantPicture) return;
      const { x, y, s } = infantSpot(stageNo, cx, unit, t, stage.peak);
      const alpha = [0.5, 0.7, 0.88, 1][stageNo - 1]!;
      if (stageNo >= 4) {
        context.globalAlpha = 0.95;
        context.fillStyle = "rgba(250, 246, 255, 0.95)";
        for (const [dx, dy, w, h] of [[-0.34, 0.47, 0.26, 0.07], [0, 0.5, 0.36, 0.09], [0.34, 0.47, 0.26, 0.07], [-0.17, 0.44, 0.2, 0.07], [0.19, 0.44, 0.2, 0.07]] as const) {
          context.beginPath();
          context.ellipse(x + dx * s, y + dy * s, w * s, h * s, 0, 0, Math.PI * 2);
          context.fill();
        }
      }
      const w = (s * infantPicture.width) / infantPicture.height;
      context.globalAlpha = alpha * (0.9 + 0.1 * stage.breath);
      context.drawImage(infantPicture, x - w / 2, y - s / 2, w, s);
    };

    /** Where 凝氣's cushion sits, in canvas pixels. */
    const cushionSpot = (): { x: number; y: number; rx: number; ry: number } => {
      const rx = Math.min(width, height) * UNIT_SCALE * (0.19 + 0.012 * Math.min(10, Math.max(1, look.layer ?? 1)));
      return { x: width * toBox(0.5), y: height * toBoxY(0.885), rx, ry: rx * 0.27 };
    };

    /** A flower or bud on a short stem, at the cushion's rim. */
    const bloom = (x: number, y: number, size: number, open: boolean): void => {
      context.strokeStyle = "#3f7a30";
      context.lineWidth = 1.4;
      context.beginPath();
      context.moveTo(x, y);
      context.lineTo(x, y - size * 1.3);
      context.stroke();
      const hy = y - size * 1.5;
      if (open) {
        context.fillStyle = "#fff1f4";
        for (let k = 0; k < 5; k += 1) {
          const a = (k / 5) * Math.PI * 2 - Math.PI / 2;
          context.beginPath();
          context.arc(x + Math.cos(a) * size * 0.55, hy + Math.sin(a) * size * 0.55, size * 0.42, 0, Math.PI * 2);
          context.fill();
        }
        context.fillStyle = "#ffcf5a";
        context.beginPath();
        context.arc(x, hy, size * 0.32, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillStyle = "#f4a3bb";
        context.beginPath();
        context.ellipse(x, hy, size * 0.38, size * 0.58, 0, 0, Math.PI * 2);
        context.fill();
      }
    };

    /**
     * 凝氣's seat: a round grass cushion under him, drawn solid and once. It starts a dull, tired green and
     * turns fresh as the layers go up, sprouts from the fifth, buds on the eighth and flowers on the ninth.
     */
    const cushion = (layer: number): void => {
      const { x: cx, y, rx, ry } = cushionSpot();
      const fresh = (layer - 1) / 9;
      const unit = Math.min(width, height) * UNIT_SCALE;
      const thick = ry * 0.8;
      const light = mixHex("#e2d5ae", "#cbd9a2", fresh);
      const mid = mixHex("#c6b486", "#a3bc7a", fresh);
      const dark = mixHex("#9e8c5e", "#738f55", fresh);
      const deep = mixHex("#5e5238", "#425b35", fresh);
      context.globalAlpha = 1;
      // Shadow on the ground.
      context.fillStyle = "rgba(0, 0, 0, 0.38)";
      context.beginPath();
      context.ellipse(cx, y + thick + ry * 0.2, rx * 1.06, ry * 0.95, 0, 0, Math.PI * 2);
      context.fill();
      // The thick side wall, shaded like a cylinder and woven in bands.
      const wall = context.createLinearGradient(cx - rx, 0, cx + rx, 0);
      wall.addColorStop(0, deep);
      wall.addColorStop(0.3, mid);
      wall.addColorStop(0.6, dark);
      wall.addColorStop(1, deep);
      context.fillStyle = wall;
      context.beginPath();
      context.moveTo(cx - rx, y);
      context.lineTo(cx - rx, y + thick);
      context.ellipse(cx, y + thick, rx, ry, 0, Math.PI, 0, true);
      context.lineTo(cx + rx, y);
      context.closePath();
      context.fill();
      context.save();
      context.clip();
      context.strokeStyle = "rgba(0, 0, 0, 0.28)";
      context.lineWidth = 1.2;
      for (let band = 1; band <= 2; band += 1) {
        const by = y + (thick * band) / 3;
        context.beginPath();
        context.ellipse(cx, by, rx, ry, 0, 0, Math.PI);
        context.stroke();
        // Short stitches across the band, offset on alternate bands like plaited straw.
        const step = rx * 0.2;
        for (let k = -5; k <= 5; k += 1) {
          const sx = cx + (k + (band % 2) * 0.5) * step;
          if (Math.abs(sx - cx) >= rx) continue;
          const sy = by + Math.sqrt(1 - ((sx - cx) / rx) ** 2) * ry;
          context.beginPath();
          context.moveTo(sx, sy);
          context.lineTo(sx, sy - thick / 3);
          context.stroke();
        }
      }
      context.restore();
      // The top: a flat spiral of coiled straw, each coil a plaited band.
      const top = context.createRadialGradient(cx - rx * 0.2, y - ry * 0.3, rx * 0.05, cx, y, rx);
      top.addColorStop(0, light);
      top.addColorStop(0.65, mid);
      top.addColorStop(1, dark);
      context.fillStyle = top;
      context.beginPath();
      context.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
      const coils = 6;
      for (let coil = 0; coil < coils; coil += 1) {
        const f = 1 - (coil + 0.5) / (coils + 0.4);
        context.strokeStyle = coil % 2 === 0 ? "rgba(0, 0, 0, 0.2)" : "rgba(255, 255, 255, 0.18)";
        context.lineWidth = Math.max(2, (ry * 0.8) / coils);
        context.beginPath();
        context.ellipse(cx, y, rx * f, ry * f, 0, 0, Math.PI * 2);
        context.stroke();
        // Plait marks along the coil, slanted.
        context.strokeStyle = "rgba(60, 50, 20, 0.35)";
        context.lineWidth = 1;
        const marks = 10 + coil * 4;
        for (let k = 0; k < marks; k += 1) {
          const a = (k / marks) * Math.PI * 2 + coil * 0.3;
          const ox = cx + Math.cos(a) * rx * f;
          const oy = y + Math.sin(a) * ry * f;
          context.beginPath();
          context.moveTo(ox - Math.sin(a) * rx * 0.03, oy + Math.cos(a) * ry * 0.06);
          context.lineTo(ox + Math.sin(a) * rx * 0.03, oy - Math.cos(a) * ry * 0.06);
          context.stroke();
        }
      }
      // The rim: a twisted straw rope round the top edge.
      context.strokeStyle = dark;
      context.lineWidth = 3;
      context.beginPath();
      context.ellipse(cx, y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      context.strokeStyle = "rgba(255, 255, 255, 0.28)";
      context.lineWidth = 1;
      context.setLineDash([3, 4]);
      context.beginPath();
      context.ellipse(cx, y, rx * 0.985, ry * 0.97, 0, Math.PI * 0.95, Math.PI * 2.05);
      context.stroke();
      context.setLineDash([]);
      // A tufted button where the coil starts.
      context.fillStyle = deep;
      context.beginPath();
      context.ellipse(cx, y, rx * 0.07, ry * 0.07, 0, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = "rgba(255, 255, 255, 0.35)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(cx - rx * 0.05, y);
      context.lineTo(cx + rx * 0.05, y);
      context.moveTo(cx, y - ry * 0.05);
      context.lineTo(cx, y + ry * 0.05);
      context.stroke();
      // Sprouts along the front rim, two more each layer from the fourth; buds and flowers rise from three of them.
      if (layer >= 4) {
        const blades = Math.min(10, (layer - 3) * 2);
        for (let k = 0; k < blades; k += 1) {
          const a = Math.PI * (0.08 + (0.84 * k) / Math.max(1, blades - 1));
          const bx = cx + Math.cos(a) * rx * 0.96;
          const by = y + Math.sin(a) * ry * 0.96;
          const lean = Math.cos(a) * unit * 0.012;
          context.strokeStyle = k % 2 === 0 ? "#6c9a4c" : "#8cb862";
          context.lineWidth = 2.4;
          context.beginPath();
          context.moveTo(bx - unit * 0.006, by);
          context.quadraticCurveTo(bx, by - unit * 0.035, bx + lean, by - unit * 0.07);
          context.moveTo(bx + unit * 0.006, by);
          context.quadraticCurveTo(bx + lean * 0.5, by - unit * 0.025, bx + lean * 1.6, by - unit * 0.05);
          context.stroke();
        }
      }
      if (layer >= 8) {
        const spots = [0.1, 0.5, 0.9];
        spots.forEach((fraction, index) => {
          const a = Math.PI * fraction;
          bloom(cx + Math.cos(a) * rx * 1.0, y + Math.sin(a) * ry * 1.0, unit * (index === 1 ? 0.05 : 0.045), layer >= 9);
        });
      }
    };

    /** 元嬰's nascent soul's light: a soft glow, a halo from the third stage with a thread back to his crown, and at 大圓滿 four soul-flames circling it. */
    const infantLight = (stageNo: number, phase: number, stage: ReturnType<typeof qiStage>, cx: number, unit: number, t: number): void => {
      // The nascent soul's light: a soft glow, a halo from the third stage with a thread of light back to his crown, and at 大圓滿 four soul-flames circling it.
      const soul = infantSpot(stageNo, cx, unit, t, stage.peak);
      stamp(soft.gold, soul.hx, soul.hy, unit * (0.2 + 0.03 * stageNo), 0.1 + 0.03 * stageNo + 0.1 * stage.peak);
      if (stageNo >= 3) {
        ring(soul.hx, soul.hy, soul.r * 1.6, 1, look.accent, 0.28 + 0.25 * stage.breath, 1.8);
        const crownY = height * toBoxY(0.1);
        const bottomY = soul.y + soul.s * 0.55;
        context.globalAlpha = 0.2 + 0.2 * stage.breath;
        context.strokeStyle = `rgb(${look.accent})`;
        context.lineWidth = 1.2;
        context.beginPath();
        context.moveTo(cx, crownY);
        context.quadraticCurveTo(cx + Math.sin(t) * unit * 0.02, (crownY + bottomY) / 2, cx, bottomY);
        context.stroke();
        for (let k = 0; k < 3; k += 1) {
          const u = (phase * 1.2 + k / 3) % 1;
          stamp(soft.gold, cx, crownY + (bottomY - crownY) * (1 - u), unit * 0.03, 0.8 * Math.sin(Math.PI * u));
        }
      }
      if (stageNo >= 4) {
        ring(soul.hx, soul.hy, soul.r * 1.95, 1, look.gold, 0.2 + 0.2 * stage.breath, 1.2);
        for (let k = 0; k < 4; k += 1) {
          const a = t * 1.3 + (k / 4) * Math.PI * 2;
          const fx = soul.x + Math.cos(a) * soul.s * 0.85;
          const fy = soul.y + Math.sin(a) * soul.s * 0.4;
          stamp(soft.qi, fx, fy, unit * 0.05, 0.7);
          stamp(soft.accent, fx, fy, unit * 0.02, 0.8);
        }
      }

    };

    /** The sign of the realm, drawn under the streams and over the aura. */
    const signature = (phase: number, stage: ReturnType<typeof qiStage>, cx: number, cy: number, reach: number, unit: number): void => {
      const groundY = height * toBoxY(0.93);
      const t = phase * Math.PI * 2;
      switch (look.signature) {
        case "wisps": {
          const layer = Math.min(10, Math.max(1, look.layer ?? 1));
          const seat = cushionSpot();
          // Thin threads of qi creep along the ground from both sides, then curl up into the dantian.
          // More threads, faster and with longer tails, as the layers go up.
          const threads = WISP_THREADS[layer - 1]!;
          const tails = 4 + layer;
          const speed = 0.7 + 0.08 * layer;
          for (let k = 0; k < threads; k += 1) {
            const side = k % 2 === 0 ? -1 : 1;
            const lane = hash01(k, 71);
            const sx = cx + side * reach * (0.85 + 0.35 * lane);
            const sy = groundY - unit * 0.02 * lane;
            const mx = cx + side * reach * (0.3 + 0.2 * hash01(k, 72));
            const my = groundY - (groundY - cy) * (0.15 + 0.2 * hash01(k, 73));
            const ex = cx;
            const ey = cy + unit * 0.03;
            // The thread's path shows faintly, so each extra thread can be counted.
            context.globalAlpha = (0.1 + 0.14 * stage.breath) * (0.5 + 0.05 * layer);
            context.strokeStyle = `rgb(${look.qi})`;
            context.lineWidth = 1.6;
            context.beginPath();
            context.moveTo(sx, sy);
            context.quadraticCurveTo(mx, my, ex, ey);
            context.stroke();
            const head = (phase * speed + hash01(k, 74)) % 1;
            for (let tail = 0; tail < tails; tail += 1) {
              const u = head - tail * 0.028;
              if (u <= 0 || u >= 1) continue;
              const v = 1 - u;
              const x = v * v * sx + 2 * v * u * mx + u * u * ex;
              const y = v * v * sy + 2 * v * u * my + u * u * ey;
              const fade = (1 - tail / tails) * Math.sin(Math.PI * u);
              stamp(tail === 0 ? soft.accent : soft.qi, x, y, unit * (0.05 + 0.004 * layer - Math.min(tail, 8) * 0.004), (0.4 + 0.3 * stage.breath) * fade);
            }
          }
          // Qi gathers above his head: a cloud that swells with the layer, and one orb of qi per layer circling it.
          const headY = height * toBoxY(0.13);
          const cloudY = height * toBoxY(0.04);
          const gather = layer / 10;
          stamp(soft.qi, cx, cloudY, unit * (0.16 + 0.3 * gather), 0.05 + 0.04 * stage.breath + 0.12 * gather * (0.6 + 0.4 * stage.breath));
          if (layer >= 4) stamp(soft.accent, cx, cloudY + unit * 0.02, unit * (0.1 + 0.18 * gather), 0.04 + 0.1 * gather);
          // One orb of qi turns above his head for each layer: one at the first layer, ten at the tenth, always all in view.
          const orbitR = unit * (0.1 + 0.006 * layer);
          for (let k = 0; k < layer; k += 1) {
            const a = t * 0.6 + (k / layer) * Math.PI * 2;
            const x = cx + Math.cos(a) * orbitR;
            const y = cloudY + Math.sin(a) * orbitR * 0.3 + Math.sin(t * 2 + k) * unit * 0.008;
            stamp(soft.gold, x, y, unit * 0.05, 0.18 + 0.1 * stage.breath);
            stamp(soft.accent, x, y, unit * 0.026, 0.55);
          }
          // A light lingers in the dantian from the second layer, brighter and wider each layer.
          if (layer >= 2) {
            const glow = (layer - 1) / 9;
            stamp(soft.gold, cx, cy + unit * 0.03, unit * (0.08 + 0.2 * glow), (0.05 + 0.25 * stage.breath) * (0.3 + 0.7 * glow));
          }
          // The ninth layer lights the ground round the seat; the tenth lets his qi spill softly outward.
          if (layer >= 9) {
            ring(seat.x, seat.y, seat.rx * 1.3, 0.27, look.accent, 0.12 + 0.15 * stage.breath, 2);
            stamp(soft.qi, seat.x, seat.y, seat.rx * 2.8, 0.07 + 0.05 * stage.breath);
          }
          if (layer >= 10) {
            stamp(soft.gold, cx, cy, reach * (1.5 + 0.3 * stage.breath), 0.07 + 0.05 * stage.breath);
            ring(cx, cy, reach * (0.7 + 0.2 * stage.breath), 0.8, look.gold, 0.15 + 0.15 * stage.breath, 2);
          }
          break;
        }
        case "runes": {
          // A rune octagon on the ground, turning slowly, with jade talismans (1 more per stage) hovering round it.
          const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
          const r = reach * 0.85;
          context.globalAlpha = 0.2 + 0.06 * stageNo + (0.2 + 0.05 * stageNo) * stage.breath;
          context.strokeStyle = `rgb(${look.gold})`;
          context.lineWidth = 2;
          context.beginPath();
          for (let k = 0; k <= 8; k += 1) {
            const a = t * 0.25 + (k / 8) * Math.PI * 2;
            const x = cx + Math.cos(a) * r;
            const y = groundY + Math.sin(a) * r * 0.2;
            if (k === 0) context.moveTo(x, y); else context.lineTo(x, y);
          }
          context.stroke();
          for (let k = 0; k < 8; k += 1) {
            const a = t * 0.25 + ((k + 0.5) / 8) * Math.PI * 2;
            stamp(soft.gold, cx + Math.cos(a) * r * 0.92, groundY + Math.sin(a) * r * 0.18, unit * 0.06, 0.25 + 0.08 * stageNo + 0.35 * stage.breath);
          }
          // From the third stage a smaller rune ring turns the other way inside it.
          if (stageNo >= 3) {
            const inner = r * 0.55;
            context.globalAlpha = 0.3 + 0.3 * stage.breath;
            context.beginPath();
            for (let k = 0; k <= 8; k += 1) {
              const a = -t * 0.4 + (k / 8) * Math.PI * 2;
              const x = cx + Math.cos(a) * inner;
              const y = groundY + Math.sin(a) * inner * 0.2;
              if (k === 0) context.moveTo(x, y); else context.lineTo(x, y);
            }
            context.stroke();
            for (let k = 0; k < 8; k += 1) {
              const a = -t * 0.4 + ((k + 0.5) / 8) * Math.PI * 2;
              stamp(soft.gold, cx + Math.cos(a) * inner * 0.92, groundY + Math.sin(a) * inner * 0.18, unit * 0.045, 0.3 + 0.4 * stage.breath);
            }
          }
          // Each plaque glows with its carved rune and a soft halo, and a faint thread of light ties it to the circle; at the last stage arcs of light join the plaques.
          const spots = talismanSpots(stageNo, cx, reach, unit, t);
          talismanGlow(spots.filter(spot => !isFrontTalisman(spot.angle)), unit, stage.breath);
          if (stageNo >= 4) {
            const ring = [...spots].sort((one, two) => one.angle - two.angle);
            context.strokeStyle = `rgb(${look.accent})`;
            context.lineWidth = 2;
            context.globalAlpha = 0.25 + 0.3 * stage.breath;
            ring.forEach((spot, index) => {
              const next = ring[(index + 1) % ring.length]!;
              context.beginPath();
              context.moveTo(spot.x, spot.y);
              context.quadraticCurveTo((spot.x + next.x) / 2, Math.min(spot.y, next.y) - unit * 0.06, next.x, next.y);
              context.stroke();
            });
          }
          break;
        }
        case "core": {
          // Two arms of qi, gold (yang) and violet (yin), spiral into the belly together, longer and denser at each stage.
          const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
          const belly = { x: cx + unit * 0.024, y: cy + unit * 0.02 };
          stamp(soft.gold, belly.x, belly.y, reach * (0.55 + 0.1 * stageNo + 0.1 * stage.breath), 0.07 + 0.04 * stageNo + 0.08 * stage.peak);
          const motes = 3 + stageNo * 2;
          for (let arm = 0; arm < 2; arm += 1) {
            for (let k = 0; k < motes; k += 1) {
              const u = (phase * 1.1 + k / motes) % 1;
              const radius = reach * 1.05 * (1 - u) ** 1.2;
              const angle = arm * Math.PI + u * 3.4 + t * 0.2;
              const x = belly.x + Math.cos(angle) * radius;
              const y = belly.y + Math.sin(angle) * radius * 0.62;
              const fade = Math.sin(Math.PI * Math.min(1, u * 1.15)) ** 0.8;
              stamp(arm === 0 ? soft.gold : soft.qi, x, y, unit * (0.03 + 0.03 * (1 - u)), 0.85 * fade);
              if (k % 2 === 0) stamp(soft.accent, x, y, unit * 0.014, 0.8 * fade);
            }
          }
          break;
        }
        case "infant": {
          infantLight(Math.min(4, Math.max(1, look.layer ?? 1)), phase, stage, cx, unit, t);
          break;
        }
        case "pillar": {
          // Light pillars like those seen in a winter sky: several thin soft streaks of different colours and heights,
          // shimmering. One more streak at every stage (4, 5, 6, 7).
          const BEAMS = [
            { dx: 0.0, w: 0.16, top: 0.0, color: "255, 244, 214", a: 0.5, rate: 1.0 },
            { dx: -0.2, w: 0.07, top: 0.12, color: "150, 200, 255", a: 0.62, rate: 1.4 },
            { dx: 0.22, w: 0.08, top: 0.08, color: "255, 200, 110", a: 0.6, rate: 1.1 },
            { dx: -0.09, w: 0.05, top: 0.2, color: "255, 255, 255", a: 0.55, rate: 1.7 },
            { dx: 0.1, w: 0.05, top: 0.18, color: "190, 170, 255", a: 0.5, rate: 1.3 },
            { dx: -0.31, w: 0.05, top: 0.3, color: "255, 190, 210", a: 0.4, rate: 0.9 },
            { dx: 0.32, w: 0.05, top: 0.28, color: "170, 235, 220", a: 0.4, rate: 1.6 },
          ] as const;
          const beamCount = 3 + Math.min(4, Math.max(1, look.layer ?? 1));
          for (let k = 0; k < beamCount; k += 1) {
            const beam = BEAMS[k];
            const bw = reach * beam.w * 1.4 * (1 + 0.12 * stage.breath);
            const bx = cx + reach * beam.dx * 2;
            const top = groundY * beam.top;
            const shimmer = 0.75 + 0.25 * Math.sin(phase * Math.PI * 2 * beam.rate + k * 1.9);
            const gradient = context.createLinearGradient(0, top, 0, groundY);
            gradient.addColorStop(0, `rgba(${beam.color}, 0)`);
            gradient.addColorStop(0.35, `rgba(${beam.color}, ${beam.a})`);
            gradient.addColorStop(0.85, `rgba(${beam.color}, ${beam.a * 0.7})`);
            gradient.addColorStop(1, `rgba(${beam.color}, 0)`);
            // Soft sides: a bright core with a wider faint skirt either side.
            for (const [scale, weight] of [[0.3, 1], [1, 0.6], [2.4, 0.14]] as const) {
              context.globalAlpha = Math.min(1, 0.4 * weight * shimmer * (1 + 0.5 * stage.peak));
              context.fillStyle = gradient;
              context.fillRect(bx - (bw * scale) / 2, top, bw * scale, groundY - top);
            }
          }
          // Tiny motes drift up each streak, and a glint sits where it begins to fade in.
          for (let k = 0; k < beamCount; k += 1) {
            const beam = BEAMS[k];
            const bx = cx + reach * beam.dx * 2;
            const top = groundY * beam.top;
            stamp(soft.accent, bx, top + (groundY - top) * 0.3, unit * 0.035, 0.45 * (0.7 + 0.3 * Math.sin(phase * 12 + k)));
            for (let m = 0; m < 3; m += 1) {
              const rise = (phase * 2 + hash01(k * 3 + m, 41)) % 1;
              stamp(soft.accent, bx + (hash01(k * 3 + m, 42) - 0.5) * reach * beam.w * 2, groundY - rise * (groundY - top), unit * 0.02, 0.9 * Math.sin(rise * Math.PI));
            }
          }
          stamp(soft.gold, cx, groundY, reach * 0.5, 0.3 + 0.12 * stage.breath);
          for (let k = 0; k < 10; k += 1) {
            const rise = (phase * 1.5 + hash01(k, 31)) % 1;
            stamp(soft.accent, cx + (hash01(k, 32) - 0.5) * reach * 0.8, groundY - rise * groundY, unit * 0.03, 0.8 * (1 - rise));
          }
          break;
        }
        case "lightning": {
          // Small forked arcs flicker round his body, a few at a time, kept well inside the picture.
          const flick = Math.floor(phase * 40);
          for (let k = 0; k < 3; k += 1) {
            const seed = flick * 7 + k;
            if (hash01(seed, 41) > 0.45) continue;
            const a = hash01(seed, 42) * Math.PI * 2;
            const sx = cx + Math.cos(a) * unit * 0.2;
            const sy = cy - unit * 0.05 + Math.sin(a) * unit * 0.2;
            const length = unit * (0.07 + 0.07 * hash01(seed, 43));
            forkBolt(sx, sy, sx + Math.cos(a) * length, sy + Math.sin(a) * length, seed, 0.85, 0.5, 1);
          }
          stamp(soft.qi, cx, cy, reach * 1.4, 0.1 + 0.15 * (Math.floor(phase * 40) % 3 === 0 ? 1 : 0));
          break;
        }
        case "flame": {
          // Tongues of flame rise round his body.
          // Kept to his sides and above him, where the body does not hide them.
          for (let k = 0; k < 40; k += 1) {
            const rise = (phase * 2 + hash01(k, 51)) % 1;
            const left = k % 2 === 0;
            const side = (left ? -1 : 1) * reach * (0.55 + hash01(k, 52) * 0.45);
            const x = cx + side * (1 - rise * 0.45) + Math.sin(rise * 8 + k) * reach * 0.05;
            const y = groundY - rise * reach * 2;
            stamp(k % 3 === 0 ? soft.gold : soft.qi, x, y, unit * (0.16 - rise * 0.1), (1 - rise) * (0.6 + 0.4 * stage.breath));
          }
          break;
        }
        case "bagua": {
          // A turning ring of eight trigrams.
          const r = reach * 0.95;
          context.strokeStyle = `rgb(${look.gold})`;
          context.lineWidth = 2;
          // Two more trigrams at every stage (2, 4, 6, 8).
          const trigrams = 2 * Math.min(4, Math.max(1, look.layer ?? 4));
          for (let k = 0; k < trigrams; k += 1) {
            const a = t * -0.2 + (k / trigrams) * Math.PI * 2;
            const x = cx + Math.cos(a) * r * 0.91;
            const y = cy + Math.sin(a) * r * 0.91 * 0.45;
            context.globalAlpha = 0.5 + 0.4 * stage.breath;
            for (let line = 0; line < 3; line += 1) {
              const broken = ((k >> line) & 1) === 1;
              const half = unit * 0.022;
              const ly = y - unit * 0.016 + line * unit * 0.016;
              context.beginPath();
              if (broken) {
                context.moveTo(x - half, ly); context.lineTo(x - half * 0.25, ly);
                context.moveTo(x + half * 0.25, ly); context.lineTo(x + half, ly);
              } else {
                context.moveTo(x - half, ly); context.lineTo(x + half, ly);
              }
              context.stroke();
            }
          }
          break;
        }
        case "stars": {
          // Stars wheel round him on a wide ellipse, joined by faint lines.
          const points: [number, number][] = [];
          for (let k = 0; k < 14; k += 1) {
            const a = t * 0.3 + hash01(k, 61) * Math.PI * 2;
            const r = reach * (0.7 + hash01(k, 62) * 0.45);
            const x = cx + Math.cos(a) * r;
            const y = cy - reach * 0.2 + Math.sin(a) * r * 0.5;
            points.push([x, y]);
            const twinkle = 0.6 + 0.4 * Math.sin(phase * Math.PI * 12 + k);
            stamp(k % 4 === 0 ? soft.gold : soft.accent, x, y, unit * 0.08, twinkle);
            stamp(soft.accent, x, y, unit * 0.03, 1);
          }
          context.globalAlpha = 0.25 + 0.25 * stage.breath;
          context.strokeStyle = `rgb(${look.accent})`;
          context.lineWidth = 1;
          context.beginPath();
          points.slice(0, 7).forEach(([x, y], k) => (k === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
          context.stroke();
          break;
        }
        case "eternal": {
          // A great clock-face of light turns behind him: fine tick marks, a counter-turning ring of marks, and two slow hands,
          // the minute hand running backwards. Time itself is unwound around him.
          const hx = cx;
          const hy = height * toBoxY(0.4);
          const R = reach * 0.9;
          const glow = 0.55 + 0.35 * stage.breath;
          context.lineCap = "round";
          stamp(soft.gold, hx, hy, R * 1.25, 0.13 * glow + 0.1 * stage.peak);
          // Outer ring with 60 ticks (a longer one every fifth, a bright star at twelve).
          context.strokeStyle = `rgb(${look.gold})`;
          context.globalAlpha = 0.5 * glow;
          context.lineWidth = 1.3;
          context.beginPath(); context.arc(hx, hy, R, 0, Math.PI * 2); context.stroke();
          context.globalAlpha = 0.25 * glow;
          context.beginPath(); context.arc(hx, hy, R * 0.96, 0, Math.PI * 2); context.stroke();
          for (let k = 0; k < 60; k += 1) {
            const a = t * 0.06 + (k / 60) * Math.PI * 2;
            const long = k % 5 === 0;
            const inner = R * (long ? 0.9 : 0.94);
            context.globalAlpha = (long ? 0.85 : 0.45) * glow;
            context.lineWidth = long ? 1.8 : 1;
            context.beginPath();
            context.moveTo(hx + Math.cos(a) * inner, hy + Math.sin(a) * inner);
            context.lineTo(hx + Math.cos(a) * R * 0.99, hy + Math.sin(a) * R * 0.99);
            context.stroke();
            if (long) stamp(soft.gold, hx + Math.cos(a) * R, hy + Math.sin(a) * R, unit * 0.03, 0.55 * glow);
          }
          // A middle ring of twelve small diamonds turning the other way.
          context.strokeStyle = `rgb(${look.accent})`;
          context.globalAlpha = 0.3 * glow;
          context.lineWidth = 1;
          context.beginPath(); context.arc(hx, hy, R * 0.8, 0, Math.PI * 2); context.stroke();
          for (let k = 0; k < 12; k += 1) {
            const a = -t * 0.1 + (k / 12) * Math.PI * 2;
            const x = hx + Math.cos(a) * R * 0.8;
            const y = hy + Math.sin(a) * R * 0.8;
            const d = unit * 0.016;
            context.globalAlpha = 0.8 * glow;
            context.fillStyle = `rgb(${look.accent})`;
            context.beginPath();
            context.moveTo(x, y - d * 1.4); context.lineTo(x + d, y); context.lineTo(x, y + d * 1.4); context.lineTo(x - d, y);
            context.closePath(); context.fill();
          }
          // The inner ring, broken into long arcs that drift apart and together.
          context.strokeStyle = `rgb(${look.gold})`;
          context.lineWidth = 1.6;
          for (let k = 0; k < 4; k += 1) {
            const start = t * 0.14 * (k % 2 ? -1 : 1) + k * Math.PI / 2;
            context.globalAlpha = 0.5 * glow;
            context.beginPath(); context.arc(hx, hy, R * 0.6, start, start + Math.PI * 0.38); context.stroke();
          }
          // The hands: hours forward, minutes backwards, each ending in a bright star.
          const hands: ReadonlyArray<readonly [number, number, number]> = [[t * 0.05 - 1.2, 0.46, 2.6], [-t * 0.35 + 0.8, 0.7, 1.6]];
          hands.forEach(([a, length, width]) => {
            const x = hx + Math.cos(a) * R * length;
            const y = hy + Math.sin(a) * R * length;
            const line = context.createLinearGradient(hx, hy, x, y);
            line.addColorStop(0, `rgba(${look.gold}, 0)`);
            line.addColorStop(1, `rgba(${look.accent}, 0.95)`);
            context.globalAlpha = 0.8 * glow;
            context.strokeStyle = line;
            context.lineWidth = width;
            context.beginPath(); context.moveTo(hx, hy); context.lineTo(x, y); context.stroke();
            stamp(soft.gold, x, y, unit * 0.06, 0.9 * glow);
            stamp(soft.accent, x, y, unit * 0.025, 1);
          });
          // Light rising: feather-light motes lift off him and dissolve high up, the way a soul ascends.
          for (let k = 0; k < 34; k += 1) {
            const life = (t / (Math.PI * 2) * 0.35 * (0.7 + 0.6 * hash01(k, 71)) + hash01(k, 72)) % 1;
            const x = cx + (hash01(k, 73) - 0.5) * reach * 1.7 + Math.sin(t * 0.7 + k) * unit * 0.03;
            const y = height * toBoxY(0.85) - life * height * 0.95;
            const fade = Math.sin(life * Math.PI) ** 1.4;
            stamp(k % 4 === 0 ? soft.gold : soft.accent, x, y, unit * (0.014 + 0.03 * hash01(k, 74)), 0.8 * fade);
          }
          break;
        }
        default:
          break;
      }
    };

    /**
     * A feather rooted at (x, y), pointing along `angle`. "light" is a slim glowing vane, "flame" a vane whose
     * tip licks like fire, "crystal" a faceted see-through shard, "feather" and "seraph" a full vane with a
     * quill (gold-rimmed for "seraph").
     */
    const feather = (x: number, y: number, angle: number, length: number, width: number, kind: WingStyle["kind"], alpha: number, flicker: number): void => {
      const ux = Math.cos(angle);
      const uy = Math.sin(angle);
      const nx = -uy * width;
      const ny = ux * width;
      const at = (along: number, across: number): [number, number] => [x + ux * length * along + nx * across, y + uy * length * along + ny * across];
      context.globalAlpha = Math.min(1, alpha);
      context.beginPath();
      if (kind === "crystal") {
        context.moveTo(...at(0, 0));
        context.lineTo(...at(0.35, 0.85));
        context.lineTo(...at(1, 0.1));
        context.lineTo(...at(0.4, -0.75));
      } else if (kind === "flame") {
        const lick = Math.sin(flicker) * 0.35;
        context.moveTo(...at(0, 0.3));
        context.bezierCurveTo(...at(0.35, 0.95), ...at(0.7, 0.8), ...at(0.86, 0.35 + lick));
        context.quadraticCurveTo(...at(1.12, lick * 1.5), ...at(0.9, -0.3 + lick));
        context.bezierCurveTo(...at(0.7, -0.7), ...at(0.35, -0.8), ...at(0, -0.3));
      } else {
        const slim = kind === "light" ? 0.6 : 1;
        context.moveTo(...at(0, 0.25 * slim));
        context.bezierCurveTo(...at(0.3, 0.9 * slim), ...at(0.8, slim), ...at(0.94, 0.55 * slim));
        context.quadraticCurveTo(...at(1.04, 0), ...at(0.94, -0.45 * slim));
        context.bezierCurveTo(...at(0.8, -0.8 * slim), ...at(0.3, -0.7 * slim), ...at(0, -0.25 * slim));
      }
      context.closePath();
      const shade = context.createLinearGradient(x, y, x + ux * length, y + uy * length);
      if (kind === "flame") {
        shade.addColorStop(0, `rgba(${look.qi}, 0.95)`);
        shade.addColorStop(0.6, `rgba(${look.gold}, 0.9)`);
        shade.addColorStop(1, "rgba(255, 244, 200, 0.95)");
      } else if (kind === "crystal") {
        shade.addColorStop(0, `rgba(${look.qi}, 0.55)`);
        shade.addColorStop(1, `rgba(${look.accent}, 0.75)`);
      } else {
        shade.addColorStop(0, `rgba(${look.qi}, ${kind === "light" ? 0.6 : 0.95})`);
        shade.addColorStop(0.7, `rgba(${look.accent}, 0.9)`);
        shade.addColorStop(1, "rgba(255, 255, 255, 0.95)");
      }
      context.fillStyle = shade;
      context.fill();
      context.strokeStyle = kind === "seraph" ? `rgba(${look.gold}, 0.95)` : `rgba(${look.accent}, 0.9)`;
      context.lineWidth = kind === "seraph" || kind === "crystal" ? 1.3 : 1;
      context.stroke();
      if (kind === "feather" || kind === "seraph" || kind === "crystal") {
        context.globalAlpha = Math.min(1, alpha * 0.7);
        context.strokeStyle = `rgb(${kind === "crystal" ? look.accent : look.gold})`;
        context.lineWidth = 0.9;
        context.beginPath();
        context.moveTo(...at(0.02, 0));
        context.lineTo(...at(kind === "crystal" ? 0.95 : 0.88, kind === "crystal" ? 0.1 : 0));
        context.stroke();
      }
    };

    /** The wings on his back (from 半神), grander with each realm. (The lotus seat is a picture, see CultivatingCharacter.) */
    const adornments = (phase: number, stage: ReturnType<typeof qiStage>, cx: number, reach: number, unit: number): void => {
      const groundY = height * toBoxY(0.93);
      const t = phase * Math.PI * 2;
      if (wingPicture && look.wingImage) {
        // The drawn wings, rooted at his upper back; each half beats on its own hinge at the root.
        const size = reach * look.wingImage.width;
        const rootX = cx;
        const rootY = height * toBoxY(0.54);
        const beat = 1 - (Math.sin(t * 2) * 0.05 + stage.breath * 0.05);
        const half = wingPicture.width / 2;
        context.globalAlpha = 0.95;
        for (const side of [-1, 1]) {
          context.save();
          context.translate(rootX, rootY);
          context.scale(beat, 1 + (1 - beat) * 0.4);
          context.drawImage(wingPicture, side < 0 ? 0 : half, 0, half, wingPicture.height, side < 0 ? -size / 2 : 0, -size * look.wingImage.rootY, size / 2, size);
          context.restore();
        }
        // An outer halo: the wings drawn again with a cold glow round their edges, brighter as he breathes.
        context.globalCompositeOperation = "lighter";
        for (const side of [-1, 1]) {
          context.save();
          context.translate(rootX, rootY);
          context.scale(beat, 1 + (1 - beat) * 0.4);
          context.shadowColor = `rgba(${look.accent}, 0.95)`;
          context.shadowBlur = size * 0.035;
          context.globalAlpha = 0.07 + 0.07 * stage.breath + 0.12 * stage.peak;
          context.drawImage(wingPicture, side < 0 ? 0 : half, 0, half, wingPicture.height, side < 0 ? -size / 2 : 0, -size * look.wingImage.rootY, size / 2, size);
          context.restore();
        }
        context.shadowBlur = 0;
        context.shadowColor = "transparent";
        // Star points running out along each blade from the root star to its tip, leaving a short trail.
        if (look.signature === "stars") {
          const tips: ReadonlyArray<readonly [number, number, number]> = [[0.925, 0.12, -0.05], [0.96, 0.285, -0.03], [0.93, 0.44, -0.01], [0.84, 0.545, 0.02], [0.83, 0.87, 0.07], [0.67, 0.74, 0.05]];
          for (const side of [-1, 1]) {
            tips.forEach(([u, v, bend], k) => {
              const x0 = rootX;
              const y0 = rootY - size * look.wingImage!.rootY + size * 0.5;
              const x1 = rootX + side * (u - 0.5) * size;
              const y1 = rootY - size * look.wingImage!.rootY + v * size;
              const cxm = (x0 + x1) / 2 + side * bend * size * 0.4;
              const cym = (y0 + y1) / 2 + (y1 < y0 ? -1 : 1) * size * 0.04;
              for (let n = 0; n < 3; n += 1) {
                const f = (t / (Math.PI * 2) * 3 * (0.8 + 0.05 * k) + n / 3 + k * 0.17) % 1;
                for (let trail = 0; trail < 5; trail += 1) {
                  const g = Math.max(0, f - trail * 0.018);
                  const px = (1 - g) * (1 - g) * x0 + 2 * (1 - g) * g * cxm + g * g * x1;
                  const py = (1 - g) * (1 - g) * y0 + 2 * (1 - g) * g * cym + g * g * y1;
                  const fade = Math.sin(Math.min(1, g) * Math.PI) * (1 - trail * 0.2);
                  stamp(trail === 0 ? soft.gold : soft.accent, px, py, size * (trail === 0 ? 0.028 : 0.018), 0.9 * fade);
                }
              }
            });
          }
        }
        stamp(soft.accent, rootX, rootY - size * 0.18, size * 0.9, 0.12 + 0.18 * stage.peak);
        context.globalCompositeOperation = "source-over";
        context.globalAlpha = 1;
        return;
      }
      const wingTier = look.wings ?? 0;
      if (wingTier > 0) {
        // Wings rooted at his upper back, between the shoulder blades, spreading out sideways and up behind him.
        const style = WING_STYLES[Math.min(WING_STYLES.length, wingTier) - 1];
        const rootY = height * toBoxY(0.54);
        const beat = Math.sin(t * 2) * 0.06 + stage.breath * 0.04;
        for (let pair = style.pairs - 1; pair >= 0; pair -= 1) {
          // The first pair rises; a second and third spread lower and a little smaller.
          const tilt = [0, 0.55, 1.05][pair];
          const size = style.scale * [1, 0.78, 0.6][pair];
          for (const side of [-1, 1]) {
            const turn = (tilt - beat) * side;
            const rotate = (dx: number, dy: number): [number, number] => [dx * Math.cos(turn) - dy * Math.sin(turn), dx * Math.sin(turn) + dy * Math.cos(turn)];
            const root: [number, number] = [cx + side * reach * 0.05, rootY + pair * reach * 0.05];
            const wristOff = rotate(side * reach * 0.36 * size, -reach * 0.16 * size);
            const wrist: [number, number] = [root[0] + wristOff[0], root[1] + wristOff[1]];
            const tipOff = rotate(side * reach * 0.26 * size, -reach * 0.26 * size);
            const tip: [number, number] = [wrist[0] + tipOff[0], wrist[1] + tipOff[1]];
            const facing = (angle: number) => (side > 0 ? angle : Math.PI - angle) + turn;
            const alpha = pair === 0 ? 0.9 : 0.8;
            for (let k = 0; k < style.primaries; k += 1) {
              const along = k / (style.primaries - 1);
              const fx = wrist[0] + (tip[0] - wrist[0]) * along;
              const fy = wrist[1] + (tip[1] - wrist[1]) * along;
              const length = reach * (0.3 + 0.13 * Math.sin(along * Math.PI * 0.85)) * size;
              feather(fx, fy, facing(-0.1 - along * 0.95), length, reach * 0.045 * size, style.kind, alpha, t * 6 + k);
            }
            for (let k = 0; k < style.secondaries; k += 1) {
              const along = (k + 0.5) / style.secondaries;
              const fx = root[0] + (wrist[0] - root[0]) * along;
              const fy = root[1] + (wrist[1] - root[1]) * along;
              feather(fx, fy, facing(0.85 - along * 0.75), reach * (0.2 + 0.08 * along) * size, reach * 0.042 * size, style.kind, alpha, t * 6 + k + 3);
            }
            for (let row = 0; row < style.covertRows; row += 1) {
              const count = 7 + row * 2;
              for (let k = 0; k < count; k += 1) {
                const along = k / (count - 1);
                const outer = along > 0.55;
                const from = outer ? wrist : root;
                const to = outer ? tip : wrist;
                const u = outer ? ((along - 0.55) / 0.45) * 0.55 : 0.15 + (along / 0.55) * 0.85;
                const fx = from[0] + (to[0] - from[0]) * u;
                const fy = from[1] + (to[1] - from[1]) * u + row * reach * 0.025;
                feather(fx, fy, facing(outer ? -0.3 - u * 0.6 : 0.55 - u * 0.5), reach * (0.1 + 0.03 * row) * size, reach * 0.03 * size, style.kind, 0.95, t * 6 + k + 7);
              }
            }
            // The leading edge of the wing glows.
            context.globalAlpha = 0.7;
            context.strokeStyle = `rgb(${look.gold})`;
            context.lineWidth = 1.8;
            context.beginPath();
            context.moveTo(...root);
            context.quadraticCurveTo(wrist[0], wrist[1] - reach * 0.03, tip[0], tip[1]);
            context.stroke();
            if (style.kind === "crystal" || style.kind === "seraph") {
              for (let k = 0; k < 4; k += 1) {
                const glint = (phase * 2 + hash01(k + pair * 10 + (side > 0 ? 5 : 0), 91)) % 1;
                const along = hash01(k + pair * 10, 92);
                stamp(soft.accent, wrist[0] + (tip[0] - wrist[0]) * along + side * reach * 0.08, wrist[1] + (tip[1] - wrist[1]) * along - reach * 0.08, unit * 0.05, Math.sin(glint * Math.PI));
              }
            }
          }
        }
      }
    };

    /**
     * 結丹's yin-yang at his belly, drawn over his robe: a slowly turning taiji that starts half-seen, firms
     * up, gains a ring of eight marks, and at 大圓滿 yin and yang join into one round golden pearl.
     */
    const coreThroughRobe = (phase: number, stage: ReturnType<typeof qiStage>, cx: number, cy: number, unit: number): void => {
      const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
      const r = unit * (0.036 + 0.005 * stageNo);
      const t = phase * Math.PI * 2;
      const pulse = 0.85 + 0.15 * stage.breath;
      // At the last stage the two halves melt into gold as the breath peaks.
      const merge = stageNo >= 4 ? 0.35 + 0.65 * stage.peak : 0;
      const yang = mixHex("#fff0c0", "#ffe08a", merge);
      const yin = mixHex("#3a2f8a", "#ffc94d", merge);
      const dotYang = mixHex("#fff6d8", "#ffe08a", merge);
      const dotYin = mixHex("#2a2268", "#ffc94d", merge);
      // Soft light first, in additive light.
      context.globalCompositeOperation = "lighter";
      stamp(soft.gold, cx, cy, r * (3 + 0.4 * stageNo + 1.2 * merge), (0.07 + 0.03 * stageNo + 0.15 * merge) * pulse);
      context.globalCompositeOperation = "source-over";
      // The taiji itself, turning slowly; clearer at each stage.
      context.save();
      context.translate(cx, cy);
      context.rotate(t * 0.4);
      context.globalAlpha = Math.min(1, (0.28 + 0.2 * stageNo) * pulse);
      context.fillStyle = yang;
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      context.fill();
      context.fillStyle = yin;
      context.beginPath();
      context.arc(0, 0, r, Math.PI / 2, (3 * Math.PI) / 2, false);
      context.arc(0, -r / 2, r / 2, (3 * Math.PI) / 2, Math.PI / 2, false);
      context.arc(0, r / 2, r / 2, (3 * Math.PI) / 2, Math.PI / 2, true);
      context.closePath();
      context.fill();
      if (stageNo >= 2) {
        context.globalAlpha = Math.min(1, (0.3 + 0.2 * stageNo) * pulse) * (1 - merge);
        context.fillStyle = dotYang;
        context.beginPath();
        context.arc(0, -r / 2, r / 6, 0, Math.PI * 2);
        context.fill();
        context.fillStyle = dotYin;
        context.beginPath();
        context.arc(0, r / 2, r / 6, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = Math.min(1, (0.35 + 0.15 * stageNo) * pulse);
      context.strokeStyle = mixHex("#ffe9a0", "#fff2c4", merge);
      context.lineWidth = 1.4;
      context.beginPath();
      context.arc(0, 0, r, 0, Math.PI * 2);
      context.stroke();
      context.restore();
      context.globalCompositeOperation = "lighter";
      if (stageNo >= 3) {
        // Eight marks round the taiji, turning the other way.
        context.strokeStyle = `rgb(${look.gold})`;
        context.lineWidth = 1.6;
        for (let k = 0; k < 8; k += 1) {
          const a = -t * 0.3 + (k / 8) * Math.PI * 2;
          const inner = r * 1.22;
          const outer = r * (k % 2 === 0 ? 1.5 : 1.38);
          context.globalAlpha = (0.3 + 0.25 * stage.breath) * (1 - 0.4 * merge);
          context.beginPath();
          context.moveTo(cx + Math.cos(a) * inner, cy + Math.sin(a) * inner);
          context.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer);
          context.stroke();
        }
      }
      if (stageNo >= 4) {
        // The pearl: a bright centre and soft rays once the halves have joined.
        stamp(soft.accent, cx, cy, r * 2.2, 0.35 * merge);
        for (let k = 0; k < 12; k += 1) {
          const a = t * 0.2 + (k / 12) * Math.PI * 2;
          context.globalAlpha = 0.28 * merge;
          context.strokeStyle = `rgb(${look.gold})`;
          context.lineWidth = 1.2;
          context.beginPath();
          context.moveTo(cx + Math.cos(a) * r * 1.1, cy + Math.sin(a) * r * 1.1);
          context.lineTo(cx + Math.cos(a) * r * (1.9 + 0.4 * (k % 2)), cy + Math.sin(a) * r * (1.9 + 0.4 * (k % 2)));
          context.stroke();
        }
      }
    };

    /** 披帛: scarf `k` (0..3) is anchored at a shoulder and drifts out in waves; even ones behind him, odd ones in front. */
    const SCARF_SLOTS = [
      { side: 1, angle: -0.7, bend: 1.2, length: 0.42, speed: 1, tint: 0 },
      { side: -1, angle: -0.2, bend: 0.8, length: 0.4, speed: 0.8, tint: 1 },
      { side: 1, angle: 0.3, bend: 0.3, length: 0.38, speed: 1.2, tint: 2 },
      { side: -1, angle: -0.55, bend: 1.0, length: 0.39, speed: 0.9, tint: 3 },
    ] as const;
    const scarves = (part: "back" | "front", stageNo: number, cx: number, cy: number, unit: number, t: number, breath: number): void => {
      const SEGMENTS = 40;
      for (let k = 0; k < Math.min(4, stageNo); k += 1) {
        if ((k % 2 === 0) !== (part === "back")) continue;
        const picture = scarfPictures[SCARF_SLOTS[k].tint];
        if (!picture) continue;
        const slot = SCARF_SLOTS[k];
        const length = unit * slot.length;
        const thickness = (length * picture.height) / picture.width;
        // The ribbon is laid down by turning its heading a little at every step: smooth, like silk in a light wind.
        let x = cx + slot.side * unit * 0.075;
        let y = cy - unit * 0.16;
        const step = length / SEGMENTS;
        for (let i = 0; i < SEGMENTS; i += 1) {
          const u = i / SEGMENTS;
          const sway = Math.sin(u * 7 - t * slot.speed * 1.2 + k * 2.1) * 0.22 * u + Math.sin(u * 3.5 - t * slot.speed * 0.7 + k) * 0.14 * u;
          const theta = slot.angle + (slot.bend + 0.25 * breath) * u + sway;
          const dx = Math.cos(theta) * step * slot.side;
          const dy = Math.sin(theta) * step;
          const heading = Math.atan2(dy, dx);
          // The silk turns over as it flutters: its width seen from the side narrows and widens.
          const twist = 0.85 + 0.15 * Math.abs(Math.cos(u * 6.5 - t * slot.speed + k * 1.3));
          context.globalAlpha = 0.95 * (1 - smoothstep(0.85, 1, u) * 0.5);
          context.save();
          context.translate(x, y);
          context.rotate(heading);
          if (slot.side < 0) context.scale(1, -1);
          context.drawImage(picture, (picture.width * i) / SEGMENTS, 0, picture.width / SEGMENTS, picture.height, 0, (-thickness * twist) / 2, step + 0.8, thickness * twist);
          context.restore();
          x += dx;
          y += dy;
        }
      }
      context.globalAlpha = 1;
    };

    const VIOLET = "190, 130, 255";
    /**
     * A forked bolt: the main path is broken up by repeated midpoint displacement so it kinks like real lightning,
     * thin branches split off it, and each path is drawn in three passes (a wide violet haze, a violet body and a
     * thin near-white core).
     */
    const forkBolt = (x0: number, y0: number, x1: number, y1: number, seed: number, alpha: number, widthScale: number, branches: number): void => {
      let counter = 0;
      const random = (): number => { counter += 1; return hash01(seed, 100 + counter); };
      const path = (ax: number, ay: number, bx: number, by: number, roughness: number, depth: number): [number, number][] => {
        let points: [number, number][] = [[ax, ay], [bx, by]];
        let disp = roughness;
        for (let level = 0; level < depth; level += 1) {
          const next: [number, number][] = [points[0]!];
          for (let i = 1; i < points.length; i += 1) {
            const [px, py] = points[i - 1]!;
            const [qx, qy] = points[i]!;
            const length = Math.hypot(qx - px, qy - py) || 1;
            const nx = -(qy - py) / length;
            const ny = (qx - px) / length;
            const offset = (random() - 0.5) * disp;
            next.push([(px + qx) / 2 + nx * offset, (py + qy) / 2 + ny * offset], [qx, qy]);
          }
          points = next;
          disp *= 0.55;
        }
        return points;
      };
      const main = path(x0, y0, x1, y1, Math.hypot(x1 - x0, y1 - y0) * 0.5, 6);
      const paths: { points: [number, number][]; weight: number }[] = [{ points: main, weight: 1 }];
      for (let b = 0; b < branches; b += 1) {
        const from = main[Math.floor((0.2 + 0.6 * random()) * (main.length - 1))]!;
        const length = Math.hypot(x1 - x0, y1 - y0) * (0.14 + 0.18 * random());
        const angle = Math.atan2(y1 - y0, x1 - x0) + (random() < 0.5 ? -1 : 1) * (0.45 + 0.5 * random());
        paths.push({ points: path(from[0], from[1], from[0] + Math.cos(angle) * length, from[1] + Math.sin(angle) * length, length * 0.45, 4), weight: 0.55 });
      }
      context.lineCap = "round";
      context.lineJoin = "round";
      for (const [lineWidth, passAlpha, color] of [[10, 0.1, VIOLET], [4, 0.4, VIOLET], [1.6, 1, "246, 238, 255"]] as const) {
        for (const { points, weight } of paths) {
          context.lineWidth = Math.max(0.6, lineWidth * weight * widthScale);
          context.strokeStyle = `rgb(${color})`;
          context.globalAlpha = Math.min(1, alpha * passAlpha * (weight < 1 ? 0.8 : 1));
          context.beginPath();
          points.forEach(([px, py], index) => (index === 0 ? context.moveTo(px, py) : context.lineTo(px, py)));
          context.stroke();
        }
      }
      context.lineCap = "butt";
      context.lineJoin = "miter";
    };
    /** 半神's trident, hovering at his side; each stage adds arcs of violet lightning about its tips and shaft. */
    const trident = (stageNo: number, cx: number, unit: number, t: number, flick: number): void => {
      if (!tridentPicture) return;
      const h = unit * 0.66;
      const w = (h * tridentPicture.width) / tridentPicture.height;
      const x = cx - unit * 0.36;
      const y = height * toBoxY(0.5) + Math.sin(t * 1.5) * unit * 0.014;
      const tilt = -0.1 + Math.sin(t * 1.1) * 0.03;
      context.save();
      context.translate(x, y);
      context.rotate(tilt);
      context.globalAlpha = 0.95;
      context.drawImage(tridentPicture, -w / 2, -h / 2, w, h);
      context.restore();
      // Arcs: a few short jagged bolts leaping from the prongs and the shaft, re-rolled many times a cycle.
      const arcs = 2 + stageNo * 2;
      context.globalCompositeOperation = "lighter";
      for (let k = 0; k < arcs; k += 1) {
        const seed = flick * 11 + k;
        if (hash01(seed, 51) > 0.5) continue;
        const along = k % 2 === 0 ? -0.5 + 0.08 * hash01(seed, 52) : -0.5 + 0.7 * hash01(seed, 52);
        const px = x + Math.sin(tilt) * h * (along * -1) * -1 + (hash01(seed, 53) - 0.5) * w * 0.5;
        const py = y + Math.cos(tilt) * h * along;
        const angle = hash01(seed, 54) * Math.PI * 2;
        const arcLength = unit * (0.06 + 0.06 * hash01(seed, 55));
        forkBolt(px, py, px + Math.cos(angle) * arcLength, py + Math.sin(angle) * arcLength, seed, 0.95, 0.55, 1);
      }
      stamp(soft.qi, x + Math.sin(tilt) * h * 0.46, y - Math.cos(tilt) * h * 0.46, unit * 0.12, 0.25 + 0.12 * Math.sin(t * 3));
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * A web of cracks in the floor (seen in perspective, so squashed flat): a few main fissures that fork again and again,
     * thinning as they go, with violet light welling up inside them, a dark scar at the middle and a few embers rising.
     */
    const groundCrack = (x: number, y: number, seed: number, grow: number, glow: number, unit: number): void => {
      type Piece = { x1: number; y1: number; x2: number; y2: number; w: number; t: number };
      const pieces: Piece[] = [];
      let counter = 0;
      const random = (): number => { counter += 1; return hash01(seed, 300 + counter); };
      const squash = 0.3;
      const maxLength = unit * 0.34;
      const fissure = (sx: number, sy: number, dir: number, length: number, width: number, depth: number, startT: number): void => {
        let px = sx;
        let py = sy;
        let heading = dir;
        const steps = Math.max(4, Math.round(length / (unit * 0.022)));
        for (let step = 0; step < steps; step += 1) {
          heading += (random() - 0.5) * 0.9;
          const stepLength = length / steps;
          const nx = px + Math.cos(heading) * stepLength;
          const ny = py + Math.sin(heading) * stepLength * squash;
          const t = startT + ((step + 1) / steps) * (length / maxLength);
          pieces.push({ x1: px, y1: py, x2: nx, y2: ny, w: width * (1 - step / steps * 0.7), t });
          px = nx;
          py = ny;
          if (depth > 0 && step > 0 && random() < 0.28) {
            fissure(px, py, heading + (random() < 0.5 ? -1 : 1) * (0.5 + random() * 0.7), length * (0.3 + 0.3 * random()), width * 0.6, depth - 1, t);
          }
        }
      };
      const mains = 6;
      for (let m = 0; m < mains; m += 1) {
        fissure(x, y, (m / mains) * Math.PI * 2 + (random() - 0.5) * 0.7, maxLength * (0.6 + 0.4 * random()), 1, 2, 0);
      }
      const visible = pieces.filter(piece => piece.t <= grow * 1.15);
      context.globalCompositeOperation = "source-over";
      // The scar: a dark flattened patch where the bolt landed.
      context.globalAlpha = 0.5 * glow;
      context.fillStyle = "rgb(10, 6, 24)";
      context.beginPath();
      context.ellipse(x, y, unit * 0.07 * grow, unit * 0.02 * grow, 0, 0, Math.PI * 2);
      context.fill();
      context.globalCompositeOperation = "lighter";
      context.lineCap = "round";
      context.lineJoin = "round";
      for (const [lineWidth, alpha, color] of [[7, 0.12, VIOLET], [3, 0.5, VIOLET], [1.1, 1, "250, 244, 255"]] as const) {
        context.strokeStyle = `rgb(${color})`;
        for (const piece of visible) {
          context.lineWidth = Math.max(0.5, lineWidth * piece.w);
          context.globalAlpha = Math.min(1, alpha * glow * (1 - piece.t * 0.4));
          context.beginPath();
          context.moveTo(piece.x1, piece.y1);
          context.lineTo(piece.x2, piece.y2);
          context.stroke();
        }
      }
      stamp(soft.qi, x, y, unit * 0.22 * grow, 0.45 * glow);
      stamp(soft.accent, x, y, unit * 0.06, 0.7 * glow);
      // Embers drift up out of the cracks.
      for (let ember = 0; ember < 8; ember += 1) {
        const piece = visible[Math.floor(hash01(seed + ember, 400) * visible.length)];
        if (!piece) break;
        const rise = (1 - glow) * 0.8 + hash01(seed + ember, 401) * 0.2;
        stamp(soft.accent, piece.x2 + (hash01(seed + ember, 402) - 0.5) * unit * 0.02, piece.y2 - rise * unit * 0.12, unit * 0.014, 0.8 * glow);
      }
      context.lineCap = "butt";
      context.lineJoin = "miter";
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 半神 at 大圓滿: the lightning is no longer called down from the sky; it is let out of his own dantian. A few times
     * a cycle the core flares and a fan of forked bolts bursts from it, out past his body and wings. Returns how hard the
     * thunder shakes the scene (0..1). Drawn on both canvases so the bolts come out over his belly.
     */
    const discharge = (part: "back" | "front", phase: number, cx: number, cy: number, reach: number, unit: number, cycle: number): number => {
      let shake = 0;
      const times = 4;
      for (let k = 0; k < times; k += 1) {
        const start = (k + 0.25 + 0.3 * hash01(k + cycle * 7, 71)) / times;
        const local = (phase - start + 1) % 1;
        const life = 0.1;
        if (local > life) continue;
        const progress = local / life;
        const fade = 1 - progress;
        const flicker = progress < 0.2 ? 1 : progress < 0.32 ? 0.35 : progress < 0.5 ? 1.15 : 0.7;
        shake = Math.max(shake, progress < 0.5 ? (progress < 0.2 ? 1 : 0.8) * (1 - progress * 2) : 0);
        const seed = (k + 1) * 19 + cycle * 29;
        context.globalCompositeOperation = "lighter";
        if (part === "back") {
          // The core flares first, and the whole scene is lit from within.
          context.globalAlpha = 0.1 * fade * flicker;
          context.fillStyle = `rgb(${VIOLET})`;
          context.fillRect(0, 0, width, height);
          stamp(soft.accent, cx, cy, unit * 0.2, 0.9 * fade * flicker);
          stamp(soft.qi, cx, cy, unit * 0.65, 0.6 * fade * flicker);
        }
        const bolts = 7;
        for (let b = 0; b < bolts; b += 1) {
          // A fan all round, leaving the straight-up cone clear so the bolts do not cover his face.
          let angle = (b / bolts) * Math.PI * 2 + (hash01(seed + b, 15) - 0.5) * 0.5 + k;
          const fromUp = Math.atan2(Math.sin(angle + Math.PI / 2), Math.cos(angle + Math.PI / 2));
          if (Math.abs(fromUp) < 0.4) angle += fromUp >= 0 ? 0.5 : -0.5;
          const length = reach * (0.7 + 0.35 * hash01(seed + b, 16));
          const grow = smoothstep(0, 0.25, progress);
          const ex = cx + Math.cos(angle) * length * grow;
          const ey = cy + Math.sin(angle) * length * 0.85 * grow;
          forkBolt(cx, cy, ex, ey, seed + b * 3, Math.min(1, fade * flicker * 1.2), 1.9, 3);
          if (part === "back") stamp(soft.accent, ex, ey, unit * 0.08, 0.5 * fade * flicker);
        }
        context.globalCompositeOperation = "source-over";
      }
      context.globalAlpha = 1;
      return shake;
    };

    /**
     * 半神's lightning strikes: a few thick, many-forked bolts a cycle crash down beside him. Each one flashes twice,
     * lights the whole picture violet, bursts into a shockwave where it lands and leaves an afterglow. Every strike
     * has a new shape.
     */
    const strikes = (stageNo: number, cx: number, reach: number, unit: number, phase: number, cycle: number): void => {
      const groundY = height * toBoxY(0.93);
      let shake = stageNo >= 4 ? discharge("back", phase, cx, height * toBoxY(0.62), reach, unit, cycle) : 0;
      // From 大圓滿 the lightning comes out of his dantian instead (see `discharge`).
      for (let k = 0; k < (stageNo >= 4 ? 0 : stageNo); k += 1) {
        const start = (k + 0.25 + 0.35 * hash01(k + cycle * 7, 71)) / stageNo;
        const local = (phase - start + 1) % 1;
        const life = 0.1;
        const seed = (k + 1) * 17 + cycle * 31;
        const x0 = cx + ((k + cycle) % 2 === 0 ? 1 : -1) * unit * (0.2 + 0.1 * hash01(k + cycle * 5, 72));
        const landX = x0 + (hash01(seed, 5) - 0.5) * unit * 0.1;
        // The ground cracks where it landed; the cracks spread out fast, then glow on a while after the bolt is gone.
        if (local < 0.4) groundCrack(landX, groundY, seed, Math.min(1, local / 0.07), 1 - smoothstep(0.12, 0.4, local), unit);
        if (local > life) continue;
        const progress = local / life;
        shake = Math.max(shake, progress < 0.5 ? (1 - progress * 2) * (progress < 0.2 ? 1 : 0.8) : 0);
        const fade = 1 - progress;
        // Strikes with a stutter: full flash, a dip, then a second, brighter one before it dies away.
        const flicker = progress < 0.2 ? 1 : progress < 0.32 ? 0.35 : progress < 0.5 ? 1.15 : 0.7;
        const endX = landX;
        context.globalCompositeOperation = "lighter";
        // The sky flashes.
        context.globalAlpha = 0.16 * fade * flicker;
        context.fillStyle = `rgb(${VIOLET})`;
        context.fillRect(0, 0, width, height);
        stamp(soft.qi, cx, height * toBoxY(0.5), reach * 1.8, 0.35 * fade * flicker);
        // The bolt itself, with many forks and a thick body.
        forkBolt(x0 + (hash01(seed, 1) - 0.5) * unit * 0.14, -unit * 0.05, endX, groundY, seed, Math.min(1, fade * flicker * 1.2), 2.4, 7);
        // Where it lands: a white burst, a shockwave ring and sparks flying off.
        stamp(soft.accent, endX, groundY, unit * 0.3, 0.9 * fade * flicker);
        stamp(soft.qi, endX, groundY, unit * 0.6, 0.55 * fade);
        const wave = 0.25 + 1.1 * progress;
        context.strokeStyle = `rgb(${VIOLET})`;
        context.lineWidth = 3;
        context.globalAlpha = 0.6 * fade;
        context.beginPath();
        context.ellipse(endX, groundY, unit * 0.32 * wave, unit * 0.08 * wave, 0, 0, Math.PI * 2);
        context.stroke();
        for (let spark = 0; spark < 7; spark += 1) {
          const angle = -Math.PI * (0.1 + 0.8 * hash01(seed + spark, 9));
          const distance = unit * (0.05 + 0.2 * progress) * (0.6 + hash01(seed + spark, 10));
          bolt(endX, groundY, angle, distance, seed + spark, 0.8 * fade);
        }
        context.globalCompositeOperation = "source-over";
      }
      context.globalAlpha = 1;
      // The thunder shakes the whole scene a moment (the picture and the light together).
      const stageElement = canvas.closest<HTMLElement>(".cultivating-stage");
      if (stageElement) {
        stageElement.style.translate = shake > 0 && !reduced ? `${(Math.sin(phase * 900) * shake * unit * 0.012).toFixed(1)}px ${(Math.cos(phase * 1300) * shake * unit * 0.009).toFixed(1)}px` : "";
      }
    };

    /**
     * 半神's breathing in: thick arcs of violet lightning leap in from the wings and the sky, cross his body and sink
     * into the dantian, each one landing in a flash. Drawn on both canvases, so the bolt is seen crossing in front of him.
     */
    const lightningInhale = (phase: number, stage: ReturnType<typeof qiStage>, cx: number, cy: number, reach: number, unit: number): void => {
      const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
      const arcs = 4 + stageNo * 2;
      const flickStep = Math.floor(phase * 45);
      context.globalCompositeOperation = "lighter";
      for (let index = 0; index < arcs; index += 1) {
        const start = hash01(index, 1) * 0.28;
        const progress = (phase - 0.01 - start) / 0.2;
        if (progress <= 0 || progress >= 1) continue;
        const angle = -Math.PI * (0.02 + 0.96 * hash01(index, 2));
        const far = reach * (0.85 + hash01(index, 3) * 0.3);
        const sx = cx + Math.cos(angle) * far;
        const sy = cy + Math.sin(angle) * far * 0.9;
        const reachIn = smoothstep(0, 0.4, progress);
        const alpha = (0.55 + 0.45 * stage.inhale) * smoothstep(0, 0.1, progress) * (1 - smoothstep(0.75, 1, progress));
        const tipX = sx + (cx - sx) * reachIn;
        const tipY = sy + (cy - sy) * reachIn;
        forkBolt(sx, sy, tipX, tipY, index * 13 + flickStep, alpha, 1.5, 2);
        stamp(soft.accent, tipX, tipY, unit * 0.06, 0.8 * alpha);
        if (progress > 0.35) stamp(soft.qi, cx, cy, unit * (0.12 + 0.03 * stageNo), 0.7 * alpha);
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 半神's circulation: plasma orbs of violet lightning circle him (behind him, then in front), crackling arcs run
     * between them; then they spiral in and are swallowed into his dantian in one flash. Drawn on both canvases.
     */
    const thunderOrbs = (part: "back" | "front", phase: number, cx: number, cy: number, reach: number, unit: number): void => {
      const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
      const count = 2 + stageNo;
      const visible = smoothstep(0.1, 0.2, phase) * (1 - smoothstep(0.58, 0.62, phase));
      const flash = smoothstep(0.58, 0.6, phase) * (1 - smoothstep(0.6, 0.7, phase));
      context.globalCompositeOperation = "lighter";
      if (part === "back" && flash > 0) {
        stamp(soft.accent, cx, cy, unit * 0.16, 0.9 * flash);
        stamp(soft.qi, cx, cy, unit * 0.5, 0.6 * flash);
      }
      if (visible > 0) {
        const collapse = easeInQuad(Math.min(1, Math.max(0, (phase - 0.44) / 0.16)));
        const flickStep = Math.floor(phase * 40);
        const spin = phase * Math.PI * 2 * 2.4 + collapse * 5;
        const orbs: { x: number; y: number; front: boolean }[] = [];
        for (let index = 0; index < count; index += 1) {
          const angle = spin + (index / count) * Math.PI * 2;
          const orbit = 1 - collapse;
          const x = cx + Math.cos(angle) * reach * 0.8 * orbit;
          const y = cy - reach * 0.12 * orbit + Math.sin(angle) * reach * 0.3 * orbit + (collapse > 0 ? reach * 0.12 * collapse : 0) * 0;
          const front = Math.sin(angle) > 0;
          orbs.push({ x, y, front });
          if (front !== (part === "front")) continue;
          for (let tail = 0; tail < 6; tail += 1) {
            const back = angle - tail * 0.1;
            const tx = cx + Math.cos(back) * reach * 0.8 * orbit;
            const ty = cy - reach * 0.12 * orbit + Math.sin(back) * reach * 0.3 * orbit;
            stamp(tail === 0 ? soft.accent : soft.qi, tx, ty, unit * (0.06 - tail * 0.007), visible * 0.9 * (1 - tail / 6));
          }
          stamp(soft.accent, x, y, unit * 0.035, visible);
          if (collapse > 0) forkBolt(x, y, cx, cy, index * 7 + flickStep, visible * (0.4 + 0.6 * collapse), 0.9, 1);
        }
        // Crackling arcs hop between neighbouring orbs.
        for (let index = 0; index < count; index += 1) {
          const a = orbs[index]!;
          const b = orbs[(index + 1) % count]!;
          if (a.front !== b.front || a.front !== (part === "front") || collapse > 0.5) continue;
          if (hash01(flickStep, 200 + index) > 0.6) continue;
          forkBolt(a.x, a.y, b.x, b.y, index * 5 + flickStep, visible * 0.8, 0.7, 0);
        }
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 太古's dragon phantom: a giant half-seen dragon circles him on a wide ellipse, head first. The picture is cut into
     * slices laid along the loop, so the dragon bends round him; the half behind him is drawn on the back canvas and the
     * half in front of him on the front canvas. It is longer, clearer and brighter at every stage.
     */
    const dragon = (part: "back" | "front", stageNo: number, cx: number, cy: number, reach: number, unit: number, phase: number, breath: number): void => {
      if (!dragonPicture) return;
      const SEGMENTS = 72;
      const arc = [0.5, 0.64, 0.78, 0.92][stageNo - 1]! * Math.PI * 2;
      const alpha = [0.65, 0.78, 0.9, 1][stageNo - 1]! * (0.9 + 0.1 * breath);
      const rx = reach * 0.8;
      const ry = reach * 0.3;
      const centreY = cy - reach * 0.04;
      const headAngle = phase * Math.PI * 2 * 1.0 + 1.2;
      const perimeter = Math.PI * (3 * (rx + ry) - Math.sqrt((3 * rx + ry) * (rx + 3 * ry)));
      const length = (perimeter * arc) / (Math.PI * 2);
      const baseThickness = Math.min(unit * 0.34, (length * dragonPicture.height) / dragonPicture.width);
      for (let i = 0; i < SEGMENTS; i += 1) {
        const u0 = i / SEGMENTS;
        const u1 = (i + 1) / SEGMENTS;
        const a0 = headAngle - (1 - u0) * arc;
        const a1 = headAngle - (1 - u1) * arc;
        const mid = (a0 + a1) / 2;
        const front = Math.sin(mid) > 0;
        if (front !== (part === "front")) continue;
        const x0 = cx + Math.cos(a0) * rx;
        const y0 = centreY + Math.sin(a0) * ry;
        const x1 = cx + Math.cos(a1) * rx;
        const y1 = centreY + Math.sin(a1) * ry;
        const heading = Math.atan2(y1 - y0, x1 - x0);
        // Nearer slices are drawn larger; the tail end fades away.
        const depth = 0.8 + 0.3 * Math.sin(mid);
        const thickness = baseThickness * depth;
        context.save();
        context.globalAlpha = alpha * smoothstep(0, 0.22, u0 + 0.04);
        context.translate(x0, y0);
        context.rotate(heading);
        if (x1 < x0) context.scale(1, -1);
        context.drawImage(dragonPicture, (dragonPicture.width * i) / SEGMENTS, 0, dragonPicture.width / SEGMENTS, dragonPicture.height, 0, -thickness / 2, Math.hypot(x1 - x0, y1 - y0) + 0.8, thickness);
        context.restore();
      }
      context.globalAlpha = 1;
      if (part === "front" || part === "back") {
        // A glow at the head, where the dragon is clearest.
        const hx = cx + Math.cos(headAngle) * rx;
        const hy = centreY + Math.sin(headAngle) * ry;
        if ((Math.sin(headAngle) > 0) === (part === "front")) {
          context.globalCompositeOperation = "lighter";
          stamp(soft.accent, hx, hy, unit * 0.1, 0.35 * alpha);
          stamp(soft.qi, hx, hy, unit * 0.2, 0.2 * alpha);
          context.globalCompositeOperation = "source-over";
        }
      }
    };

    /** 太古's floor: the dragon-pattern array, squashed flat, turning slowly, brightening with each stage. */
    const dragonSeal = (stageNo: number, cx: number, unit: number, reach: number, t: number, breath: number): void => {
      if (!sealPicture) return;
      const y = height * toBoxY(0.86);
      const r = reach * (0.92 + 0.03 * stageNo);
      const alpha = [0.7, 0.82, 0.92, 1][stageNo - 1]!;
      // A pool of jade-gold light under the whole seal, so it reads as a power welling up from the ground.
      context.globalCompositeOperation = "lighter";
      context.save();
      context.translate(cx, y);
      context.scale(1, 0.34);
      const pool = context.createRadialGradient(0, 0, r * 0.1, 0, 0, r * 1.15);
      pool.addColorStop(0, `rgba(${look.gold}, ${0.28 + 0.14 * breath})`);
      pool.addColorStop(0.6, `rgba(${look.qi}, ${0.16 + 0.1 * breath})`);
      pool.addColorStop(1, `rgba(${look.qi}, 0)`);
      context.fillStyle = pool;
      context.globalAlpha = 1;
      context.fillRect(-r * 1.2, -r * 1.2, r * 2.4, r * 2.4);
      context.restore();
      for (const [composite, weight] of [["source-over", 1], ["lighter", 0.6 + 0.1 * stageNo / 4], ["lighter", 0.3 + 0.2 * breath]] as const) {
        context.globalCompositeOperation = composite;
        context.save();
        context.translate(cx, y);
        context.scale(1, 0.34);
        context.rotate(t * 0.12);
        context.globalAlpha = Math.min(1, alpha * weight * (0.9 + 0.1 * breath));
        context.drawImage(sealPicture, -r, -r, r * 2, r * 2);
        context.restore();
      }
      // The dragon-power climbs off the seal: streams of light rising along its rim, then curling in toward his body.
      context.globalCompositeOperation = "lighter";
      const streams = 6 + stageNo * 3;
      for (let k = 0; k < streams; k += 1) {
        const life = (t / (Math.PI * 2) * 0.7 + hash01(k, 61)) % 1;
        const angle = hash01(k, 62) * Math.PI * 2 + t * 0.12;
        const rr = r * (0.55 + 0.4 * hash01(k, 63)) * (1 - life * 0.25);
        const sx = cx + Math.cos(angle) * rr;
        const sy = y + Math.sin(angle) * rr * 0.34 - life * unit * (0.5 + 0.3 * hash01(k, 64));
        const fade = Math.sin(life * Math.PI);
        stamp(k % 3 === 0 ? soft.gold : soft.qi, sx, sy, unit * (0.05 + 0.03 * hash01(k, 65)), 0.55 * fade);
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 天尊's breathing in: tongues of heavenly fire peel off his fire-cloud seat, wind up round his body in a spiral and
     * sink into the dantian, each landing in a flare. Four more at every stage.
     */
    /**
     * 主宰's breathing in: a constellation lights up in the sky round him (one more at every stage), its stars joined by
     * fine lines; then its stars leave one by one and stream along curved paths of light into his dantian, where each
     * landing makes the core flare. No rings, only the stars themselves moving.
     */
    const starInhale = (phase: number, cx: number, cy: number, unit: number, stageNo: number): void => {
      const w = Math.min(1, Math.max(0, (phase - 0.02) / 0.5));
      if (w <= 0 || phase > 0.6) return;
      const shapes: ReadonlyArray<ReadonlyArray<readonly [number, number]>> = [
        [[0, 0.04], [0.06, 0], [0.12, 0.05], [0.17, 0.02], [0.2, 0.09], [0.14, 0.12]],
        [[0, 0], [0.05, 0.07], [0.1, 0.01], [0.15, 0.08], [0.2, 0.02]],
        [[0.02, 0.1], [0.08, 0.05], [0.1, 0], [0.16, 0.04], [0.19, 0.11], [0.12, 0.13]],
        [[0.1, 0], [0.04, 0.06], [0.1, 0.12], [0.17, 0.06], [0.1, 0.06]],
      ];
      const anchors: ReadonlyArray<readonly [number, number]> = [[-0.55, -0.4], [0.3, -0.44], [-0.58, 0.0], [0.34, 0.02]];
      const lineAlpha = smoothstep(0, 0.22, w) * (1 - smoothstep(0.6, 0.95, w));
      let bloom = 0;
      for (let c = 0; c < stageNo; c += 1) {
        const shape = shapes[c]!;
        const [ax, ay] = anchors[c]!;
        const pts = shape.map(([x, y]) => [cx + (ax + x * 1.5) * unit, cy + (ay + y * 1.5) * unit] as const);
        context.lineCap = "round";
        if (lineAlpha > 0.01) {
          context.globalAlpha = 0.95 * lineAlpha;
          context.strokeStyle = `rgb(${look.accent})`;
          context.lineWidth = 2.4;
          context.beginPath();
          pts.forEach(([x, y], i) => (i === 0 ? context.moveTo(x, y) : context.lineTo(x, y)));
          context.stroke();
        }
        pts.forEach(([x, y], i) => {
          const depart = 0.34 + 0.3 * (i / pts.length) + c * 0.03;
          const g = (w - depart) / 0.2;
          // The star waits, twinkling, and goes dim once it has set off.
          const waiting = w < depart ? 1 : Math.max(0, 1 - g * 3);
          const twinkle = 0.7 + 0.3 * Math.sin(phase * Math.PI * 14 + i * 1.7 + c);
          const fade = smoothstep(0, 0.15, w) * waiting;
          if (fade > 0.01) {
            stamp(soft.accent, x, y, unit * 0.11, 1 * fade * twinkle);
            stamp(soft.gold, x, y, unit * 0.05, fade);
            stamp(soft.accent, x, y, unit * 0.02, fade);
          }
          if (g <= 0 || g >= 1.2) return;
          const run = Math.min(1, g);
          const bendX = (cy - y) * 0.35;
          const bendY = (x - cx) * 0.35;
          const mx = (x + cx) / 2 + bendX;
          const my = (y + cy) / 2 - Math.abs(bendY) * 0.4;
          for (let tail = 0; tail < 16; tail += 1) {
            const q = Math.max(0, easeInQuad(run) - tail * 0.028);
            const px = (1 - q) * (1 - q) * x + 2 * (1 - q) * q * mx + q * q * cx;
            const py = (1 - q) * (1 - q) * y + 2 * (1 - q) * q * my + q * q * cy;
            const k = 1 - tail / 16;
            stamp(tail === 0 ? soft.gold : soft.accent, px, py, unit * (tail === 0 ? 0.085 : 0.055) * (0.5 + 0.5 * k), 1 * k * (1 - smoothstep(0.9, 1.05, g)));
          }
          bloom = Math.max(bloom, smoothstep(0.85, 1, g) * (1 - smoothstep(1, 1.2, g)));
        });
      }
      context.globalAlpha = 1;
      if (bloom > 0.01) {
        stamp(soft.gold, cx, cy, unit * (0.2 + 0.12 * bloom), 0.95 * bloom);
        stamp(soft.accent, cx, cy, unit * 0.1, 1 * bloom);
      }
    };

    /**
     * 永恆's breathing in: time runs backwards. Fine threads of golden sand pour down from the clock-face above him in long
     * curving streams, like the sand of an hourglass flowing up in reverse, and sink into his dantian, which flares.
     */
    const timeInhale = (phase: number, cx: number, cy: number, unit: number, reach: number): void => {
      const w = (phase - 0.02) / 0.5;
      if (w <= 0 || w >= 1.15) return;
      let bloom = 0;
      const threads = 11;
      for (let k = 0; k < threads; k += 1) {
        const start = (k / threads) * 0.55 + hash01(k, 81) * 0.05;
        const g = (w - start) / 0.38;
        if (g <= 0 || g >= 1.15) continue;
        const run = Math.min(1, g);
        const side = k % 2 ? 1 : -1;
        const a = -Math.PI / 2 + side * (0.25 + (k / threads) * 1.15);
        const x0 = cx + Math.cos(a) * reach * 1.0;
        const y0 = height * toBoxY(0.36) + Math.sin(a) * reach * 1.0;
        const mx = cx + side * reach * (0.55 + 0.25 * hash01(k, 82));
        const my = (y0 + cy) / 2;
        for (let tail = 0; tail < 22; tail += 1) {
          const q = Math.max(0, easeInQuad(run) - tail * 0.022);
          const px = (1 - q) * (1 - q) * x0 + 2 * (1 - q) * q * mx + q * q * cx;
          const py = (1 - q) * (1 - q) * y0 + 2 * (1 - q) * q * my + q * q * cy;
          const kf = 1 - tail / 22;
          stamp(tail === 0 ? soft.accent : soft.gold, px, py, unit * (tail === 0 ? 0.06 : 0.032) * (0.4 + 0.6 * kf), 0.95 * kf * (1 - smoothstep(0.9, 1.05, g)));
        }
        bloom = Math.max(bloom, smoothstep(0.85, 1, g) * (1 - smoothstep(1, 1.15, g)));
      }
      if (bloom > 0.01) {
        stamp(soft.gold, cx, cy, unit * (0.2 + 0.14 * bloom), 0.9 * bloom);
        stamp(soft.accent, cx, cy, unit * 0.1, bloom);
      }
    };

    /** The phoenix beside him: it bobs, its halo flares at the peak, and fading copies of it trail behind like afterimages. */
    const phoenix = (cx: number, unit: number, t: number, stage: ReturnType<typeof qiStage>): void => {
      if (!phoenixPet) return;
      const h = unit * 0.38;
      const w = (h * phoenixPet.width) / phoenixPet.height;
      const bob = Math.sin(t * 0.9) * unit * 0.016;
      const x = cx + unit * 0.4;
      const y = height * toBoxY(0.2) + bob;
      context.globalCompositeOperation = "lighter";
      stamp(soft.gold, x, y, unit * 0.32, 0.16 + 0.22 * stage.peak);
      // Afterimages: three fading copies slipping back and up.
      for (let k = 3; k >= 1; k -= 1) {
        const slip = k * unit * 0.045 + Math.sin(t * 0.9 - k * 0.5) * unit * 0.01;
        context.globalAlpha = 0.2 / k;
        context.drawImage(phoenixPet, x - w / 2 + slip, y - h / 2 + slip * 0.55, w, h);
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
      context.drawImage(phoenixPet, x - w / 2, y - h / 2, w, h);
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = 0.12 + 0.3 * stage.peak;
      context.drawImage(phoenixPet, x - w / 2, y - h / 2, w, h);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 永恆's nine swords of light fly round him on a wide tilted orbit, half behind him and half in front: each a slender
     * tapering blade of white-gold with a small guard and hilt, a bright edge, and a few fading copies of itself in its wake.
     */
    const eternalSwords = (part: "back" | "front", cx: number, cy: number, reach: number, unit: number, t: number, stage: ReturnType<typeof qiStage>): void => {
      const count = 9;
      const rx = reach * 0.98;
      const ry = reach * 0.3;
      const oy = cy - reach * 0.12;
      const lag = 0.06;
      context.globalCompositeOperation = "lighter";
      for (let k = 0; k < count; k += 1) {
        for (let ghost = 4; ghost >= 0; ghost -= 1) {
          const a = t * 0.55 + (k / count) * Math.PI * 2 - ghost * lag;
          const depth = Math.sin(a);
          if ((depth > 0) !== (part === "front")) continue;
          const x = cx + Math.cos(a) * rx;
          const y = oy + depth * ry;
          // Tangent of the orbit: the sword points the way it flies.
          const dir = Math.atan2(Math.cos(a) * ry, -Math.sin(a) * rx);
          const scale = (0.8 + 0.2 * depth) * (ghost === 0 ? 1 : 1 - ghost * 0.05);
          const length = unit * 0.2 * scale;
          const alpha = (ghost === 0 ? 1 : 0.34 / ghost) * (0.8 + 0.2 * stage.breath);
          context.save();
          context.translate(x, y);
          context.rotate(dir);
          context.globalAlpha = alpha;
          // Blade: a long slim kite from the guard to a sharp tip, lit along its centre.
          const blade = context.createLinearGradient(-length * 0.3, 0, length * 0.7, 0);
          blade.addColorStop(0, `rgba(${look.gold}, 0.95)`);
          blade.addColorStop(0.35, "rgba(255, 255, 255, 1)");
          blade.addColorStop(1, `rgba(${look.accent}, 0.9)`);
          context.fillStyle = blade;
          context.beginPath();
          context.moveTo(length * 0.7, 0);
          context.lineTo(length * 0.1, -length * 0.045);
          context.lineTo(-length * 0.05, 0);
          context.lineTo(length * 0.1, length * 0.045);
          context.closePath();
          context.fill();
          if (ghost === 0) {
            // The edge, the guard and the hilt, and a soft glow round the whole sword.
            context.strokeStyle = "rgba(255, 250, 225, 0.95)";
            context.lineWidth = 0.9;
            context.beginPath(); context.moveTo(length * 0.7, 0); context.lineTo(-length * 0.02, 0); context.stroke();
            context.strokeStyle = `rgba(${look.gold}, 1)`;
            context.lineWidth = 1.8;
            context.beginPath(); context.moveTo(-length * 0.05, -length * 0.07); context.lineTo(-length * 0.05, length * 0.07); context.stroke();
            context.lineWidth = 2.4;
            context.beginPath(); context.moveTo(-length * 0.05, 0); context.lineTo(-length * 0.26, 0); context.stroke();
            context.restore();
            stamp(soft.gold, x, y, unit * 0.1 * scale, 0.5 * alpha);
            stamp(soft.accent, x + Math.cos(dir) * length * 0.55, y + Math.sin(dir) * length * 0.55, unit * 0.035, 0.9);
          } else {
            context.restore();
          }
        }
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    const flameInhale = (phase: number, stage: ReturnType<typeof qiStage>, cx: number, cy: number, reach: number, unit: number): void => {
      emberOrbit("back", phase, stage, cx, cy, unit);
    };

    /**
     * 太古's grandeur, round his dragon: a sea of jade clouds rolling under it, god-rays fanning out of the dantian, the
     * dragon breathing its qi in from its mouth in streams, and at the peak a roar whose waves roll out from its head.
     * Everything grows with the stage.
     */
    const dragonSpirit = (part: "back" | "front", phase: number, stage: ReturnType<typeof qiStage>, cx: number, cy: number, unit: number): void => {
      const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
      const t = phase * Math.PI * 2;
      const headX = cx - unit * 0.42;
      const headY = height * toBoxY(0.38);
      context.globalCompositeOperation = "lighter";
      if (part === "back") {
        // Curtains of jade-gold light hang behind the dragon like an aurora, each a slow, silky ribbon swaying on its own,
        // brightest a third of the way up and dissolving into the dark above: two more curtains at every stage.
        const curtains = stageNo * 2;
        const bottomY = height * toBoxY(0.86);
        const topY = height * toBoxY(-0.1);
        const span = bottomY - topY;
        const lines = 90;
        for (let i = 0; i < curtains; i += 1) {
          const lane = (i + 0.5) / curtains - 0.5;
          const baseX = cx + lane * unit * 1.25 + Math.sin(t * 0.6 + i * 2.1) * unit * 0.03;
          const w = unit * (0.13 + 0.07 * hash01(i, 81));
          const sway = unit * (0.035 + 0.03 * hash01(i, 82));
          const rgb = i % 2 ? look.qi : look.gold;
          const bright = (0.1 + 0.035 * stageNo + 0.16 * stage.peak) * (0.75 + 0.25 * Math.sin(t * 1.3 + i * 1.9));
          for (let line = 0; line < lines; line += 1) {
            const f = line / (lines - 1);
            const y = topY + span * f;
            // Alpha along the height: rises quickly from the foot, falls away to the top.
            const profile = Math.pow(Math.sin(Math.min(1, (1 - f) * 1.15) * Math.PI * 0.5), 1.3) * smoothstep(0, 0.18, f) * 1.0 + 0.0;
            const rise = Math.pow(1 - f, 0.8) * smoothstep(0, 0.25, f) * smoothstep(0, 0.12, 1 - f + 0.02);
            const a = bright * Math.min(1, profile * 0.6 + rise * 0.7) * 0.5;
            if (a <= 0.004) continue;
            const x = baseX + Math.sin(f * 5 + t * 0.9 + i * 1.7) * sway + Math.sin(f * 11 - t * 1.4 + i) * sway * 0.3;
            const half = w * (0.7 + 0.5 * f);
            const gradient = context.createLinearGradient(x - half, 0, x + half, 0);
            gradient.addColorStop(0, `rgba(${rgb}, 0)`);
            gradient.addColorStop(0.5, `rgba(${rgb}, ${a})`);
            gradient.addColorStop(1, `rgba(${rgb}, 0)`);
            context.fillStyle = gradient;
            context.globalAlpha = 1;
            // Each strip overlaps the next by half (at half strength) so no seams show between the strips.
            context.fillRect(x - half, y - span / lines * 0.5, half * 2, (span / lines) * 2);
          }
        }
        // Fine light motes drift upward through the curtains.
        for (let m = 0; m < 10 + stageNo * 6; m += 1) {
          const f = (hash01(m, 91) + t * 0.05 * (0.5 + hash01(m, 92))) % 1;
          const mx = cx + (hash01(m, 93) - 0.5) * unit * 1.2 + Math.sin(f * 6 + m) * unit * 0.02;
          const my = bottomY - span * f;
          stamp(soft.accent, mx, my, unit * (0.012 + 0.012 * hash01(m, 94)), 0.6 * Math.sin(f * Math.PI));
        }
        context.globalAlpha = 1;
        // The dragon itself glows more at every stage.
        stamp(soft.gold, cx - unit * 0.1, height * toBoxY(0.7), unit * (0.45 + 0.08 * stageNo), 0.04 + 0.05 * stageNo + 0.12 * stage.peak);
        // The roar: waves of rolling cloud and light burst out of the dragon's mouth to the left, one after another (one more
        // wave at every stage); each is a crescent of curling cloud edged with a fine gold line.
        const roar = (phase - 0.5) / 0.3;
        if (roar > 0 && roar < 1) {
          for (let w = 0; w < stageNo; w += 1) {
            const q = roar - w * 0.13;
            if (q <= 0 || q >= 1) continue;
            const radius = unit * (0.12 + 0.85 * easeOutCubic(q));
            const fade = (1 - q) * smoothstep(0, 0.08, q);
            const from = Math.PI * 0.64;
            const to = Math.PI * 1.36;
            const puffs = 30;
            for (let n = 0; n <= puffs; n += 1) {
              const f = n / puffs;
              const angle = from + (to - from) * f;
              // The crescent is thickest in the middle and tapers to a point at both horns.
              const body = Math.sin(f * Math.PI);
              const jitter = (hash01(n + w * 40, 95) - 0.5) * unit * 0.025;
              const x = headX + Math.cos(angle) * radius * 0.72 + jitter;
              const y = headY + Math.sin(angle) * radius + jitter;
              const size = unit * (0.035 + 0.075 * body) * (0.8 + 0.5 * hash01(n + w * 40, 96));
              stamp(n % 2 ? soft.qi : soft.accent, x, y, size, 0.5 * fade * (0.3 + 0.7 * body));
              // Every few puffs curls over into a small spiral, like a classic auspicious cloud.
              if (n % 5 === 2) {
                for (let c = 0; c < 4; c += 1) {
                  const curl = c / 4 * Math.PI * 1.6 + n;
                  stamp(soft.gold, x + Math.cos(curl) * size * (0.3 + c * 0.12), y + Math.sin(curl) * size * (0.3 + c * 0.12), size * 0.34, 0.4 * fade * body);
                }
              }
            }
            context.globalAlpha = fade * 0.7;
            context.strokeStyle = `rgb(${look.gold})`;
            context.lineWidth = 2.2 * (1 - q) + 0.8;
            context.beginPath();
            context.ellipse(headX, headY, radius * 0.72, radius, 0, from, to);
            context.stroke();
          }
          stamp(soft.gold, headX, headY, unit * 0.24 * Math.sin(roar * Math.PI), 0.55);
          stamp(soft.accent, headX, headY, unit * 0.1 * Math.sin(roar * Math.PI), 0.7);
        }
      }
      // The dragon breathes in: silky ribbons of jade-gold qi leave its mouth, wind round his body in a spiral (half of each
      // turn behind him, half in front) and sink into the dantian, where each lands in a bloom. Two more at every stage.
      const bodyX = cx + unit * 0.0356;
      const ribbons = 1 + stageNo * 2;
      for (let k = 0; k < ribbons; k += 1) {
        const start = 0.02 + hash01(k, 84) * 0.18;
        const head = (phase - start) / 0.32;
        if (head <= 0 || head >= 1.25) continue;
        const dir = k % 2 ? 1 : -1;
        const turns = 2 + hash01(k, 85) * 0.6;
        const phase0 = hash01(k, 86) * 6.28;
        const pointAt = (u: number): { x: number; y: number; depth: number } => {
          const e = Math.min(1, Math.max(0, u));
          const spiral = easeInQuad(e);
          const radius = unit * (0.46 * (1 - spiral) ** 1.2 + 0.015);
          const angle = phase0 + dir * e * Math.PI * 2 * turns;
          return {
            x: headX + (bodyX - headX) * easeOutCubic(e) * 0.55 + Math.cos(angle) * radius * (e < 0.15 ? e / 0.15 : 1) + (bodyX - headX) * spiral * 0.45,
            y: headY + (cy - headY) * e + Math.sin(angle) * radius * 0.32 - Math.sin(e * Math.PI) * unit * 0.1,
            depth: Math.sin(angle),
          };
        };
        const tail = Math.max(0, head - 0.4);
        const front = Math.min(1, head);
        const segments = 34;
        context.lineCap = "round";
        for (let n = 0; n < segments; n += 1) {
          const u0 = tail + (front - tail) * (n / segments);
          const u1 = tail + (front - tail) * ((n + 1) / segments);
          const p0 = pointAt(u0);
          const p1 = pointAt(u1);
          // In front of him a ribbon only passes below his chest, never across his face.
          const inFront = p1.depth > 0 && p1.y > height * toBoxY(0.56);
          if (inFront !== (part === "front")) continue;
          const f = (n + 1) / segments;
          const fade = Math.pow(f, 1.4) * (1 - smoothstep(0.96, 1.25, head));
          const widthBase = unit * (0.008 + 0.008 * f);
          context.globalAlpha = fade * (0.28 + 0.2 * stage.inhale);
          context.strokeStyle = `rgb(${look.qi})`;
          context.lineWidth = widthBase * 3.2;
          context.beginPath(); context.moveTo(p0.x, p0.y); context.lineTo(p1.x, p1.y); context.stroke();
          context.globalAlpha = fade * (0.75 + 0.2 * stage.inhale);
          context.strokeStyle = `rgb(${look.gold})`;
          context.lineWidth = widthBase * 1.3;
          context.beginPath(); context.moveTo(p0.x, p0.y); context.lineTo(p1.x, p1.y); context.stroke();
          context.globalAlpha = fade * 0.9;
          context.strokeStyle = `rgb(${look.accent})`;
          context.lineWidth = widthBase * 0.45;
          context.beginPath(); context.moveTo(p0.x, p0.y); context.lineTo(p1.x, p1.y); context.stroke();
        }
        // The bright head of the ribbon, with a few sparks it sheds.
        const tip = pointAt(front);
        if (head < 1 && (tip.depth > 0 && tip.y > height * toBoxY(0.56)) === (part === "front")) {
          stamp(soft.accent, tip.x, tip.y, unit * 0.05, 0.9);
          stamp(soft.gold, tip.x, tip.y, unit * 0.1, 0.45);
          for (let sp = 0; sp < 2; sp += 1) {
            const trail = pointAt(front - 0.04 * (sp + 1));
            stamp(soft.accent, trail.x + (hash01(k + sp, 87) - 0.5) * unit * 0.03, trail.y + (hash01(k + sp, 88) - 0.5) * unit * 0.03, unit * 0.014, 0.8);
          }
        }
        // Landing in the dantian: a bloom of petals of light.
        if (part === "front" && head > 0.96 && head < 1.25) {
          const bloom = smoothstep(0.96, 1.05, head) * (1 - smoothstep(1.05, 1.25, head));
          stamp(soft.gold, cx, cy, unit * (0.1 + 0.03 * stageNo) * (0.6 + 0.4 * bloom), 0.7 * bloom);
          stamp(soft.accent, cx, cy, unit * 0.05, 0.8 * bloom);
        }
      }
      context.globalAlpha = 1;
      // Mist hugs the dragon's body: banks of cloud flow along its whole length, from the head over the shoulders and
      // back to the tail tip, some tucked behind the body and some wrapped across its front. More at every stage.
      const route: ReadonlyArray<readonly [number, number]> = [[-0.44, 0.4], [-0.44, 0.52], [-0.34, 0.63], [-0.14, 0.65], [0.08, 0.66], [0.27, 0.64], [0.4, 0.52], [0.41, 0.4]];
      const along = (s01: number): { x: number; y: number; nx: number; ny: number } => {
        const scaled = Math.min(0.9999, Math.max(0, s01)) * (route.length - 1);
        const i = Math.floor(scaled);
        const f = scaled - i;
        const [x0, y0] = route[i]!;
        const [x1, y1] = route[i + 1]!;
        const dx = x1 - x0;
        const dy = y1 - y0;
        const len = Math.hypot(dx, dy) || 1;
        return { x: cx + (x0 + dx * f) * unit, y: height * toBoxY(y0 + dy * f), nx: -dy / len, ny: dx / len };
      };
      const mistBanks = 20 + stageNo * 8;
      for (let i = 0; i < mistBanks; i += 1) {
        const front = i % 2 === 1;
        if (front !== (part === "front")) continue;
        const s01 = (hash01(i, 97) + t * 0.025 * (0.7 + 0.6 * hash01(i, 98))) % 1;
        const spot = along(s01);
        const side = (hash01(i, 99) - 0.5) * unit * 0.2;
        const x = spot.x + spot.nx * side;
        const y = spot.y + spot.ny * side * 0.9 + Math.sin(t * 1.3 + i) * unit * 0.008;
        const edge = Math.sin(s01 * Math.PI) ** 0.6;
        const size = unit * (0.13 + 0.1 * hash01(i, 100));
        const a = (front ? 0.3 : 0.7) * edge * (0.8 + 0.2 * stage.breath);
        stamp(i % 3 === 0 ? soft.gold : soft.qi, x, y, size, a);
        stamp(soft.accent, x + size * 0.2, y - size * 0.12, size * 0.55, a * 0.75);
        stamp(soft.accent, x - size * 0.35, y + size * 0.1, size * 0.3, a * 0.6);
      }
      // The cloud sea: broad soft banks drifting past under the dragon, some behind its body and some in front of its legs.
      const banks = 4 + stageNo * 4;
      for (let i = 0; i < banks; i += 1) {
        const front = hash01(i, 86) > 0.55;
        if (front !== (part === "front")) continue;
        const drift = ((hash01(i, 87) + t * 0.035 * (0.6 + hash01(i, 88))) % 1);
        const x = cx + (drift - 0.5) * unit * 1.9;
        const y = height * toBoxY(0.84 + 0.12 * hash01(i, 89)) + Math.sin(t + i) * unit * 0.008;
        const edge = Math.sin(drift * Math.PI);
        const size = unit * (0.16 + 0.12 * hash01(i, 90));
        stamp(i % 3 === 0 ? soft.gold : soft.qi, x, y, size, (front ? 0.16 : 0.26) * edge * (0.8 + 0.2 * stage.breath));
        stamp(soft.accent, x + size * 0.25, y - size * 0.1, size * 0.6, (front ? 0.1 : 0.16) * edge);
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 太古's treasure, the dragon seal: it floats above his head, bobbing and turning slightly, a pool of jade light
     * round it and one more ring of gold light circling it at every stage (1, 2, 3, 4); at the peak it flares.
     */
    const dragonSealItem = (stageNo: number, cx: number, unit: number, t: number, stage: ReturnType<typeof qiStage>): void => {
      if (!sealItem) return;
      const h = unit * 0.34;
      const w = (h * sealItem.width) / sealItem.height;
      const x = cx + unit * 0.32;
      const y = height * toBoxY(0.17) + Math.sin(t * 1.1) * unit * 0.012;
      context.globalCompositeOperation = "lighter";
      stamp(soft.qi, x, y, unit * 0.3, 0.2 + 0.12 * stage.breath + 0.25 * stage.peak);
      stamp(soft.gold, x, y, unit * 0.2, 0.15 + 0.1 * stage.peak);
      // Rings of light, each tilted differently and turning at its own pace.
      for (let k = 0; k < stageNo; k += 1) {
        context.save();
        context.translate(x, y + unit * 0.02);
        context.rotate(-0.5 + k * 0.5 + Math.sin(t * 0.4 + k) * 0.08);
        context.globalAlpha = 0.5 + 0.3 * stage.breath;
        context.strokeStyle = `rgb(${k % 2 ? look.accent : look.gold})`;
        context.lineWidth = 1.6;
        context.beginPath();
        context.ellipse(0, 0, unit * (0.19 + 0.025 * k), unit * (0.055 + 0.01 * k), 0, t * (k % 2 ? 1 : -1) * 0.3, t * (k % 2 ? 1 : -1) * 0.3 + Math.PI * 1.6);
        context.stroke();
        context.restore();
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
      context.drawImage(sealItem, x - w / 2, y - h / 2, w, h);
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = 0.18 + 0.3 * stage.peak;
      context.drawImage(sealItem, x - w / 2, y - h / 2, w, h);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 天尊's breathing in: embers rise round his body and circle it, half behind him and half in front, a ring of them at
     * every height; then each in turn tightens its spiral and sinks into the dantian in a flare. More embers at every stage.
     */
    const emberOrbit = (part: "back" | "front", phase: number, stage: ReturnType<typeof qiStage>, cx: number, cy: number, unit: number): void => {
      const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
      const count = 14 + stageNo * 7;
      const baseY = height * toBoxY(0.82);
      const topY = height * toBoxY(0.3);
      const bodyX = cx + unit * 0.0356;
      context.globalCompositeOperation = "lighter";
      let flare = 0;
      for (let index = 0; index < count; index += 1) {
        const appear = 0.02 + hash01(index, 1) * 0.12;
        const sink = 0.3 + hash01(index, 2) * 0.2;
        const end = sink + 0.12;
        if (phase < appear || phase > end) continue;
        const sinking = smoothstep(sink, end, phase);
        const level = hash01(index, 3);
        const radius = unit * (0.26 + 0.2 * hash01(index, 4)) * (1 - easeInQuad(sinking));
        const turns = (phase - appear) * (5 + 2 * hash01(index, 5)) * Math.PI * 2 * (index % 2 ? 1 : -1) + hash01(index, 6) * 6.28;
        const rise = smoothstep(appear, sink, phase);
        const y0 = baseY + (topY - baseY) * Math.min(1, level * 0.9 + rise * 0.25);
        for (let age = 0; age < 9; age += 1) {
          const back = age * 0.06;
          const angle = turns - back * (index % 2 ? 1 : -1) * 3;
          const depth = Math.sin(angle);
          if ((depth > 0) !== (part === "front")) continue;
          const yy = y0 + (cy - y0) * easeInQuad(sinking) + depth * radius * 0.3;
          const x = bodyX + Math.cos(angle) * radius;
          const fade = (1 - age / 9) * smoothstep(appear, appear + 0.04, phase) * (1 - smoothstep(end - 0.03, end, phase));
          const size = unit * (0.058 - age * 0.005) * (0.8 + 0.4 * level);
          stamp(age === 0 ? soft.accent : age < 3 ? soft.gold : soft.qi, x, yy, size, Math.min(1, (0.75 + 0.5 * stage.inhale) * fade));
          if (age === 0) stamp(soft.gold, x, yy, size * 2.2, 0.35 * fade);
        }
        if (sinking > 0.85) flare += 1 - smoothstep(0.85, 1, sinking);
      }
      if (part === "front" && flare > 0) stamp(soft.gold, cx, cy, unit * (0.1 + 0.02 * stageNo), Math.min(0.8, 0.12 * flare));
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /**
     * 天尊's sun-shooting bow hovers at his side, burning; fire arrows (one more at every stage: 1, 2, 3, 4) hang in a fan
     * beside it, each bobbing and flickering on its own.
     */
    /** 天尊's sun-shooting bow, held upright in the hand beside the knee, and its fire arrows, stuck in a quiver behind the right shoulder. */
    const sunBow = (part: "back" | "front", stageNo: number, cx: number, unit: number, t: number, breath: number): void => {
      if (part === "back") {
        if (!arrowPicture) return;
        const arrowL = unit * 0.5;
        const arrowH = (arrowL * arrowPicture.height) / arrowPicture.width;
        for (let k = 0; k < Math.min(4, stageNo); k += 1) {
          // Their feathers vanish behind the shoulder, their fire heads rise past it in a loose fan.
          const angle = -0.82 - k * 0.2 + Math.sin(t * 1.1 + k * 1.7) * 0.02;
          const ox = cx + unit * 0.09;
          const oy = height * toBoxY(0.58);
          const ax = ox + Math.cos(angle) * arrowL * 0.5;
          const ay = oy + Math.sin(angle) * arrowL * 0.5;
          context.save();
          context.translate(ax, ay);
          context.rotate(angle);
          context.globalAlpha = 1;
          context.shadowColor = "rgba(255, 244, 200, 0.9)";
          context.shadowBlur = unit * 0.02;
          context.drawImage(arrowPicture, -arrowL / 2, -arrowH / 2, arrowL, arrowH * 1.7);
          context.shadowBlur = 0;
          context.globalCompositeOperation = "lighter";
          context.globalAlpha = 0.3;
          context.drawImage(arrowPicture, -arrowL / 2, -arrowH / 2, arrowL, arrowH * 1.7);
          context.restore();
        }
        return;
      }
      if (!bowPicture) return;
      const bowH = unit * 0.86;
      const bowW = (bowH * bowPicture.width) / bowPicture.height;
      const bx = cx + unit * 0.3;
      const by = height * toBoxY(0.56) + Math.sin(t * 1.3) * unit * 0.006;
      context.save();
      context.translate(bx, by);
      context.rotate(0.05);
      context.globalAlpha = 1;
      context.shadowColor = "rgba(255, 244, 200, 0.9)";
      context.shadowBlur = unit * 0.02;
      context.drawImage(bowPicture, -bowW / 2, -bowH / 2, bowW * 1.12, bowH);
      context.shadowBlur = 0;
      context.globalCompositeOperation = "lighter";
      context.globalAlpha = 0.45;
      context.drawImage(bowPicture, -bowW / 2, -bowH / 2, bowW, bowH);
      context.drawImage(bowPicture, -bowW / 2, -bowH / 2, bowW, bowH);
      context.restore();
      context.globalCompositeOperation = "lighter";
      stamp(soft.gold, bx, by, unit * 0.26, 0.1 + 0.08 * breath);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    /** 半神's eyes: a violet light in the irises and a few sparks that jump off them, brighter at every stage. */
    const eyes = (stageNo: number, cx: number, unit: number, phase: number, stage: ReturnType<typeof qiStage>): void => {
      const ey = height * toBoxY(0.415);
      const dx = unit * 0.0303;
      const flick = Math.floor(phase * 30);
      context.globalCompositeOperation = "lighter";
      for (const side of [-1, 1]) {
        const ex = cx + unit * 0.0356 + side * dx;
        stamp(soft.qi, ex, ey, unit * 0.05, (0.5 + 0.1 * stageNo) * (0.8 + 0.2 * stage.breath));
        stamp(soft.accent, ex, ey, unit * 0.022, 0.5 + 0.12 * stageNo);
        const seed = flick * 5 + (side > 0 ? 1 : 0);
        if (hash01(seed, 81) < 0.12 + 0.1 * stageNo) bolt(ex, ey, -Math.PI / 2 + side * (0.3 + hash01(seed, 82)), unit * 0.07, seed, 0.9);
      }
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
    };

    const draw = (timeMs: number): void => {
      const phase = reduced ? 0.7 : cyclePhase(timeMs, periodMs);
      const stage = qiStage(phase);
      const unit = Math.min(width, height) * UNIT_SCALE;
      const reach = unit * look.reach;
      const cx = width * toBox(look.core.x);
      const cy = height * toBoxY(look.core.y);
      context.clearRect(0, 0, width, height);
      if (front) {
        if (look.signature === "runes") {
          const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
          const t = phase * Math.PI * 2;
          talismans(stageNo, cx, reach, unit, t, "front");
          context.globalCompositeOperation = "lighter";
          // Drawn twice, as the back layer's light is, so both halves of the circle glow alike.
          const near = talismanSpots(stageNo, cx, reach, unit, t).filter(spot => isFrontTalisman(spot.angle));
          talismanGlow(near, unit, stage.breath);
          talismanGlow(near, unit, stage.breath);
          context.globalAlpha = 1;
          context.globalCompositeOperation = "source-over";
        }
        if (look.signature === "eternal") eternalSwords("front", cx, cy, reach, unit, phase * Math.PI * 2, stage);
        if (look.signature === "eternal") { timeInhale(phase, cx, cy, unit, reach); phoenix(cx, unit, phase * Math.PI * 2, stage); }
        if (look.signature === "stars") starInhale(phase, cx, cy, unit, Math.min(4, Math.max(1, look.layer ?? 4)));
        if (look.signature === "bagua") dragonSpirit("front", phase, stage, cx, cy, unit);
        if (look.signature === "bagua") dragonSealItem(Math.min(4, Math.max(1, look.layer ?? 1)), cx, unit, phase * Math.PI * 2, stage);
        if (look.signature === "flame") emberOrbit("front", phase, stage, cx, cy, unit);
        if (look.signature === "flame") sunBow("front", Math.min(4, Math.max(1, look.layer ?? 1)), cx, unit, phase * Math.PI * 2, stage.breath);
        if (look.signature === "lightning") lightningInhale(phase, stage, cx, cy, reach, unit);
        if (look.signature === "lightning") thunderOrbs("front", phase, cx, cy, reach, unit);
        if (look.signature === "lightning" && look.layer !== undefined && look.layer >= 4) discharge("front", phase, cx, cy, reach, unit, Math.floor(timeMs / periodMs));
        if (look.signature === "lightning") eyes(Math.min(4, Math.max(1, look.layer ?? 1)), cx, unit, phase, stage);
        if (look.signature === "pillar") scarves("front", Math.min(4, Math.max(1, look.layer ?? 1)), cx, cy, unit, phase * Math.PI * 2, stage.breath);
        if (hasSoul) {
          spiritSword("front", soulStage, cx, cy, unit, phase * Math.PI * 2, stage);
        }
        if (look.signature === "core") {
          coreThroughRobe(phase, stage, cx + unit * 0.024, cy + unit * 0.02, unit);
          context.globalAlpha = 1;
          context.globalCompositeOperation = "source-over";
        }
        return;
      }
      context.globalCompositeOperation = "lighter";

      // The aura swells with the breath and blazes at the peak.
      stamp(soft.qi, cx, cy, reach * (1.7 + 0.4 * stage.breath), (0.2 + 0.2 * stage.breath + 0.28 * stage.peak) * Math.min(1.3, intensity));
      stamp(soft.accent, cx, cy, reach * (0.9 + 0.5 * stage.peak), (0.14 + 0.34 * stage.circulate + 0.4 * stage.peak) * Math.min(1, intensity + 0.2));

      // The wings are solid shapes, so they are drawn normally, under the additive light.
      context.globalCompositeOperation = "source-over";
      if (look.signature === "runes") talismans(Math.min(4, Math.max(1, look.layer ?? 1)), cx, reach, unit, phase * Math.PI * 2, "back");
      if (hasSoul) {
        spiritSword("back", soulStage, cx, cy, unit, phase * Math.PI * 2, stage);
        infantBody(soulStage, cx, unit, phase * Math.PI * 2, stage);
      }
      if (look.signature === "eternal") eternalSwords("back", cx, cy, reach, unit, phase * Math.PI * 2, stage);
      if (look.signature === "bagua") dragonSpirit("back", phase, stage, cx, cy, unit);
      if (look.signature === "flame") sunBow("back", Math.min(4, Math.max(1, look.layer ?? 1)), cx, unit, phase * Math.PI * 2, stage.breath);
      if (look.signature === "pillar") scarves("back", Math.min(4, Math.max(1, look.layer ?? 1)), cx, cy, unit, phase * Math.PI * 2, stage.breath);
      if (look.signature === "wisps") cushion(Math.min(10, Math.max(1, look.layer ?? 1)));
      adornments(phase, stage, cx, reach, unit);
      if (look.signature === "lightning") {
        const stageNo = Math.min(4, Math.max(1, look.layer ?? 1));
        trident(stageNo, cx, unit, phase * Math.PI * 2, Math.floor(phase * 24));
        strikes(stageNo, cx, reach, unit, phase, Math.floor(timeMs / periodMs));
      }
      context.globalCompositeOperation = "lighter";
      // Drawn twice in additive light so the realm's sign reads clearly over the shared breathing.
      signature(phase, stage, cx, cy, reach, unit);
      signature(phase, stage, cx, cy, reach, unit);
      // The nascent soul's light stays with him in the realms after 元嬰 (drawn twice, like the realm's own sign).
      if (look.soul !== undefined && look.signature !== "infant") {
        infantLight(soulStage, phase, stage, cx, unit, phase * Math.PI * 2);
        infantLight(soulStage, phase, stage, cx, unit, phase * Math.PI * 2);
      }

      // A ground ring of light that glows with the breath.
      // A ground ring of light from 築基 on.
      if (intensity >= 0.5 && !look.noGroundRing) {
        ring(cx, height * toBoxY(0.93), reach * (0.95 + 0.1 * stage.breath), 0.2, look.qi, 0.34 + 0.4 * stage.breath, 3);
        ring(cx, height * toBoxY(0.93), reach * (0.6 + 0.1 * stage.breath), 0.2, look.accent, 0.2 + 0.3 * stage.breath, 2);
      }

      // Inhale: qi streams in from every side and brightens as it nears the core.
      if (look.signature === "flame") {
        flameInhale(phase, stage, cx, cy, reach, unit);
      } else if (look.signature === "lightning") {
        lightningInhale(phase, stage, cx, cy, reach, unit);
      } else if (look.signature === "eternal") {
        // 永恆 breathes in through the falling sand (drawn over him, in the front layer).
      } else if (look.signature === "stars") {
        // 主宰 breathes in through the constellations (drawn over him, in the front layer).
      } else for (let index = 0; index < inhaleCount; index += 1) {
        const start = hash01(index, 1) * 0.26;
        const progress = (phase - 0.02 - start) / 0.16;
        if (progress <= 0 || progress >= 1) continue;
        const angle = hash01(index, 2) * Math.PI * 2;
        const far = reach * (0.8 + hash01(index, 3) * 0.2);
        const pull = easeInQuad(progress);
        const swirl = angle + progress * 1.1;
        const x = cx + Math.cos(swirl) * far * (1 - pull);
        const y = cy + Math.sin(swirl) * far * (1 - pull) * 0.85;
        const trail = easeInQuad(Math.max(0, progress - 0.1));
        const tx = cx + Math.cos(angle + (progress - 0.1) * 1.1) * far * (1 - trail);
        const ty = cy + Math.sin(angle + (progress - 0.1) * 1.1) * far * (1 - trail) * 0.85;
        context.globalAlpha = Math.min(1, 0.7 * smoothstep(0, 0.2, progress) * (1 - smoothstep(0.85, 1, progress)));
        context.strokeStyle = `rgba(${look.qi}, 1)`;
        context.lineWidth = 2.2;
        context.beginPath();
        context.moveTo(tx, ty);
        context.lineTo(x, y);
        context.stroke();
        const warm = index % 3 === 0;
        stamp(warm ? soft.gold : soft.accent, x, y, unit * (warm ? 0.05 : 0.04) * (0.7 + progress), 0.95 * stage.inhale + 0.25);
      }

      // Circulate: a bright ribbon of qi circles the body, rising along the back and falling over the front.
      const spin = phase * Math.PI * 2 * 2.2;
      if (look.signature === "lightning") thunderOrbs("back", phase, cx, cy, reach, unit);
      for (let index = 0; index < (look.signature === "lightning" ? 0 : orbitCount); index += 1) {
        for (let tail = 0; tail < 5; tail += 1) {
          const angle = spin + (index / orbitCount) * Math.PI * 2 - tail * 0.09;
          const lift = Math.sin(angle * 0.5);
          const x = cx + Math.cos(angle) * reach * 0.8;
          const y = cy - reach * 0.15 + Math.sin(angle) * reach * 0.4 - lift * reach * 0.3;
          const fade = 1 - tail / 5;
          stamp(tail === 0 ? soft.accent : soft.qi, x, y, unit * (0.085 - tail * 0.012), stage.circulate * 0.85 * fade);
        }
      }

      // Peak: golden rings spread out from the core, and a halo shines over each head.
      for (let index = 0; index < (look.signature === "lightning" || look.signature === "flame" || look.signature === "bagua" || look.signature === "stars" || look.signature === "eternal" ? 0 : intensity < 0.5 ? 1 : RING_COUNT); index += 1) {
        const rise = (phase - (0.56 + index * 0.06)) / 0.3;
        if (rise <= 0 || rise >= 1) continue;
        const radius = reach * (0.2 + 0.8 * easeOutCubic(rise));
        ring(cx, cy, radius, 0.78, look.gold, (1 - rise) * 0.95, 5 * (1 - rise) + 1.5);
        ring(cx, cy, radius * 0.94, 0.78, look.accent, (1 - rise) * 0.5, 2);
      }
      look.halos.forEach((halo, index) => {
        const hx = width * toBox(halo.x);
        const hy = height * toBoxY(halo.y);
        const pulse = 0.85 + 0.15 * Math.sin(phase * Math.PI * 8 + index);
        stamp(soft.gold, hx, hy, unit * 0.34 * pulse, stage.peak * 0.7);
        ring(hx, hy, unit * 0.16 * pulse, 0.3, look.gold, stage.peak * 0.95, 3.5);
        ring(hx, hy, unit * 0.115 * pulse, 0.3, look.accent, stage.peak * 0.7, 2);
      });

      // Exhale: the glow bursts outward and fades.
      for (let index = 0; index < exhaleCount; index += 1) {
        const progress = (phase - 0.8 - hash01(index, 4) * 0.06) / 0.18;
        if (progress <= 0 || progress >= 1) continue;
        const angle = hash01(index, 5) * Math.PI * 2;
        const distance = reach * (0.2 + 0.78 * easeOutCubic(progress)) * (0.7 + hash01(index, 6) * 0.5);
        stamp(index % 4 === 0 ? soft.gold : soft.qi, cx + Math.cos(angle) * distance, cy + Math.sin(angle) * distance * 0.8, unit * 0.05, (1 - progress) * 0.9);
      }

      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    };

    if (reduced) {
      draw(0);
    } else {
      const start = performance.now();
      const tick = (now: number): void => {
        draw(now - start);
        frame = requestAnimationFrame(tick);
      };
      frame = requestAnimationFrame(tick);
    }
    return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
  }, [look, periodMs, front]);

  return <canvas ref={canvasRef} className="qi-breath" aria-hidden="true" />;
}
