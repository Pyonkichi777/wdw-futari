import { describe, expect, it } from "vitest";
import { RIDES, rideById } from "../data/rides";
import { TRIP } from "../data/trip";
import type { ConsensusItem } from "../types";
import { buildPlan } from "./plan";
import { DAY_LIMIT_MINUTES, dayTimeline } from "./timing";

describe("1日に入れる量は時間で決める", () => {
  // マジックキングダムの乗り物をすべてBで入れる（並ぶ時間が長いので、件数の目安より先に時間で止まる）
  const consensus: ConsensusItem[] = RIDES.filter((r) => r.park === "MK" && r.kind === "ride").map((r) => ({ rideId: r.id, rank: "B" as const }));
  const plan = buildPlan(consensus, rideById, TRIP.parkDays);
  it("Bは1日の目安（約13時間）を超えて入れない", () => {
    const mk = plan.days.find((d) => d.morningPark === "MK")!;
    expect(dayTimeline(mk, rideById).totalMinutes).toBeLessThanOrEqual(DAY_LIMIT_MINUTES);
  });
});
