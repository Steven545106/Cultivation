import { createRoot } from "react-dom/client";
import { realmConfigs, type RealmId } from "../features/cultivation";
import { CultivatingCharacter } from "../ui/CultivatingCharacter";
import { StarSeaBackdrop } from "../ui/StarSeaBackdrop";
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

const QI_NAMES = ["一層", "二層", "三層", "四層", "五層", "六層", "七層", "八層", "九層", "十層"] as const;
const QI_NOTES = [
  "靈氣絲 2 條・蒲團枯黃・氣最淡", "靈氣絲 3 條・丹田起微光", "靈氣絲 4 條・蒲團漸綠", "靈氣絲 5 條・長出 2 叢草", "靈氣絲 6 條・草 4 叢",
  "靈氣絲 8 條・草 6 叢", "靈氣絲 9 條・草 8 叢・尾巴長", "靈氣絲 11 條・草邊結花苞", "靈氣絲 12 條・開花・地面光暈", "靈氣絲 14 條・丹田大亮・氣外溢",
] as const;
const FOUNDATION_NAMES = ["初期", "中期", "後期", "大圓滿"] as const;
const FOUNDATION_NOTES = ["玉符 1 塊", "玉符 2 塊", "玉符 3 塊・內圈符文", "玉符 4 塊・光弧相連"] as const;

const SOUL_NOTES = ["半透明・閉眼", "實體・睜眼・臉頰泛紅", "頭後光環・靈線連回頭頂", "坐祥雲・雙層光環・魂火 4 點"] as const;
const CELESTIAL_NOTES = ["披帛 1 條", "披帛 2 條", "披帛 3 條", "披帛 4 條"] as const;
const DEMIGOD_NOTES = ["落雷 1 道・眼微光", "落雷 2 道", "落雷 3 道", "落雷 4 道・眼光最盛"] as const;
const ARCHAIC_NOTES = ["神光 4 道・八卦 2 個・龍吼 1 波", "神光 8 道・八卦 4 個・龍吼 2 波", "神光 12 道・八卦 6 個・龍吼 3 波", "神光 16 道・八卦 8 個・龍吼 4 波"] as const;
const VENERABLE_NOTES = ["神弓・火箭 1 支", "火箭 2 支", "火箭 3 支", "火箭 4 支"] as const;
const CORE_NOTES = ["陰陽魚半透明・氣流 5 點", "陰陽魚清楚・多出魚眼", "外圈八道符紋・氣流更密", "陰陽相合成金珠・光芒四射"] as const;

