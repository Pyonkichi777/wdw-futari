import { describe, expect, it } from "vitest";
import { RIDES, rideById } from "../data/rides";
import { buildCandidates, type AllVotes } from "./consensus";
import { consensusToText } from "./consensusText";
import type { Consensus } from "../types";

describe("合意リストを文字で書き出す", () => {
  const votes: AllVotes = {
    toshi: { "flight-of-passage": "must", "dine-tusker-house": "want", soarin: "either", "test-track": "skip" },
    tsuma: { "flight-of-passage": "must", "dine-tusker-house": "must", soarin: "want", "test-track": "skip" },
  };
  const candidates = buildCandidates(RIDES, votes);
  const consensus: Consensus = {
    items: [
      { rideId: "flight-of-passage", rank: "S" },
      { rideId: "dine-tusker-house", rank: "A", meal: "lunch" },
    ],
    confirmed: true,
    updatedBy: "toshi",
    updatedAt: 1,
  };
  const t = consensusToText(consensus, candidates, { toshi: {}, tsuma: {} }, rideById, new Date("2026-12-27T03:00:00Z"));

  it("ランクごとに順番・パーク・2人の投票が入る", () => {
    expect(t).toContain("状態: 2人で確定済み");
    expect(t).toContain("■ S 何があっても乗る・行く（1件）");
    expect(t).toMatch(/1\. アバター.*［アニマルキングダム］　Toshi: .+ ／ 妻: .+/);
    expect(t).toContain("■ B 乗れたら乗る（0件）");
  });

  it("レストランは決めた時間帯が入る", () => {
    expect(t).toMatch(/タスカー・ハウス.*🍽 昼食$/m);
  });

  it("リストに入っていない候補も書き、2人とも「乗らない」は含めない", () => {
    expect(t).toContain("■ リストに入っていない候補（1件");
    expect(t).toMatch(/・ソアリン.*［エプコット］/);
    expect(t).not.toContain("テスト・トラック");
  });
});
