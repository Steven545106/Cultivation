import { useEffect, useRef } from "react";

/**
 * 主宰's whole card turns into a sea of stars: a deep night sky with a milky way and drifting nebulae, hundreds of twinkling
 * stars, and, one more at every stage, a constellation drawn in fine lines of light that a bright glint runs along.
 * It fills whatever box it is placed in (the host must be `position: relative`) and sits behind the host's contents.
 */

type Star = readonly [number, number];
interface Constellation { readonly name: string; readonly stars: readonly Star[]; readonly edges: readonly (readonly [number, number])[] }

const CONSTELLATIONS: readonly Constellation[] = [
  // 北斗七星, the Dipper, a bowl and a long handle, upper left.
  { name: "dipper", stars: [[0.07, 0.17], [0.15, 0.2], [0.23, 0.18], [0.3, 0.24], [0.34, 0.14], [0.43, 0.12], [0.45, 0.22], [0.34, 0.32]], edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 3]] },
  // 仙后座, a W, upper right.
  { name: "cassiopeia", stars: [[0.6, 0.12], [0.68, 0.24], [0.76, 0.14], [0.84, 0.26], [0.93, 0.1]], edges: [[0, 1], [1, 2], [2, 3], [3, 4]] },
  // 天龍座, a coiling dragon of stars, lower right.
  { name: "draco", stars: [[0.62, 0.66], [0.7, 0.6], [0.78, 0.64], [0.84, 0.74], [0.8, 0.84], [0.88, 0.9], [0.95, 0.82], [0.96, 0.7]], edges: [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]] },
  // 獵戶座, the hunter with his belt, lower left.
  { name: "orion", stars: [[0.06, 0.62], [0.2, 0.6], [0.1, 0.76], [0.15, 0.78], [0.2, 0.8], [0.08, 0.92], [0.24, 0.94], [0.14, 0.7]], edges: [[0, 7], [1, 7], [7, 2], [7, 3], [7, 4], [2, 3], [3, 4], [2, 5], [4, 6]] },
];

