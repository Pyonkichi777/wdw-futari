import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { TRIP } from "../data/trip";
import type { ConsensusItem } from "../types";
import { dayTimes } from "./bookTimes";
import { buildPlan, moveItem, parsePlan, setDayMultiPass, type DayPlan } from "./plan";
import { optimizePlan } from "./route";
import { standbyFactor } from "./timing";

const consensus: ConsensusItem[] = [
  { rideId: "tower-of-terror", rank: "S" },
  { rideId: "slinky-dog", rank: "A" },
  { rideId: "runaway-railway", rank: "A" },
  { rideId: "rock-n-roller", rank: "B" },
  { rideId: "fantasmic", rank: "A" },
];
const plan = optimizePlan(buildPlan(consensus, rideById, TRIP.parkDays, { fixedParks: { [TRIP.parkDays[2]!]: "HS" } }));
const hs = plan.days.find((d) => d.morningPark === "HS")!;

describe("Multi Pass を使わない日は、人気の乗り物を待ちの短い時間帯に並ぶ", () => {
  it("朝イチの次に人気のもの（★を先に）を開園直後、もう1本を夜（夜のショーの前）に", () => {
    expect(hs.items[0]).toMatchObject({ rideId: "tower-of-terror", slot: "early" });
    const open = hs.items.find((i) => i.when === "open")!;
    expect(open.slot).toBe("am");
    expect(hs.items[1]).toBe(open);
    expect(["slinky-dog", "runaway-railway"]).toContain(open.rideId);
    const night = hs.items.find((i) => i.when === "night")!;
    expect(night.slot).toBe("night");
    const nightItems = hs.items.filter((i) => i.slot === "night").map((i) => i.rideId);
    expect(nightItems.indexOf(night.rideId)).toBeLessThan(nightItems.indexOf("fantasmic"));
    expect(parsePlan(JSON.parse(JSON.stringify(plan))).days.find((d) => d.date === hs.date)!.items.find((i) => i.when === "open")?.rideId).toBe(open.rideId);
  });

  it("待ち時間は時間帯で変わる（開園直後 ×0.5・昼 ×1.2・夜 ×0.7）", () => {
    expect(standbyFactor(9 * 60 + 10, 9 * 60)).toBe(0.5);
    expect(standbyFactor(13 * 60, 9 * 60)).toBe(1.2);
    expect(standbyFactor(19 * 60 + 30, 9 * 60)).toBe(0.7);
    const day: DayPlan = { date: hs.date, morningPark: "HS", eveningPark: "HS", rest: { mode: "none" }, items: [{ rideId: "slinky-dog", slot: "am", method: "standby" }] };
    const h = dayTimes(day, rideById).hints.get("slinky-dog")!;
    expect(h.end - h.at).toBe(40); // ★の60分待ち × 0.5 ＋ 乗る10分
    // 夜に並ぶものは 19:00 から（×0.7）
    const night = dayTimes({ ...day, items: [{ rideId: "slinky-dog", slot: "night", method: "standby", when: "night" }] }, rideById).hints.get("slinky-dog")!;
    expect(night.at).toBe(19 * 60);
    expect(night.end - night.at).toBe(50);
  });

  it("手で時間の枠を変えたら「並ぶ時間帯」は外す。Multi Pass を使う日にすると外れる", () => {
    const open = hs.items.find((i) => i.when === "open")!;
    const moved = moveItem(plan, open.rideId, { date: hs.date, slot: "pm", method: "standby" });
    expect(moved.days.find((d) => d.date === hs.date)!.items.find((i) => i.rideId === open.rideId)!.when).toBeUndefined();
    const mp = setDayMultiPass(plan, hs.date, true, rideById).days.find((d) => d.date === hs.date)!;
    expect(mp.items.find((i) => i.rideId === open.rideId)!.when).toBeUndefined();
  });
});
