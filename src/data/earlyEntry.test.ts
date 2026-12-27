import { describe, expect, it } from "vitest";
import { RIDES, rideById } from "./rides";

describe("開園前入園（直営ホテル宿泊者の特典）の対象", () => {
  it("2026-12-27 の公式ページの一覧と同じ件数（MK 15・EP 8・HS 9・AK 4）", () => {
    const count = (park: string): number => RIDES.filter((r) => r.park === park && r.earlyEntry).length;
    expect({ MK: count("MK"), EP: count("EP"), HS: count("HS"), AK: count("AK") }).toEqual({ MK: 15, EP: 8, HS: 9, AK: 4 });
  });

  it("訂正した2件: カルーセル・オブ・プログレスは対象、ジャーニー・オブ・ウォーターは対象外", () => {
    expect(rideById("carousel-of-progress")?.earlyEntry).toBe(true);
    expect(rideById("journey-of-water")?.earlyEntry).toBe(false);
  });

  it("TOP10 の朝イチの候補（アバター・ライズ・ガーディアンズ・七人のこびと）は対象、トロンは対象外", () => {
    for (const id of ["flight-of-passage", "rise-of-the-resistance", "guardians", "seven-dwarfs"]) expect(rideById(id)?.earlyEntry, id).toBe(true);
    expect(rideById("tron")?.earlyEntry).toBe(false);
  });
});
