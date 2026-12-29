import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { TRIP } from "../data/trip";
import type { ConsensusItem } from "../types";
import { buildPlan, multiPassByDate, parsePlan, setAllMultiPass, setDayMultiPass, type Plan } from "./plan";
import { checkPlan } from "./planChecks";
import { reservationTasks } from "./reservations";

const consensus: ConsensusItem[] = [
  { rideId: "flight-of-passage", rank: "S" },
  { rideId: "kilimanjaro", rank: "S" },
  { rideId: "tower-of-terror", rank: "S" },
  { rideId: "slinky-dog", rank: "A" },
  { rideId: "runaway-railway", rank: "A" },
  { rideId: "tron", rank: "A" },
  { rideId: "seven-dwarfs", rank: "A" },
  { rideId: "haunted-mansion", rank: "A" },
  { rideId: "test-track", rank: "A" },
  { rideId: "soarin", rank: "A" },
];
const methods = (p: Plan): string[] => p.days.flatMap((d) => d.items.map((i) => i.method));

describe("Multi Pass を使わない（Single Pass と開園前入園・並ぶで回る）", () => {
  const plan = buildPlan(consensus, rideById, TRIP.parkDays);
  it("初期値は全日 Multi Pass を使わない。Multi Pass の対象は1人乗り専用の列か並ぶ", () => {
    expect(methods(plan)).not.toContain("multi");
    expect(methods(plan)).not.toContain("multiExtra");
    const tt = plan.days.flatMap((d) => d.items).find((i) => i.rideId === "test-track");
    if (tt && tt.method !== "early") expect(tt.method).toBe("singleRider");
  });
  it("朝イチ（開園前入園）で乗る Single Pass の対象は買わない（保険の Single Pass も出さない）", () => {
    const fop = plan.days.flatMap((d) => d.items).find((i) => i.rideId === "flight-of-passage");
    expect(fop?.method).toBe("early");
    expect(reservationTasks(plan, rideById).some((t) => t.kind === "singleOptional")).toBe(false);
    expect(reservationTasks(plan, rideById).some((t) => t.kind === "multi")).toBe(false);
  });
  it("日ごとに Multi Pass を使う例外を作れ、使わない日に戻すと並ぶに戻る。組み直しても日付ごとに残る", () => {
    const hs = plan.days.find((d) => d.morningPark === "HS")!;
    const on = setDayMultiPass(plan, hs.date, true, rideById);
    const onDay = on.days.find((d) => d.date === hs.date)!;
    expect(onDay.multiPass).toBe(true);
    expect(onDay.items.filter((i) => i.method === "multi").length).toBeGreaterThan(0);
    expect(on.days.filter((d) => d.date !== hs.date).flatMap((d) => d.items.map((i) => i.method))).not.toContain("multi");
    expect(checkPlan(on, consensus, rideById).filter((w) => w.level === "red" && w.message.includes("Multi Pass"))).toEqual([]);
    const off = setDayMultiPass(on, hs.date, false, rideById);
    expect(methods(off)).not.toContain("multi");
    expect(parsePlan(JSON.parse(JSON.stringify(on))).days.find((d) => d.date === hs.date)!.multiPass).toBe(true);
    const rebuilt = buildPlan(consensus, rideById, TRIP.parkDays, { multiPass: multiPassByDate(on) });
    expect(rebuilt.days.find((d) => d.date === hs.date)!.multiPass).toBe(true);
    expect(methods(setAllMultiPass(on, false, rideById))).not.toContain("multi");
  });
  it("使わない日に Multi Pass の予定があれば🔴（ボタンで並ぶに直せる）", () => {
    const old = buildPlan(consensus, rideById, TRIP.parkDays, { multiPass: Object.fromEntries(TRIP.parkDays.map((d) => [d, true as const])) });
    const stripped: Plan = { ...old, days: old.days.map(({ multiPass: _m, ...d }) => d) };
    const reds = checkPlan(stripped, consensus, rideById).filter((w) => w.message.includes("Multi Pass を使わない設定"));
    expect(reds.length).toBeGreaterThan(0);
    expect(reds.every((w) => w.fix !== undefined && w.fix !== null)).toBe(true);
  });
});

describe("予約の時短パスの手順", () => {
  it("買うものがなくても時短パスの手順は出る。保険の Single Pass は2人が決めたものだけ", async () => {
    const { bookingSteps } = await import("./reservations");
    const { setInsureSingle } = await import("./plan");
    const plan = buildPlan(consensus, rideById, TRIP.parkDays);
    expect(bookingSteps(plan, rideById).some((s) => s.id === "ll")).toBe(true);
    const fopDay = plan.days.find((d) => d.items.some((i) => i.rideId === "flight-of-passage" && i.method === "early"))!;
    const ins = setInsureSingle(plan, `${fopDay.date}:flight-of-passage`, true);
    expect(reservationTasks(ins, rideById).some((t) => t.kind === "singleOptional" && t.rideIds[0] === "flight-of-passage")).toBe(true);
    expect(parsePlan(JSON.parse(JSON.stringify(ins))).insureSingle).toEqual([`${fopDay.date}:flight-of-passage`]);
    expect(setInsureSingle(ins, `${fopDay.date}:flight-of-passage`, false).insureSingle).toBeUndefined();
  });
});
