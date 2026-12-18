import { useMemo } from "react";
import { getDualCultivationSprite, heroArchaicCultivationSprite, heroCultivationSprite, heroDemigodCultivationSprite, heroNascentCultivationSprite, heroSovereignCultivationSprite, heroVenerableCultivationSprite, spriteLoopMs } from "../features/companion/domain/companionSprites";
import type { RealmId } from "../features/cultivation";
import { QI_BLEED, QiBreathEffect, SOLO_QI } from "./QiBreathEffect";
import { getRealmLotus, getRealmQiLook, stageLayer } from "./realmQi";
import { SpriteAnimation } from "./SpriteAnimation";

/** From 元嬰 on, his robe is the warm gold one. */
const GOLD_ROBE_REALMS: ReadonlySet<RealmId> = new Set<RealmId>(["nascentSoul", "celestial", "demigod", "archaic", "sovereign", "eternal"]);

/** One breath of the solo meditation: two passes of the 32-frame loop, slow enough to read. */
const SOLO_BREATH_MS = spriteLoopMs(heroCultivationSprite) * 2;

/**
 * The hero's cross-legged meditation. With a dao companion who has a shared
 * scene drawn, it is the same picture and the same qi, with her beside him:
 * each of the two gets the solo picture's breathing qi.
 */
export function CultivatingCharacter({ characterName, companionId, companionName, realmId = "qi", stageId }: { readonly characterName: string; readonly companionId?: string | null; readonly companionName?: string; readonly realmId?: RealmId; readonly stageId?: string }): JSX.Element {
  const dual = getDualCultivationSprite(companionId);
  // His qi shows his realm; a companion beside him keeps the plain look.
  const layer = stageLayer(stageId);
  const heroLook = useMemo(() => getRealmQiLook(realmId, SOLO_QI, layer), [realmId, layer]);
  const lotus = getRealmLotus(realmId);
  // 半神 sits in the air in his own thunder-god robe: a still that bobs, with a small shadow under it.
  const hover = realmId === "demigod";
  // 天尊 wears his own crimson flame robe and sits on the fire cloud: a still that breathes.
  const breathe = realmId === "venerable";
  // The canvas may reach further above his head (元嬰's nascent soul floats there).
  const boxInset = `${-(heroLook.topBleed ?? QI_BLEED) * 100}% ${-QI_BLEED * 100}% ${-QI_BLEED * 100}%`;
  return (
    <div className={dual ? "cultivating-stage cultivating-stage--dual" : lotus ? "cultivating-stage cultivating-stage--lotus" + (realmId === "archaic" || realmId === "sovereign" ? " cultivating-stage--coil" : "") : "cultivating-stage"}>
      {dual
        ? (dual.peopleX ?? [27, 73]).map((x, index) => (
          <div key={x} className="qi-breath-box qi-breath-box--person" style={{ left: `${x}%` }}>
            <QiBreathEffect look={index === 0 ? heroLook : SOLO_QI} periodMs={SOLO_BREATH_MS} />
          </div>
        ))
        : (
          <div className="qi-breath-box" style={{ inset: boxInset }}>
            <QiBreathEffect look={heroLook} periodMs={SOLO_BREATH_MS} />
          </div>
        )}
      {dual
        ? <SpriteAnimation sprite={dual} className="cultivating-character cultivating-character--dual" label={`${characterName}與${companionName ?? "道侶"}雙修，一同吐納靈氣`} />
        : (
          <>
            {/* He sits on the lotus: its back half behind him, its front petals over his legs. */}
            {lotus && <img className={breathe || realmId === "archaic" || realmId === "sovereign" ? "realm-lotus realm-lotus--mount" + (realmId === "archaic" || realmId === "sovereign" ? " realm-lotus--coil" : "") : realmId === "eternal" ? "realm-lotus realm-lotus--eternal" : "realm-lotus"} src={lotus} alt="" aria-hidden="true" draggable={false} />}
            {hover && <span className="hover-shadow" aria-hidden="true" />}
            {/* 永恆 steps out of time: white-gold afterimages of him leave his body and fade, one layer after another. */}
            {realmId === "eternal" && [0, 1, 2, 3, 4, 5].map(index => (
              <img key={index} className="time-ghost" style={{ ["--ghost" as string]: index }} src={heroNascentCultivationSprite.poster} alt="" aria-hidden="true" draggable={false} />
            ))}
            <SpriteAnimation sprite={realmId === "sovereign" ? heroSovereignCultivationSprite : realmId === "archaic" ? heroArchaicCultivationSprite : hover ? heroDemigodCultivationSprite : breathe ? heroVenerableCultivationSprite : GOLD_ROBE_REALMS.has(realmId) ? heroNascentCultivationSprite : heroCultivationSprite} className={hover ? "cultivating-character cultivating-character--hover" : breathe || realmId === "sovereign" ? "cultivating-character cultivating-character--breathe" : "cultivating-character"} label={`${characterName}盤坐修練`} />
            {lotus && realmId !== "venerable" && <img className={realmId === "archaic" || realmId === "sovereign" ? "realm-lotus realm-lotus--mount realm-lotus--coil realm-lotus--front" : (realmId === "eternal" ? "realm-lotus realm-lotus--eternal realm-lotus--front" : "realm-lotus realm-lotus--front")} src={lotus} alt="" aria-hidden="true" draggable={false} />}
            {/* 結丹's core shows through his robe and 築基's near talismans hang in front of him, so their light is drawn over him. */}
            {(heroLook.signature === "core" || heroLook.signature === "runes" || heroLook.signature === "infant" || heroLook.signature === "pillar" || heroLook.signature === "lightning" || heroLook.signature === "bagua" || heroLook.signature === "flame" || heroLook.signature === "stars" || heroLook.signature === "eternal" || heroLook.soul !== undefined) && (
              <div className={hover ? "qi-breath-box qi-breath-box--hover" : "qi-breath-box"} style={{ inset: boxInset, zIndex: 2 }}>
                <QiBreathEffect look={heroLook} periodMs={SOLO_BREATH_MS} front />
              </div>
            )}
          </>
        )}
    </div>
  );
}
