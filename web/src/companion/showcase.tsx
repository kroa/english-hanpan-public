import { createRoot } from "react-dom/client";
import { Companion } from "./Companion";
import { CompanionItem } from "./CompanionItems";
import { COMPANION_ITEMS } from "./companionItemData";
import { CompanionBed } from "./CompanionBed";
import { CompanionGift } from "./CompanionGifts";
import { COMPANION_GIFTS, COMPANION_GIFT_LABELS } from "./companionGiftData";
import { COMPANION_EXPRESSIONS } from "./companionExpressions";

const LABEL = {
  default: "기본",
  happy: "기쁨",
  cheer: "응원",
  sleepy: "졸림",
  curious: "궁금함",
} as const;

createRoot(document.getElementById("root") as HTMLElement).render(
  <main
    style={{ padding: 24, display: "grid", gap: 16, justifyContent: "center" }}
  >
    <h1 style={{ margin: 0, fontSize: 22 }}>단짝 강아지</h1>
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 16,
        justifyContent: "center",
      }}
    >
      {COMPANION_EXPRESSIONS.map((e) => (
        <figure
          key={e}
          style={{
            margin: 0,
            background: "#fff",
            borderRadius: 24,
            padding: 16,
            textAlign: "center",
            width: 140,
          }}
        >
          <Companion expression={e} size={120} />
          <figcaption style={{ fontSize: 15 }}>{LABEL[e]}</figcaption>
        </figure>
      ))}
    </div>
    <h2 style={{ margin: 0, fontSize: 18 }}>꾸미기 아이템</h2>
    <div
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 16,
        justifyContent: "center",
      }}
    >
      {COMPANION_ITEMS.map((k) => (
        <figure
          key={k}
          style={{
            margin: 0,
            background: "#fff",
            borderRadius: 24,
            padding: 16,
            textAlign: "center",
            width: 140,
          }}
        >
          <CompanionItem kind={k} size={120} />
          <figcaption style={{ fontSize: 15 }}>
            {{ hat: "모자", scarf: "목도리", cushion: "방석" }[k]}
          </figcaption>
        </figure>
      ))}
    </div>
    <h2 style={{ margin: 0, fontSize: 18 }}>선물과 침대</h2>
    <div style={{ display: "flex", flexWrap: "wrap", gap: 16, justifyContent: "center" }}>
      {COMPANION_GIFTS.map((g) => (
        <figure key={g.kind} style={{ margin: 0, background: "#fff", borderRadius: 24, padding: 16, textAlign: "center", width: 140 }}>
          <CompanionGift kind={g.kind} size={120} />
          <figcaption style={{ fontSize: 15 }}>레벨 {g.level} {COMPANION_GIFT_LABELS[g.kind]}</figcaption>
        </figure>
      ))}
      <figure style={{ margin: 0, background: "#fff", borderRadius: 24, padding: 16, textAlign: "center", width: 200 }}>
        <CompanionBed />
        <figcaption style={{ fontSize: 15 }}>침대</figcaption>
      </figure>
    </div>
  </main>,
);
