import { describe, expect, it } from "vitest";
import { rideById } from "../data/rides";
import { TRIP } from "../data/trip";
import { buildPlan, setDayMultiPass } from "./plan";
import { multiPassDiff } from "./passCompare";

const plan = buildPlan(
  [
    { rideId: "tower-of-terror", rank: "S" },
    { rideId: "slinky-dog", rank: "A" },
    { rideId: "runaway-railway", rank: "A" },
    { rideId: "toy-story-mania", rank: "A" },
    { rideId: "rock-n-roller", rank: "A" },
  ],
  rideById,
  TRIP.parkDays,
  { fixedParks: { [TRIP.parkDays[2]!]: "HS" } },
);
const date = TRIP.parkDays[2]!;

describe("Multi Pass を使った場合との比較", () => {
  it("使わない日: 使うと何分短くなるか・2人分の値段の例", () => {
    const d = multiPassDiff(plan, date, rideById)!;
    expect(d.minutes).toBeGreaterThan(0);
    expect(d.price).toBe(74);
  });
  it("使う日でも同じ差を出す", () => {
    const on = setDayMultiPass(plan, date, true, rideById);
    expect(multiPassDiff(on, date, rideById)?.minutes).toBeGreaterThan(0);
  });
});
