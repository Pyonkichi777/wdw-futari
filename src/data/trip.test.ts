import { describe, expect, it } from "vitest";
import { bookingOpensJst, lightningLaneOpensJst } from "../lib/dining";
import { ITINERARY, TRIP, shortDate } from "./trip";

describe("旅の予定（2026-12-27 の新しい旅程）", () => {
  it("日本出発4/28から羽田着5/9まで、1日も抜けずに並ぶ", () => {
    expect(ITINERARY).toHaveLength(12);
    expect(ITINERARY[0]?.date.startsWith(shortDate(TRIP.departJapan))).toBe(true);
    expect(ITINERARY[ITINERARY.length - 1]?.date.startsWith(shortDate(TRIP.returnJapan))).toBe(true);
  });

  it("パークの日の印は、チケットを使う5日間とだけ一致する", () => {
    expect(ITINERARY.filter((d) => d.park).map((d) => d.date.split("(")[0])).toEqual(TRIP.parkDays.map(shortDate));
  });

  it("パークの5日間はすべてポップセンチュリーの滞在中（予約開始日はポップセンチュリーのチェックインから数える）", () => {
    for (const d of TRIP.parkDays) expect(d >= TRIP.checkIn && d < TRIP.checkOut).toBe(true);
    expect(bookingOpensJst(TRIP.checkIn)).toBe("2027年3月1日(月) 20:00");
    expect(lightningLaneOpensJst(TRIP.checkIn)).toBe("2027年4月23日(金) 20:00");
  });

  it("アニマルキングダム・ロッジの食事予約は、ロッジのチェックイン5/6の60日前＝3/7(日) 20:00（米東部はまだ標準時間）", () => {
    expect(TRIP.lodgeCheckIn).toBe(TRIP.checkOut);
    expect(bookingOpensJst(TRIP.lodgeCheckIn)).toBe("2027年3月7日(日) 20:00");
  });
});
