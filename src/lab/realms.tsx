import { createRoot } from "react-dom/client";
import { realmConfigs, type RealmId } from "../features/cultivation";
import { CultivatingCharacter } from "../ui/CultivatingCharacter";
import "../styles.css";

const SIGN: Readonly<Record<RealmId, string>> = {
  qi: "氣絲", foundation: "符文陣", core: "金丹", nascentSoul: "元嬰", celestial: "天降光柱",
  demigod: "紫電・光翼", venerable: "烈焰・火翼・赤蓮", archaic: "八卦・羽翼・玉蓮", sovereign: "星辰・水晶翼・晶蓮", eternal: "彩環劍光・鎏金翼・金蓮",
};

const realms = realmConfigs.reduce<{ realmId: RealmId; name: string; first: string; last: string }[]>((list, stage) => {
  const found = list.find(item => item.realmId === stage.realmId);
  if (found) found.last = stage.displayNameZh;
  else list.push({ realmId: stage.realmId, name: stage.realmNameZh, first: stage.displayNameZh, last: stage.displayNameZh });
  return list;
}, []);

const QI_LAYERS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;
const LAYER_NAMES = ["一", "二", "三", "四", "五", "六", "七", "八", "九", "十"] as const;
const LAYER_NOTES = [
  "靈氣絲 2 條・蒲團枯黃・氣最淡", "靈氣絲 3 條・丹田起微光", "靈氣絲 4 條・蒲團漸綠", "靈氣絲 5 條・長出 2 叢草", "靈氣絲 6 條・草 4 叢",
  "靈氣絲 8 條・草 6 叢", "靈氣絲 9 條・草 8 叢・尾巴長", "靈氣絲 11 條・草邊結花苞", "靈氣絲 12 條・開花・地面光暈", "靈氣絲 14 條・丹田大亮・氣外溢",
] as const;

function RealmGalleryPage(): JSX.Element {
  return (
    <main style={{ height: "100vh", overflowY: "auto", touchAction: "pan-y", userSelect: "text", boxSizing: "border-box", padding: "24px 20px 48px", background: "radial-gradient(circle at 50% 0%, #1c2540, #090c16 70%)", color: "#eef2ff", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ margin: "0 0 4px", fontSize: 22 }}>境界對照頁</h1>
      <p style={{ margin: "0 0 20px", opacity: 0.7 }}>每個大境界打坐時的樣子，用的就是遊戲裡同一套效果。</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(300px, 1fr))", gap: 16 }}>
        {realms.map((realm, index) => (
          <section key={realm.realmId} style={{ position: "relative", padding: "14px 14px 8px", borderRadius: 14, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>{index + 1}. {realm.name}</h2>
            <div style={{ fontSize: 12, opacity: 0.65, margin: "2px 0 10px" }}>{realm.first === realm.last ? realm.first : `${realm.first} → ${realm.last}`}　·　{SIGN[realm.realmId]}</div>
            <div style={{ display: "flex", justifyContent: "center", padding: "36px 0 8px" }}>
              <CultivatingCharacter characterName="白小純" realmId={realm.realmId} />
            </div>
          </section>
        ))}
      </div>
      <h2 style={{ margin: "36px 0 4px", fontSize: 20 }}>凝氣十層</h2>
      <p style={{ margin: "0 0 16px", opacity: 0.7 }}>同一個大境界裡，每一層的變化：頭頂氣球一層一顆、靈氣絲逐層變多、蒲團逐層變大變綠、四層起長草、八層結花苞、九層開花、十層氣息外溢。</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 14 }}>
        {QI_LAYERS.map(layer => (
          <section key={layer} style={{ position: "relative", padding: "12px 12px 6px", borderRadius: 14, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden" }}>
            <h3 style={{ margin: 0, fontSize: 16 }}>凝氣{LAYER_NAMES[layer - 1]}層</h3>
            <div style={{ fontSize: 12, opacity: 0.65, margin: "2px 0 8px" }}>{LAYER_NOTES[layer - 1]}</div>
            <div style={{ display: "flex", justifyContent: "center", padding: "24px 0 6px" }}>
              <CultivatingCharacter characterName="白小純" realmId="qi" stageId={`qi-${layer}`} />
            </div>
          </section>
        ))}
      </div>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<RealmGalleryPage />);
