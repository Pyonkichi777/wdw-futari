import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import type { Plan } from "./plan";
import { checkPlan } from "./planChecks";
import { applyFix } from "./planFixes";
import { MAX_DAY_SAVES, addDaySave, duplicatesOf, parseDaySaves, restoreDay, targetDay, toStoredDaySaves, type DaySave } from "./daySaves";

const plan: Plan = {
  updatedBy: null,
  updatedAt: null,
  days: [
    { date: "2027-05-01", morningPark: "EP", eveningPark: "EP", items: [{ rideId: "remy", slot: "early", method: "early" }] },
    { date: "2027-05-02", morningPark: "MK", eveningPark: "MK", items: [{ rideId: "seven-dwarfs", slot: "early", method: "early" }, { rideId: "haunted-mansion", slot: "am", method: "standby" }] },
    { date: "2027-05-03", morningPark: "HS", eveningPark: "HS", items: [{ rideId: "slinky-dog", slot: "am", method: "standby" }] },
  ],
};
const save = (over: Partial<DaySave> = {}): DaySave => ({
  id: "a",
  by: "toshi",
  savedAt: 1,
  name: "MK案",
  park: "MK",
  day: { date: "2027-05-02", morningPark: "MK", eveningPark: "MK", rest: { mode: "none" }, items: [{ rideId: "tron", slot: "am", method: "single", startAt: "10:00" }, { rideId: "slinky-dog", slot: "pm", method: "standby" }] },
  ...over,
});

describe("1日（パーク）ごとの保存", () => {
  it("保存して読み直せる（壊れたものは捨てる）", () => {
    const list = parseDaySaves(JSON.parse(JSON.stringify(toStoredDaySaves([save(), { ...save({ id: "b" }), park: "XX" as never }]))));
    expect(list.map((x) => x.id)).toEqual(["a"]);
    expect(list[0]!.day.items[0]!.startAt).toBe("10:00");
  });

  it("戻す先は今そのパークに行く日（組み直して日付が変わっていてもそのパークの日）。その日だけ入れ替え、手で並べた日に", () => {
    const moved: Plan = { ...plan, days: plan.days.map((d) => (d.date === "2027-05-02" ? { ...d, morningPark: "AK" as const, eveningPark: "AK" as const } : d.date === "2027-05-03" ? { ...d, morningPark: "MK" as const, eveningPark: "MK" as const } : d)) };
    expect(targetDay(moved, save())?.date).toBe("2027-05-03");
    const r = restoreDay(moved, save())!;
    expect(r.date).toBe("2027-05-03");
    const d = r.plan.days.find((x) => x.date === "2027-05-03")!;
    expect(d.items.map((i) => i.rideId)).toEqual(["tron", "slinky-dog"]);
    expect(d.manualOrder).toBe(true);
    expect(d.rest).toEqual({ mode: "none" });
    expect(r.plan.days.find((x) => x.date === "2027-05-01")).toEqual(moved.days[0]);
    expect(restoreDay({ ...plan, days: plan.days.filter((x) => x.morningPark !== "MK") }, save())).toBeNull();
  });

  it("戻す日を選べる: 別のパークの日に戻すと、その日のパークも変わり、作戦全体を組み直してもそのままになるよう固定", () => {
    const ep = save({ park: "EP", name: "EP案", day: { date: "2027-05-01", morningPark: "EP", eveningPark: "EP", items: [{ rideId: "remy", slot: "early", method: "early" }, { rideId: "soarin", slot: "am", method: "standby" }] } });
    const r = restoreDay(plan, ep, "2027-05-03")!;
    expect(r.parkChanged).toBe(true);
    const d = r.plan.days.find((x) => x.date === "2027-05-03")!;
    expect(d).toMatchObject({ morningPark: "EP", eveningPark: "EP", manualOrder: true });
    expect(d.items.map((i) => i.rideId)).toEqual(["remy", "soarin"]);
    expect(r.plan.fixedParks).toEqual({ "2027-05-03": "EP" });
    // 5/1 のエプコットはそのまま（レミーが2日に重なるので🟡で選ぶ）
    expect(r.plan.days.find((x) => x.date === "2027-05-01")).toEqual(plan.days[0]);
    expect(checkPlan(r.plan, [], rideById).some((w) => w.message.includes("レミー") && w.choices)).toBe(true);
    // 同じパークの日に戻すときは固定しない
    expect(restoreDay(plan, ep, "2027-05-01")!.plan.fixedParks).toBeUndefined();
  });

  it("戻して別の日と同じ予定が重なったら🟡で、どの日に残すか選べる", () => {
    const r = restoreDay(plan, save())!.plan;
    expect([...duplicatesOf(r, "2027-05-02").keys()]).toEqual(["slinky-dog"]);
    const w = checkPlan(r, [], rideById).find((x) => x.choices?.some((c) => c.kind === "keepOn"))!;
    expect(w.level).toBe("yellow");
    const keep = w.choices!.find((c) => c.kind === "keepOn" && c.date === "2027-05-03")!;
    const fixed = applyFix(r, keep);
    expect(fixed.days.find((x) => x.date === "2027-05-02")!.items.map((i) => i.rideId)).toEqual(["tron"]);
    expect(fixed.days.find((x) => x.date === "2027-05-03")!.items.map((i) => i.rideId)).toEqual(["slinky-dog"]);
  });

  it("上限を超えたら、保存した人の自動の保存→古い保存から消す", () => {
    let list: DaySave[] = [];
    for (let i = 0; i < MAX_DAY_SAVES; i++) list = addDaySave(list, save({ id: `s${i}`, savedAt: i + 10, ...(i === 5 ? { auto: true as const } : {}) }));
    const next = addDaySave(list, save({ id: "new", savedAt: 999 }));
    expect(next).toHaveLength(MAX_DAY_SAVES);
    expect(next.some((x) => x.id === "s5")).toBe(false);
    expect(next[0]!.id).toBe("new");
  });
});
