// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { Companion } from "./Companion";
import { COMPANION_EXPRESSIONS } from "./companionExpressions";
import tsx from "./Companion.tsx?raw";
import items from "./CompanionItems.tsx?raw";
import { CompanionItem } from "./CompanionItems";
import { COMPANION_ITEMS } from "./companionItemData";

afterEach(cleanup);

describe("Companion (단짝 강아지)", () => {
  it("has five expressions, each an accessible SVG with its own label", () => {
    const labels = new Set<string | null>();
    for (const expression of COMPANION_EXPRESSIONS) {
      const { container, unmount } = render(
        <Companion expression={expression} />,
      );
      const svg = container.querySelector("svg");
      expect(svg?.getAttribute("role")).toBe("img");
      expect(container.firstElementChild?.getAttribute("data-expression")).toBe(
        expression,
      );
      labels.add(svg?.getAttribute("aria-label") ?? null);
      unmount();
    }
    expect(labels.size).toBe(5);
  });

  it("only the cheer face holds a star", () => {
    for (const expression of COMPANION_EXPRESSIONS) {
      const { container, unmount } = render(
        <Companion expression={expression} />,
      );
      expect(container.querySelector(".companion-star") !== null).toBe(
        expression === "cheer",
      );
      unmount();
    }
  });

  it("idle toggles the animation class and the size applies", () => {
    const { container, rerender } = render(<Companion size={80} />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.classList.contains("companion--idle")).toBe(true);
    expect(el.style.width).toBe("80px");
    rerender(<Companion size={80} idle={false} />);
    expect(el.classList.contains("companion--idle")).toBe(false);
  });

  it("has sleepy and curious faces with the expected labels", () => {
    const { container } = render(<Companion expression="sleepy" />);
    expect(container.querySelector("svg")?.getAttribute("aria-label")).toBe(
      "졸린 단짝 강아지",
    );
    cleanup();
    const c2 = render(<Companion expression="curious" />);
    expect(c2.container.querySelector("svg")?.getAttribute("aria-label")).toBe(
      "궁금해하는 단짝 강아지",
    );
  });

  it("has three decoration items, each labelled", () => {
    const labels = new Set<string | null>();
    for (const kind of COMPANION_ITEMS) {
      const { container, unmount } = render(<CompanionItem kind={kind} />);
      labels.add(
        container.querySelector("svg")?.getAttribute("aria-label") ?? null,
      );
      unmount();
    }
    expect(COMPANION_ITEMS).toHaveLength(3);
    expect(labels.size).toBe(3);
  });

  const css = readFileSync(join(import.meta.dirname, "Companion.css"), "utf8");

  it("uses no green and no romance cues; css stops animation for reduced motion", () => {
    for (const hex of (tsx + items).match(/#[0-9a-fA-F]{6}/g) ?? []) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      expect(g > r + 12 && g > b + 12, `${hex} looks green`).toBe(false);
    }
    expect(tsx + items).not.toMatch(/♥|❤|heart|하트/i);
    expect(css).toMatch(/prefers-reduced-motion: reduce[\s\S]*animation: none/);
  });
});

describe("단짝 선물·침대·방 표정 (T175 아트)", () => {
  it("renders both gifts with distinct labels and the bed as decorative svg", async () => {
    const { CompanionGift } = await import("./CompanionGifts");
    const { CompanionBed } = await import("./CompanionBed");
    const { COMPANION_GIFTS } = await import("./companionGiftData");
    expect(COMPANION_GIFTS.map((g) => g.level)).toEqual([8, 20]);
    const labels = COMPANION_GIFTS.map((g) => {
      const { container, unmount } = render(<CompanionGift kind={g.kind} />);
      const l = container.querySelector("svg")?.getAttribute("aria-label");
      unmount();
      return l;
    });
    expect(new Set(labels).size).toBe(2);
    const { container } = render(<CompanionBed />);
    expect(container.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
  });

  it("new art files use no green hues and no romance cues", () => {
    const files = ["CompanionBed.tsx", "CompanionGifts.tsx"].map((f) =>
      readFileSync(join(import.meta.dirname, f), "utf8"),
    );
    const src = files.join("\n").replace(/\/\*\*[^*]*\*\//g, "");
    for (const hex of src.match(/#[0-9a-fA-F]{6}/g) ?? []) {
      const r = parseInt(hex.slice(1, 3), 16);
      const g = parseInt(hex.slice(3, 5), 16);
      const b = parseInt(hex.slice(5, 7), 16);
      expect(g > r + 12 && g > b + 12, `${hex} looks green`).toBe(false);
    }
    expect(src).not.toMatch(/♥|❤|heart|하트|love/i);
  });

  it("pickRoomExpression priority", async () => {
    const { pickRoomExpression: p } = await import("./companionRoomExpression");
    expect(p({ spot: "bed", happy: true })).toBe("happy");
    expect(p({ spot: "bed" })).toBe("sleepy");
    expect(p({ spot: "beside", exploring: true })).toBe("curious");
    expect(p({ spot: "beside" })).toBe("default");
    expect(p({ spot: "none" })).toBe("default");
  });
});
