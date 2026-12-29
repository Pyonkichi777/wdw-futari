import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { TRIP } from "../data/trip";
import type { ConsensusItem } from "../types";
import { buildPlan, parsePlan } from "./plan";
import { applyPassAdvice, multiValue, passTotals, setPassPrice, singleKey, singleValues } from "./passValue";

const consensus: ConsensusItem[] = [
  { rideId: "seven-dwarfs", rank: "S" },
  { rideId: "tron", rank: "A" },
  { rideId: "space-mountain", rank: "A" },
  { rideId: "big-thunder", rank: "A" },
  { rideId: "peter-pan", rank: "A" },
  { rideId: "haunted-mansion", rank: "A" },
];
const date = TRIP.parkDays[1]!;
const plan = buildPlan(consensus, rideById, TRIP.parkDays, { fixedParks: { [date]: "MK" } });

describe("時短パスの損得", () => {
  it("Multi Pass: 2人分の値段（例）・減る時間・1時間あたり・判定", () => {
    const v = multiValue(plan, date, rideById)!;
    expect(v.entered).toBe(false);
    expect(v.price).toBe(78);
    expect(v.minutes).toBeGreaterThan(0);
    expect(v.perHour).toBeCloseTo(78 / (v.minutes / 60), 0);
    expect(v.verdict).toBe(v.perHour! <= 40 ? "buy" : "skip");
    // 値段を入れると、その値段で。基準を上げると買い得に
    const cheap = setPassPrice({ ...plan, valuePerHour: 1000 }, "multi", date, 10);
    expect(multiValue(cheap, date, rideById)).toMatchObject({ price: 20, entered: true, verdict: "buy" });
    expect(parsePlan(JSON.parse(JSON.stringify(cheap))).prices?.multi?.[date]).toBe(10);
    expect(parsePlan(JSON.parse(JSON.stringify(cheap))).valuePerHour).toBe(1000);
  });

  it("Single Pass: 朝イチで乗るものは不要、それ以外は並ぶ場合との差で判定", () => {
    const list = singleValues(plan, rideById);
    expect(list.find((x) => x.ride.id === "seven-dwarfs")?.value.verdict).toBe("early");
    const tron = list.find((x) => x.ride.id === "tron")!;
    expect(tron.value.price).toBe(50);
    expect(tron.value.minutes).toBeGreaterThan(0);
    const priced = setPassPrice(plan, "single", singleKey(date, "tron"), 12);
    expect(singleValues(priced, rideById).find((x) => x.ride.id === "tron")!.value).toMatchObject({ price: 24, entered: true });
    expect(setPassPrice(priced, "single", singleKey(date, "tron"), null).prices).toBeUndefined();
  });

  it("おすすめどおりにする: 買い得でない Single Pass は買わずに並ぶ、買い得の日は Multi Pass。組み直しても予定は減らない", () => {
    const strict = applyPassAdvice({ ...plan, valuePerHour: 1 }, consensus, rideById);
    const day = strict.days.find((d) => d.date === date)!;
    expect(strict.skipSingle).toContain("tron");
    expect(day.items.find((i) => i.rideId === "tron")?.method).not.toBe("single");
    expect(day.multiPass).toBeUndefined();
    expect(day.items.map((i) => i.rideId).sort()).toEqual(plan.days.find((d) => d.date === date)!.items.map((i) => i.rideId).sort());
    const loose = applyPassAdvice({ ...strict, valuePerHour: 100000 }, consensus, rideById);
    const ld = loose.days.find((d) => d.date === date)!;
    expect(ld.multiPass).toBe(true);
    expect(loose.skipSingle).toBeUndefined();
    expect(ld.items.find((i) => i.rideId === "tron")?.method).toBe("single");
    expect(passTotals(loose, rideById).multiDays).toBeGreaterThan(0);
  });
});
