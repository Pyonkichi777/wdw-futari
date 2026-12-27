/**
 * 旅の予定（2026-12-27 Toshi確定の新しい旅程）。日ごとの計画・予約開始日の計算はここを基準にする。
 * 公開リポジトリなので、日付・都市名・ディズニーのホテル名までにとどめる（便名・予約番号・ディズニー以外の宿の名前は書かない）。
 */
export const TRIP = {
  /** 日本出発（サンフランシスコ経由） */
  departJapan: "2027-04-28",
  /** オーランドに着く日＝ポップセンチュリーのチェックイン */
  checkIn: "2027-04-30",
  /** ポップセンチュリーのチェックアウト（同じ日にアニマルキングダム・ロッジへ移る） */
  checkOut: "2027-05-06",
  /** アニマルキングダム・ロッジ（1泊。パークには行かずホテルを楽しむ日） */
  lodgeCheckIn: "2027-05-06",
  lodgeCheckOut: "2027-05-07",
  /** パークチケット（5日間パークホッパー）を使う日 */
  parkDays: ["2027-05-01", "2027-05-02", "2027-05-03", "2027-05-04", "2027-05-05"],
  /** オーランドを離れる日（ロサンゼルスへ） */
  leaveOrlando: "2027-05-07",
  /** 日本帰着（羽田） */
  returnJapan: "2027-05-09",
} as const;

export interface TripDay {
  /** 表示用の日付（例: 4/29(木)） */
  date: string;
  plan: string;
  /** その夜の宿。null = 機内・帰国 */
  stay: string | null;
  park: boolean;
}

export const ITINERARY: readonly TripDay[] = [
  { date: "4/28(水)", plan: "日本出発 → サンフランシスコ着（日付変更線を越えるので同じ日に着く）", stay: "サンフランシスコのホテル", park: false },
  { date: "4/29(木・祝)", plan: "サンフランシスコ", stay: "サンフランシスコのホテル", park: false },
  { date: "4/30(金)", plan: "サンフランシスコ → オーランドへ移動。ポップセンチュリーにチェックイン。パークなし（チケットは5/1から）", stay: "ポップセンチュリー", park: false },
  { date: "5/1(土)", plan: "パーク1日目", stay: "ポップセンチュリー", park: true },
  { date: "5/2(日)", plan: "パーク2日目", stay: "ポップセンチュリー", park: true },
  { date: "5/3(月)", plan: "パーク3日目", stay: "ポップセンチュリー", park: true },
  { date: "5/4(火)", plan: "パーク4日目", stay: "ポップセンチュリー", park: true },
  { date: "5/5(水)", plan: "パーク5日目（チケット最終日）", stay: "ポップセンチュリー", park: true },
  { date: "5/6(木)", plan: "ポップセンチュリーをチェックアウト → アニマルキングダム・ロッジで過ごす（パークなし）", stay: "アニマルキングダム・ロッジ", park: false },
  { date: "5/7(金)", plan: "オーランド → ロサンゼルスへ移動", stay: "ロサンゼルスのホテル", park: false },
  { date: "5/8(土)", plan: "ロサンゼルス発 → 関西空港へ（機内泊）", stay: null, park: false },
  { date: "5/9(日)", plan: "関西空港着 → 羽田へ。帰宅", stay: null, park: false },
];

/** "2027-04-30" → "4/30" */
export const shortDate = (iso: string): string => {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}/${d}`;
};