function StageSection({ title, intro, realmId, names, notes }: { title: string; intro: string; realmId: RealmId; names: readonly string[]; notes: readonly string[] }): JSX.Element {
  const realmName = realms.find(item => item.realmId === realmId)?.name ?? "";
  return (
    <>
      <h2 style={{ margin: "36px 0 4px", fontSize: 20 }}>{title}</h2>
      <p style={{ margin: "0 0 16px", opacity: 0.7 }}>{intro}</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(400px, 1fr))", gap: 14 }}>
        {names.map((name, index) => (
          <section key={name} style={{ position: "relative", padding: "12px 12px 6px", borderRadius: 14, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden", isolation: "isolate" }}>
            {realmId === "sovereign" && <StarSeaBackdrop stage={index + 1} />}
            <h3 style={{ margin: 0, fontSize: 16 }}>{realmName}{name}</h3>
            <div style={{ fontSize: 12, opacity: 0.65, margin: "2px 0 8px" }}>{notes[index]}</div>
            <div style={{ display: "flex", justifyContent: "center", padding: "40px 20% 24px" }}>
              <CultivatingCharacter characterName="白小純" realmId={realmId} stageId={`${realmId}-${index + 1}`} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}

function RealmGalleryPage(): JSX.Element {
  return (
    <main style={{ height: "100vh", overflowY: "auto", touchAction: "pan-y", userSelect: "text", boxSizing: "border-box", padding: "24px 20px 48px", background: "radial-gradient(circle at 50% 0%, #1c2540, #090c16 70%)", color: "#eef2ff", fontFamily: "system-ui, sans-serif" }}>
      <h1 style={{ margin: "0 0 4px", fontSize: 22 }}>境界對照頁</h1>
      <p style={{ margin: "0 0 20px", opacity: 0.7 }}>每個大境界打坐時的樣子，用的就是遊戲裡同一套效果。</p>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(420px, 1fr))", gap: 16 }}>
        {realms.map((realm, index) => (
          <section key={realm.realmId} style={{ position: "relative", padding: "14px 14px 8px", borderRadius: 14, background: "rgba(255,255,255,0.05)", border: "1px solid rgba(255,255,255,0.12)", overflow: "hidden", isolation: "isolate" }}>
            {realm.realmId === "sovereign" && <StarSeaBackdrop stage={4} />}
            <h2 style={{ margin: "0 0 10px", fontSize: 18 }}>{index + 1}. {realm.name}</h2>
            <div style={{ display: "flex", justifyContent: "center", padding: "44px 20% 24px" }}>
              <CultivatingCharacter characterName="白小純" realmId={realm.realmId} />
            </div>
          </section>
        ))}
      </div>
      <StageSection title="凝氣十層" intro="同一個大境界裡，每一層的變化：頭頂氣球一層一顆、靈氣絲逐層變多、蒲團逐層變大變綠、四層起長草、八層結花苞、九層開花、十層氣息外溢。" realmId="qi" names={QI_NAMES} notes={QI_NOTES} />
      <StageSection title="天尊四階段" intro="吸氣時，天火從火雲座捲起，沿著身體螺旋而上，鑽進丹田；每個階段多 3 縷（7、10、13、16）。腳下是火麒麟坐騎；身側懸一把射日神弓，每個階段多一支火焰箭（1、2、3、4）。" realmId="venerable" names={FOUNDATION_NAMES} notes={VENERABLE_NOTES} />
      <StageSection title="太古四階段" intro="腳下是神龍座騎，飄浮在雲海上。每個階段：神光多 4 道（4、8、12、16）、環繞的八卦多 2 個（2、4、6、8）、吸氣時龍息氣流變多、龍吼的聲浪多 1 波（1～4）、雲海與龍身的光越來越盛。" realmId="archaic" names={FOUNDATION_NAMES} notes={ARCHAIC_NOTES} />
      <StageSection title="半神四階段" intro="瞳孔泛紫電光，身旁懸一把紫電三叉戟；每個階段多一道落雷（1、2、3、4 道），眼光與三叉戟的電弧也越來越盛。" realmId="demigod" names={FOUNDATION_NAMES} notes={DEMIGOD_NOTES} />
      <StageSection title="天人四階段" intro="披帛飄帶繞著主角隨呼吸飄動：初期 1 條、中期 2 條、後期 3 條、大圓滿 4 條，角度、長度、顏色（原色／粉／淺藍／淺金）各不同，一半在身後、一半在身前。" realmId="celestial" names={FOUNDATION_NAMES} notes={CELESTIAL_NOTES} />
      <StageSection title="元嬰四階段" intro="頭頂浮出小元嬰：初期半透明閉眼、中期實體睜眼、後期頭後光環並有靈線連回頭頂、大圓滿坐上祥雲、雙層光環、四點魂火繞行。主角身邊一把本命靈劍繞轉（繞到背後在身後、繞到前面在身前）。" realmId="nascentSoul" names={FOUNDATION_NAMES} notes={SOUL_NOTES} />
      <StageSection title="結丹四階段" intro="腹部一個緩慢轉動的陰陽魚：初期半透明、中期清楚、後期外圈八道符紋、大圓滿陰陽相合成一顆金珠。金、紫兩色的氣流螺旋捲進腹部。" realmId="core" names={FOUNDATION_NAMES} notes={CORE_NOTES} />
      <StageSection title="築基四階段" intro="符文陣上方懸浮玉符：初期 1 塊、中期 2 塊、後期 3 塊（另加內圈符文）、大圓滿 4 塊（玉符之間連起光弧）。" realmId="foundation" names={FOUNDATION_NAMES} notes={FOUNDATION_NOTES} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<RealmGalleryPage />);