const hash = (seed: number, salt: number): number => {
  const v = Math.sin(seed * 127.1 + salt * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

export function StarSeaBackdrop({ stage = 4 }: { readonly stage?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return;
    const reduced = typeof window.matchMedia === "function" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const count = Math.min(4, Math.max(1, stage));
    let width = 0;
    let height = 0;
    let frame = 0;
    const resize = (): void => {
      const ratio = Math.min(2, window.devicePixelRatio || 1);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.max(1, Math.round(width * ratio));
      canvas.height = Math.max(1, Math.round(height * ratio));
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      sky = null;
    };
    const glint = (x: number, y: number, size: number, alpha: number, rgb: string): void => {
      const gradient = context.createRadialGradient(x, y, 0, x, y, size);
      gradient.addColorStop(0, `rgba(${rgb}, ${alpha})`);
      gradient.addColorStop(0.35, `rgba(${rgb}, ${alpha * 0.35})`);
      gradient.addColorStop(1, `rgba(${rgb}, 0)`);
      context.fillStyle = gradient;
      context.fillRect(x - size, y - size, size * 2, size * 2);
    };
    const sparkle = (x: number, y: number, size: number, alpha: number): void => {
      context.globalAlpha = alpha;
      context.strokeStyle = "rgb(235, 242, 255)";
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(x - size, y); context.lineTo(x + size, y);
      context.moveTo(x, y - size); context.lineTo(x, y + size);
      context.stroke();
    };
    // The still part of the sky (colour, milky way, dust lanes, thousands of faint stars, vignette) is painted once into a
    // slightly larger picture and only slid about a little; the twinkling stars and constellations are drawn over it each frame.
    let sky: HTMLCanvasElement | null = null;
    const PAD = 0.08;
    const buildSky = (): void => {
      const w = Math.round(width * (1 + PAD * 2));
      const h = Math.round(height * (1 + PAD * 2));
      const layer = document.createElement("canvas");
      layer.width = w;
      layer.height = h;
      const g = layer.getContext("2d");
      if (!g) return;
      const blob = (x: number, y: number, r: number, rgb: string, a: number): void => {
        const gradient = g.createRadialGradient(x, y, 0, x, y, r);
        gradient.addColorStop(0, `rgba(${rgb}, ${a})`);
        gradient.addColorStop(0.5, `rgba(${rgb}, ${a * 0.4})`);
        gradient.addColorStop(1, `rgba(${rgb}, 0)`);
        g.fillStyle = gradient;
        g.fillRect(x - r, y - r, r * 2, r * 2);
      };
      const base = g.createLinearGradient(0, 0, w * 0.4, h);
      base.addColorStop(0, "#02040f");
      base.addColorStop(0.45, "#080f2c");
      base.addColorStop(1, "#150f3a");
      g.fillStyle = base;
      g.fillRect(0, 0, w, h);
      // The milky way runs diagonally; a wavy centre line with a bright core and ragged edges.
      const angle = -0.62;
      const ca = Math.cos(angle);
      const sa = Math.sin(angle);
      const along = (u: number): [number, number] => {
        const wave = Math.sin(u * 5.3) * 0.05 + Math.sin(u * 11.7 + 1) * 0.02;
        return [w * 0.5 + ca * u * w * 1.3 - sa * wave * h, h * 0.52 + sa * u * w * 1.3 + ca * wave * h];
      };
      g.globalCompositeOperation = "lighter";
      // Broad coloured nebulae.
      const palette = ["70, 90, 230", "120, 80, 220", "40, 150, 220", "200, 90, 200", "60, 110, 255"];
      for (let i = 0; i < 70; i += 1) {
        const u = hash(i, 11) - 0.5;
        const [bx, by] = along(u);
        const spread = (hash(i, 12) - 0.5) * 0.34 * Math.min(w, h);
        const x = bx - sa * spread;
        const y = by + ca * spread;
        blob(x, y, Math.min(w, h) * (0.12 + 0.2 * hash(i, 13)), palette[Math.floor(hash(i, 14) * palette.length)]!, 0.05 + 0.07 * (1 - Math.abs(u) * 1.4));
      }
      // Outlying soft clouds, in the corners.
      [[0.1, 0.12, "90, 60, 200"], [0.92, 0.2, "40, 120, 220"], [0.85, 0.92, "170, 70, 190"], [0.12, 0.88, "50, 90, 220"]].forEach(([nx, ny, rgb]) => blob(w * (nx as number), h * (ny as number), Math.min(w, h) * 0.45, rgb as string, 0.12));
      // The bright core of the band.
      for (let i = 0; i < 22; i += 1) {
        const u = (hash(i, 21) - 0.5) * 0.7;
        const [x, y] = along(u);
        blob(x, y, Math.min(w, h) * (0.1 + 0.1 * hash(i, 22)), hash(i, 23) > 0.6 ? "255, 226, 190" : "200, 214, 255", 0.11 * (1 - Math.abs(u) * 1.2));
      }
      // Dark dust lanes cut across the band, which is what gives it depth.
      g.globalCompositeOperation = "source-over";
      for (let i = 0; i < 46; i += 1) {
        const u = (hash(i, 31) - 0.5) * 1.0;
        const [bx, by] = along(u);
        const spread = (hash(i, 32) - 0.5) * 0.12 * Math.min(w, h);
        blob(bx - sa * spread, by + ca * spread, Math.min(w, h) * (0.05 + 0.08 * hash(i, 33)), "2, 4, 16", 0.3);
      }
      g.globalCompositeOperation = "lighter";
      // Thousands of faint stars, thick along the band and scattered elsewhere.
      const faint = Math.round(Math.min(2600, (w * h) / 220));
      for (let i = 0; i < faint; i += 1) {
        let x = hash(i, 41) * w;
        let y = hash(i, 42) * h;
        if (hash(i, 43) < 0.7) {
          const u = (hash(i, 44) - 0.5) * 1.3;
          const [bx, by] = along(u);
          const spread = (hash(i, 45) + hash(i, 46) - 1) * 0.3 * Math.min(w, h);
          x = bx - sa * spread;
          y = by + ca * spread;
        }
        const warm = hash(i, 47);
        g.fillStyle = warm > 0.82 ? "rgba(255, 224, 180, 0.6)" : warm < 0.2 ? "rgba(170, 195, 255, 0.6)" : "rgba(235, 240, 255, 0.5)";
        const r = hash(i, 48) > 0.93 ? 1.1 : 0.55;
        g.globalAlpha = 0.25 + 0.6 * hash(i, 49);
        g.beginPath();
        g.arc(x, y, r, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      // Vignette.
      g.globalCompositeOperation = "source-over";
      const vignette = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
      vignette.addColorStop(0, "rgba(2, 3, 12, 0)");
      vignette.addColorStop(1, "rgba(2, 3, 12, 0.65)");
      g.fillStyle = vignette;
      g.fillRect(0, 0, w, h);
      sky = layer;
    };
    const draw = (timeMs: number): void => {
      const t = reduced ? 3 : timeMs / 1000;
      if (!sky) buildSky();
      context.clearRect(0, 0, width, height);
      context.globalCompositeOperation = "source-over";
      context.globalAlpha = 1;
      if (sky) {
        const driftX = Math.sin(t * 0.04) * width * PAD * 0.6;
        const driftY = Math.cos(t * 0.03) * height * PAD * 0.4;
        context.drawImage(sky, -width * PAD + driftX, -height * PAD + driftY);
      }
      // A couple of slow, faint coloured breaths of light over the nebula.
      context.globalCompositeOperation = "lighter";
      glint(width * (0.3 + Math.sin(t * 0.07) * 0.05), height * 0.35, Math.max(width, height) * 0.4, 0.05 + 0.03 * Math.sin(t * 0.3), "110, 120, 255");
      glint(width * (0.72 + Math.cos(t * 0.06) * 0.05), height * 0.7, Math.max(width, height) * 0.35, 0.05 + 0.03 * Math.cos(t * 0.25), "190, 120, 255");
      const bandAngle = -0.62;
      const bandCos = Math.cos(bandAngle);
      const bandSin = Math.sin(bandAngle);
      // Stars: a few hundred, the near ones brighter and twinkling at their own pace; a slow drift as the sky turns.
      const drift = Math.sin(t * 0.05) * 5;
      const stars = Math.round(Math.min(150, (width * height) / 1800));
      for (let i = 0; i < stars; i += 1) {
        const onBand = hash(i, 7) < 0.45;
        let x = hash(i, 1) * width;
        let y = hash(i, 2) * height;
        if (onBand) {
          const along = (hash(i, 3) - 0.5) * 1.25;
          const across = (hash(i, 4) - 0.5) * 0.28 * Math.min(width, height);
          x = width * 0.5 + bandCos * along * width - bandSin * across;
          y = height * 0.5 + bandSin * along * width + bandCos * across;
        }
        const big = hash(i, 5);
        const size = big > 0.95 ? 2.2 : big > 0.8 ? 1.5 : 1.1;
        const twinkle = 0.45 + 0.55 * Math.sin(t * (0.8 + hash(i, 6) * 1.6) + i * 1.3);
        context.globalAlpha = (big > 0.85 ? 0.95 : 0.65) * Math.max(0.1, twinkle);
        context.fillStyle = hash(i, 8) > 0.8 ? "rgb(255, 232, 190)" : hash(i, 8) < 0.15 ? "rgb(190, 210, 255)" : "rgb(240, 245, 255)";
        context.beginPath();
        context.arc(x + drift * (0.3 + size * 0.15), y, size, 0, Math.PI * 2);
        context.fill();
        if (big > 0.9) {
          glint(x + drift, y, 10 + 6 * twinkle, 0.5 * twinkle, "200, 220, 255");
          // A faint cross of diffraction spikes on the brightest.
          if (big > 0.95) {
            context.globalAlpha = 0.5 * Math.max(0.1, twinkle);
            context.strokeStyle = "rgb(225, 235, 255)";
            context.lineWidth = 0.8;
            const spike = 6 + 6 * twinkle;
            context.beginPath();
            context.moveTo(x + drift - spike, y); context.lineTo(x + drift + spike, y);
            context.moveTo(x + drift, y - spike); context.lineTo(x + drift, y + spike);
            context.stroke();
          }
        }
      }
      // Constellations: fine lines joining their stars, a bright glint running along each and the stars glowing.
      for (let c = 0; c < count; c += 1) {
        const pattern = CONSTELLATIONS[c]!;
        const point = (star: Star): [number, number] => [star[0] * width + drift * 0.5, star[1] * height];
        context.lineCap = "round";
        pattern.edges.forEach(([from, to], index) => {
          const [x0, y0] = point(pattern.stars[from]!);
          const [x1, y1] = point(pattern.stars[to]!);
          context.globalAlpha = 0.28;
          context.strokeStyle = "rgb(170, 195, 255)";
          context.lineWidth = 1;
          context.beginPath(); context.moveTo(x0, y0); context.lineTo(x1, y1); context.stroke();
          // The glint runs through the edges one after another, once every ~8 s.
          const cycle = (t / 8 + c * 0.23) % 1;
          const local = cycle * pattern.edges.length - index;
          if (local > 0 && local < 1) {
            const gx = x0 + (x1 - x0) * local;
            const gy = y0 + (y1 - y0) * local;
            context.globalAlpha = 0.9;
            context.strokeStyle = "rgb(255, 245, 215)";
            context.lineWidth = 1.6;
            context.beginPath(); context.moveTo(x0 + (x1 - x0) * Math.max(0, local - 0.35), y0 + (y1 - y0) * Math.max(0, local - 0.35)); context.lineTo(gx, gy); context.stroke();
            glint(gx, gy, 8, 0.9, "255, 235, 190");
          }
        });
        pattern.stars.forEach((star, index) => {
          const [x, y] = point(star);
          const pulse = 0.7 + 0.3 * Math.sin(t * 1.6 + index * 1.7 + c);
          glint(x, y, 13, 0.7 * pulse, "190, 210, 255");
          context.globalAlpha = 1;
          context.fillStyle = "rgb(255, 250, 235)";
          context.beginPath(); context.arc(x, y, 2.2, 0, Math.PI * 2); context.fill();
          sparkle(x, y, 6 + 3 * pulse, 0.8 * pulse);
        });
      }
      // A shooting star every so often.
      const shot = (t % 9) / 9;
      if (shot < 0.12) {
        const f = shot / 0.12;
        const sx = width * (0.15 + 0.5 * hash(Math.floor(t / 9), 9));
        const sy = height * 0.08;
        const x = sx + f * width * 0.28;
        const y = sy + f * height * 0.24;
        const trail = context.createLinearGradient(x - width * 0.12, y - height * 0.1, x, y);
        trail.addColorStop(0, "rgba(255, 255, 255, 0)");
        trail.addColorStop(1, "rgba(255, 245, 225, 0.95)");
        context.globalAlpha = 1 - f * 0.4;
        context.strokeStyle = trail;
        context.lineWidth = 1.8;
        context.beginPath(); context.moveTo(x - width * 0.12, y - height * 0.1); context.lineTo(x, y); context.stroke();
      }
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
    };
    const loop = (timeMs: number): void => {
      draw(timeMs);
      frame = window.requestAnimationFrame(loop);
    };
    resize();
    const observer = new ResizeObserver(() => { resize(); if (reduced) draw(0); });
    observer.observe(canvas);
    if (reduced) draw(0); else frame = window.requestAnimationFrame(loop);
    return () => { observer.disconnect(); window.cancelAnimationFrame(frame); };
  }, [stage]);
  return <canvas ref={canvasRef} aria-hidden="true" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", zIndex: -1, pointerEvents: "none", borderRadius: "inherit" }} />;
}
