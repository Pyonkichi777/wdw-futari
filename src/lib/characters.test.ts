import { describe, expect, it } from "vitest";
import { RIDES, rideById } from "../data/rides";
import { accessLines, charactersOf } from "./access";

describe("会えるキャラクター（図鑑のカードの帯）", () => {
  it("キャラクターダイニングは、会えるキャラクターと食事の時間帯を出す", () => {
    const c = charactersOf(rideById("dine-tusker-house")!);
    expect(c?.names).toContain("ドナルド");
    expect(c?.when).toMatch(/朝食.*テーブルに来てくれる/);
  });

  it("キャラクターの出る店とグリーティングは全件出し、ふつうのレストランと乗り物は出さない", () => {
    for (const r of RIDES) {
      const c = charactersOf(r);
      if (r.greet || r.dining?.characters) expect(c?.names).toBeTruthy();
      else expect(c).toBeNull();
    }
  });

  it("帯と同じことを説明欄に重ねて書かない（ふつうのレストランは「出ない」と書く）", () => {
    expect(accessLines(rideById("dine-tusker-house")!).some((l) => l.label === "会えるキャラクター")).toBe(false);
    expect(accessLines(rideById("park-be-our-guest")!).find((l) => l.label === "キャラクター")?.value).toContain("出ない");
  });
});
