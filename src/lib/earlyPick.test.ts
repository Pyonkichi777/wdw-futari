import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { TRIP } from "../data/trip";
import type { ConsensusItem } from "../types";
import { buildPlan, parsePlan, setEarlyPick, type Plan } from "./plan";
import { checkPlan } from "./planChecks";
import { applyFix } from "./planFixes";
import { optimizePlan, rebuildDay } from "./route";

const consensus: ConsensusItem[] = [
  { rideId: "tower-of-terror", rank: "S" },
  { rideId: "slinky-dog", rank: "A" },
  { rideId: "runaway-railway", rank: "A" },
  { rideId: "rock-n-roller", rank: "B" },
];
const date = TRIP.parkDays[2]!;
const plan = optimizePlan(buildPlan(consensus, rideById, TRIP.parkDays, { fixedParks: { [date]: "HS" } }));
const dayOf = (p: Plan) => p.days.find((d) => d.date === date)!;
const earlies = (p: Plan) => dayOf(p).items.filter((i) => i.method === "early").map((i) => i.rideId);

describe("朝イチに乗るものを決める", () => {
  it("自動ではSのタワー・オブ・テラーが朝イチ", () => {
    expect(earlies(plan)).toEqual(["tower-of-terror"]);
  });

  it("別のものを朝イチにすると2本になり、🔴でどちらにするか選べる。選ぶと組み直す", () => {
    const two = setEarlyPick(plan, date, "slinky-dog", "HS");
    expect(earlies(two).sort()).toEqual(["slinky-dog", "tower-of-terror"]);
    expect(two.earlyPick).toEqual({ HS: "slinky-dog" });
    const w = checkPlan(two, consensus, rideById).find((x) => x.choices && x.date === date)!;
    expect(w.level).toBe("red");
    expect(w.choices!.map((c) => c.text)).toHaveLength(2);
    // タワー・オブ・テラーを選ぶ → スリンキーは午前へ。その日を組み直す
    const pick = w.choices!.find((c) => c.kind === "earlyPick" && c.rideId === "tower-of-terror")!;
    const done = rebuildDay(applyFix(two, pick), date, consensus, rideById);
    expect(earlies(done)).toEqual(["tower-of-terror"]);
    expect(done.earlyPick).toEqual({ HS: "tower-of-terror" });
    expect(dayOf(done).items.map((i) => i.rideId).sort()).toEqual(dayOf(plan).items.map((i) => i.rideId).sort());
    expect(checkPlan(done, consensus, rideById).some((x) => x.choices)).toBe(false);
  });

  it("決めた朝イチは保存し直しても、作戦を組み直しても使う", () => {
    const two = setEarlyPick(plan, date, "slinky-dog", "HS");
    expect(parsePlan(JSON.parse(JSON.stringify(two))).earlyPick).toEqual({ HS: "slinky-dog" });
    const rebuilt = buildPlan(consensus, rideById, TRIP.parkDays, { fixedParks: { [date]: "HS" }, earlyPick: two.earlyPick! });
    expect(earlies(rebuilt)).toEqual(["slinky-dog"]);
    expect(rebuilt.earlyPick).toEqual({ HS: "slinky-dog" });
  });

  it("その日を組み直す: 予定は減らさず、手で並べた順を外し、決めた朝イチ・開園直後に並ぶ・自分で決めた時刻を反映", () => {
    const p0 = setEarlyPick(plan, date, "slinky-dog", "HS");
    const p1 = rebuildDay({ ...p0, days: p0.days.map((d) => (d.date === date ? { ...d, manualOrder: true as const, items: d.items.filter((i) => i.rideId !== "tower-of-terror" || true).map((i) => (i.rideId === "rock-n-roller" ? { ...i, startAt: "16:00" } : i)) } : d)) }, date, consensus, rideById);
    const d = dayOf(p1);
    expect(d.manualOrder).toBeUndefined();
    expect(d.items[0]).toMatchObject({ rideId: "slinky-dog", method: "early" });
    expect(d.items.map((i) => i.rideId).sort()).toEqual(dayOf(plan).items.map((i) => i.rideId).sort());
    expect(d.items.find((i) => i.rideId === "rock-n-roller")?.startAt).toBe("16:00");
    expect(d.items.some((i) => i.when === "open")).toBe(true);
  });
});
