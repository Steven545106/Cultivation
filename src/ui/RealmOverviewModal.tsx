import { useEffect, useMemo } from "react";
import { realmConfigs, type RealmId } from "../features/cultivation";
import { CultivatingCharacter } from "./CultivatingCharacter";
import { StarSeaBackdrop } from "./StarSeaBackdrop";

interface RealmEntry { readonly realmId: RealmId; readonly name: string; readonly first: string; readonly last: string }

/** The ten great realms in order, each with its first and last stage names. */
function listRealms(): readonly RealmEntry[] {
  return realmConfigs.reduce<RealmEntry[]>((list, stage) => {
    const found = list.find(item => item.realmId === stage.realmId);
    if (found) return list.map(item => (item === found ? { ...item, last: stage.displayNameZh } : item));
    return [...list, { realmId: stage.realmId, name: stage.realmNameZh, first: stage.displayNameZh, last: stage.displayNameZh }];
  }, []);
}

/** A look at every realm's meditation scene, with the player's own realm marked. */
export function RealmOverviewModal({ currentRealmId, onClose }: { readonly currentRealmId: RealmId; readonly onClose: () => void }): JSX.Element {
  const realms = useMemo(listRealms, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div className="rules-modal" role="dialog" aria-modal="true" aria-labelledby="realm-overview-title" onClick={onClose}>
      <section className="rules-modal__sheet realm-overview" onClick={event => event.stopPropagation()}>
        <header className="rules-modal__header">
          <h2 id="realm-overview-title">境界總覽</h2>
          <button type="button" className="rules-modal__close" aria-label="關閉" onClick={onClose}>✕</button>
        </header>
        <div className="rules-modal__body realm-overview__grid">
          {realms.map((realm, index) => (
            <article key={realm.realmId} className={realm.realmId === currentRealmId ? "realm-overview__card is-current" : "realm-overview__card"}>
              {realm.realmId === "sovereign" && <StarSeaBackdrop stage={4} />}
              <h3>{index + 1}. {realm.name}{realm.realmId === currentRealmId && <span className="realm-overview__badge">目前</span>}</h3>
              <p>{realm.first === realm.last ? realm.first : `${realm.first} → ${realm.last}`}</p>
              <div className="realm-overview__figure">
                <CultivatingCharacter characterName="" realmId={realm.realmId} />
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
