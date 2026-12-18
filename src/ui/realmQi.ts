import type { RealmId } from "../features/cultivation";
import { SOLO_QI, type QiBreathLook } from "./QiBreathEffect";

/**
 * The look of the hero's meditation at each major realm: its colours, how
 * much qi moves, how far it reaches, one sign of the realm drawn over the breathing (see
 * QiBreathEffect's signature layer), and from the high realms on, wings on his back (from 半神)
 * in a grander style at every realm. The lotus seat (from 天尊) is a picture, see `getRealmLotus`.
 */
const REALM_QI: Readonly<Record<RealmId, Partial<QiBreathLook>>> = {
  // 凝氣: a few pale wisps; no halo yet.
  qi: { qi: "150, 214, 240", accent: "225, 245, 255", gold: "200, 230, 245", intensity: 0.3, reach: 0.36, halos: [], signature: "wisps" },
  // 築基: an amber rune circle laid on the ground as the foundation.
  foundation: { qi: "238, 190, 110", accent: "255, 236, 196", gold: "255, 208, 120", intensity: 0.5, reach: 0.42, signature: "runes" },
  // 結丹: a golden core forms at the dantian, with pellets of qi circling it.
  core: { qi: "190, 160, 255", accent: "255, 244, 214", gold: "255, 208, 96", intensity: 0.65, reach: 0.47, halos: [], noGroundRing: true, signature: "core" },
  // 元嬰: the nascent soul floats above his head.
  nascentSoul: { qi: "176, 140, 255", accent: "236, 222, 255", gold: "255, 206, 236", intensity: 0.75, reach: 0.5, halos: [], noGroundRing: true, topBleed: 0.32, signature: "infant" },
  // 天人: a pillar of light comes down from the sky.
  celestial: { halos: [], qi: "255, 246, 214", accent: "255, 255, 245", gold: "255, 222, 140", intensity: 0.85, reach: 0.53, signature: "pillar" },
  // 半神: violet lightning crackles round him; small wings of light.
  demigod: { halos: [], noGroundRing: true, qi: "170, 120, 255", accent: "232, 214, 255", gold: "210, 170, 255", intensity: 0.92, reach: 0.55, signature: "lightning", wings: 1, wingImage: { src: "/assets/realm/wings-demigod.webp", rootY: 0.61, width: 1.8 } },
  // 天尊: a crimson flame aura rises; flame wings and a crimson lotus.
  venerable: { halos: [], noGroundRing: true, qi: "255, 112, 72", accent: "255, 214, 160", gold: "255, 170, 80", intensity: 1.0, reach: 0.57, signature: "flame", wings: 2, wingImage: { src: "/assets/realm/wings-venerable.webp", rootY: 0.65, width: 1.7 } },
  // 太古: an ancient bagua turns about him; full feathered wings and a white jade lotus on lily pads.
  archaic: { halos: [], noGroundRing: true, qi: "120, 214, 170", accent: "220, 255, 236", gold: "214, 236, 160", intensity: 1.08, reach: 0.59, signature: "bagua", wings: 3, wingImage: { src: "/assets/realm/wings-archaic.webp", rootY: 0.64, width: 1.65 } },
  // 主宰: a field of stars wheels round him; two pairs of crystal wings and a sapphire crystal lotus.
  sovereign: { halos: [], noGroundRing: true, qi: "120, 150, 255", accent: "214, 226, 255", gold: "255, 220, 140", intensity: 1.16, reach: 0.61, signature: "stars", wings: 4, wingImage: { src: "/assets/realm/wings-sovereign.webp", rootY: 0.6, width: 1.75 } },
  // 永恆: rings of every colour turn, with sword lights circling; three pairs of gilded wings and a golden lotus.
  eternal: { halos: [], noGroundRing: true, qi: "190, 220, 255", accent: "255, 255, 255", gold: "255, 226, 150", intensity: 1.3, reach: 0.63, signature: "eternal", wings: 5, wingImage: { src: "/assets/realm/wings-eternal.webp", rootY: 0.6, width: 1.7 } },
};

/** Which minor stage of its realm a stage id is, counting from 1 ("qi-3" is 3). */
export function stageLayer(stageId: string | undefined): number | undefined {
  const match = /-(\d+)$/.exec(stageId ?? "");
  return match ? Number(match[1]) : undefined;
}

export function getRealmQiLook(realmId: RealmId, base: QiBreathLook = SOLO_QI, layer?: number): QiBreathLook {
  const look: QiBreathLook = { ...base, ...REALM_QI[realmId], };
  // 凝氣's ten layers: the qi thickens a little with each one (0.15 → 0.42).
  // 結丹's four stages: a yin-yang shows at his belly more and more, and joins into a golden pearl at 大圓滿.
  if (realmId === "core" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 0.6 + 0.03 * stageNo };
  }
  // 元嬰's four stages: the nascent soul above his head firms up from half-seen to seated on a cloud.
  if (realmId === "nascentSoul" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 0.7 + 0.02 * stageNo };
  }
  // 半神's four stages: more strikes of lightning beside him, brighter eyes and more arcs on the trident at each.
  if (realmId === "demigod" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 0.88 + 0.02 * stageNo };
  }
  // 天尊's four stages: more heavenly fire spirals up from his fire-cloud seat into his dantian at each.
  if (realmId === "venerable" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 0.96 + 0.02 * stageNo };
  }
  // 太古's four stages: the giant dragon phantom coiling round him grows from half a loop, faint, to nearly a full loop.
  if (realmId === "archaic" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 1.04 + 0.02 * stageNo };
  }
  // 主宰's four stages: one more constellation lights up round him at each (1, 2, 3, 4), then pours into his dantian.
  if (realmId === "sovereign" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 1.12 + 0.02 * stageNo };
  }
  // 天人's four stages: one more silk scarf (披帛) drifts about him at each (1, 2, 3, 4).
  if (realmId === "celestial" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 0.82 + 0.02 * stageNo };
  }
  // 築基's four stages: one more jade talisman at each (1, 2, 3, 4).
  if (realmId === "foundation" && layer !== undefined) {
    const stageNo = Math.min(4, Math.max(1, layer));
    return { ...look, layer: stageNo, intensity: 0.46 + 0.04 * stageNo };
  }
  if (realmId === "qi" && layer !== undefined) {
    const clamped = Math.min(10, Math.max(1, layer));
    return { ...look, layer: clamped, intensity: 0.15 + 0.03 * (clamped - 1) };
  }
  return look;
}

/** The lotus seat he sits on from 天尊, a finer one at each realm; null below. */
const REALM_LOTUS: Partial<Record<RealmId, string>> = {
  venerable: "/assets/realm/lotus-venerable.webp",
  archaic: "/assets/realm/lotus-archaic.webp",
  sovereign: "/assets/realm/mount-sovereign.webp",
  eternal: "/assets/realm/lotus-eternal.webp",
};

export function getRealmLotus(realmId: RealmId): string | null {
  return REALM_LOTUS[realmId] ?? null;
}
