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

/** 日の種類（全体スケジュールの見た目を分ける） */
export type TripDayKind = "flight" | "city" | "park" | "hotel" | "home";

export interface TripDay {
  /** "2027-04-28" */
  iso: string;
  /** 表示用の日付（例: 4/29(木)） */
  date: string;
  plan: string;
  /** その夜の宿。null = 機内・帰国 */
  stay: string | null;
  park: boolean;
  kind: TripDayKind;
  /** どこにいるか（全体スケジュールでまとまりの見出しにする） */
  area: string;
  /** 全体スケジュールのマスに出す短い言葉（パークの日は作戦のパークを出すので使わない） */
  short: string;
  /** 全体スケジュールに出す宿の短い名前。null = 機内・帰国 */
  stayShort: string | null;
  icon: string;
}

export const ITINERARY: readonly TripDay[] = [
  { iso: "2027-04-28", date: "4/28(水)", kind: "flight", area: "サンフランシスコ", short: "日本 → SF", stayShort: "SFのホテル", icon: "✈️", plan: "日本出発 → サンフランシスコ着（日付変更線を越えるので同じ日に着く）", stay: "サンフランシスコのホテル", park: false },
  { iso: "2027-04-29", date: "4/29(木・祝)", kind: "city", area: "サンフランシスコ", short: "SF滞在", stayShort: "SFのホテル", icon: "🌉", plan: "サンフランシスコ", stay: "サンフランシスコのホテル", park: false },
  { iso: "2027-04-30", date: "4/30(金)", kind: "flight", area: "オーランド", short: "SF → オーランド", stayShort: "ポップ", icon: "✈️", plan: "サンフランシスコ → オーランドへ移動。ポップセンチュリーにチェックイン。パークなし（チケットは5/1から）", stay: "ポップセンチュリー", park: false },
  { iso: "2027-05-01", date: "5/1(土)", kind: "park", area: "オーランド", short: "", stayShort: "ポップ", icon: "🎢", plan: "パーク1日目", stay: "ポップセンチュリー", park: true },
  { iso: "2027-05-02", date: "5/2(日)", kind: "park", area: "オーランド", short: "", stayShort: "ポップ", icon: "🎢", plan: "パーク2日目", stay: "ポップセンチュリー", park: true },
  { iso: "2027-05-03", date: "5/3(月)", kind: "park", area: "オーランド", short: "", stayShort: "ポップ", icon: "🎢", plan: "パーク3日目", stay: "ポップセンチュリー", park: true },
  { iso: "2027-05-04", date: "5/4(火)", kind: "park", area: "オーランド", short: "", stayShort: "ポップ", icon: "🎢", plan: "パーク4日目", stay: "ポップセンチュリー", park: true },
  { iso: "2027-05-05", date: "5/5(水)", kind: "park", area: "オーランド", short: "", stayShort: "ポップ", icon: "🎢", plan: "パーク5日目（チケット最終日）", stay: "ポップセンチュリー", park: true },
  { iso: "2027-05-06", date: "5/6(木)", kind: "hotel", area: "オーランド", short: "ロッジ", stayShort: "ロッジ", icon: "🦒", plan: "ポップセンチュリーをチェックアウト → アニマルキングダム・ロッジで過ごす（パークなし）", stay: "アニマルキングダム・ロッジ", park: false },
  { iso: "2027-05-07", date: "5/7(金)", kind: "flight", area: "ロサンゼルス", short: "オーランド → LA", stayShort: "LAのホテル", icon: "✈️", plan: "オーランド → ロサンゼルスへ移動", stay: "ロサンゼルスのホテル", park: false },
  { iso: "2027-05-08", date: "5/8(土)", kind: "flight", area: "帰国", short: "LA → 関空", stayShort: null, icon: "✈️", plan: "ロサンゼルス発 → 関西空港へ（機内泊）", stay: null, park: false },
  { iso: "2027-05-09", date: "5/9(日)", kind: "home", area: "帰国", short: "関空 → 羽田", stayShort: null, icon: "🏠", plan: "関西空港着 → 羽田へ。帰宅", stay: null, park: false },
];

/** "2027-04-30" → "4/30" */
export const shortDate = (iso: string): string => {
  const [, m, d] = iso.split("-").map(Number);
  return `${m}/${d}`;
};
