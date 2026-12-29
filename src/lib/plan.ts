import type { ConsensusItem, MealPeriod, ParkId, PersonId, Rank, Ride } from "../types";
import { STAR_WARS_DAY, crowdScore, type CrowdFeed } from "./crowd";
import { dayCapacity, isRestSetting, restOf, type RestSetting } from "./rest";
import { DAY_LIMIT_MINUTES, dayTimeline } from "./timing";

/** 1日の時間の枠 */
export type Slot = "early" | "am" | "lunch" | "pm" | "dinner" | "night";

/** 乗り方・過ごし方 */
export type Method = "early" | "single" | "multi" | "multiExtra" | "singleRider" | "standby" | "show" | "meal";

export interface PlanItem {
  rideId: string;
  slot: Slot;
  method: Method;
  /** 合意リストにはないが、アプリがおすすめで足したもの（パレードなど） */
  suggested?: boolean;
  /** 2人が手で午前／午後を決めたもの（自動の「近い順」でも午前・午後を入れ替えない） */
  pinned?: true;
  /** 終わった後にお土産を見る時間（分。5〜30の5分刻み） */
  shop?: number;
  /** 終わった後、次の予定までにとる余裕（分。5〜120の5分刻み。なければ 15 分） */
  buffer?: number;
  /** 図鑑から2人が手で入れたもの（合意リストになくても、片方が「乗らない」でも入れる。組み直しても残す） */
  forced?: true;
  /** 2人が手で決めた始める時刻（"HH:MM"）。自動の時刻より優先（取れた予約の時刻があればそちらが優先）。組み直すと消える */
  startAt?: string;
  /** 並ぶ時間帯（Multi Pass を使わない日の人気の乗り物）: open = 開園直後（午前のいちばん初め）、night = 夜（夕食の後・夜のショーの前） */
  when?: StandbyWhen;
  /** 2人の自由記載のメモ（その予定に付く。並べ替え・別の日への移動・1日の保存と復元・作戦の保存でも一緒に動く） */
  memo?: string;
}

export type StandbyWhen = "open" | "night";
export const WHEN_LABEL: Record<StandbyWhen, string> = { open: "開園直後に並ぶ", night: "夜に並ぶ" };

export interface DayPlan {
  /** "2027-05-01" */
  date: string;
  morningPark: ParkId;
  /** 夕方以降のパーク（ホッパー）。朝と同じならホッパーしない */
  eveningPark: ParkId;
  items: PlanItem[];
  /** その日の休憩（なければ初期値＝ホテルで3時間）。2人で選ぶ。組み直しても日付ごとに残す */
  rest?: RestSetting;
  /** 2人が並べ替えた日（自動の「近い順」で並べ直さない）。「自動の並びに戻す」で外す */
  manualOrder?: true;
  /** この日は Multi Pass を買って使う（2人で決めた例外）。なければ使わない（Single Pass と開園前入園・並ぶで回る）。組み直しても日付ごとに残す */
  multiPass?: true;
}

/** 作戦から外したもの（どこにあったか・誰が外したかを残し、元に戻せるようにする） */
export interface ExcludedItem extends PlanItem {
  date: string;
  by: PersonId | null;
  at: number;
}

export interface Plan {
  days: DayPlan[];
  /** 作戦から外したもの。作り直しても入れない。2人で共有 */
  excluded?: ExcludedItem[];
  /** 本命パーク（いちばん空いている日に置く） */
  /** 「2人ともどちらでも」をまとめて外した（以後、作り直しても入れない） */
  dropLow?: true;
  /** dropLow のあとで、自分たちで元に戻したもの（これは外さない） */
  keptLow?: string[];
  /** 2人が手で決めた「この日はこのパーク」。組み直しても変えない */
  fixedParks?: FixedParks;
  /** 本命パークの優先順位（第1優先から）。2人で共有 */
  focusParks?: ParkId[];
  /** 2人が決めた「このパークの朝イチ（開園前入園）はこれ」（パーク → rideId）。組み直しても、そのパークの日の朝イチにする */
  earlyPick?: EarlyPick;
  /** 2人が公式アプリで見た時短パスの値段（1人分、ドル）。multi: 日付 → 値段、single: "日付:rideId" → 値段 */
  prices?: PassPrices;
  /** 損得の基準: 2人で並ぶ時間を1時間減らすのに、いくらまで払うか（ドル） */
  valuePerHour?: number;
  /** Single Pass を買わない（並ぶ）と決めた乗り物 */
  skipSingle?: string[];
  /** 朝イチで乗るが、保険で Single Pass も買うと決めたもの（"日付:rideId"） */
  insureSingle?: string[];
  updatedBy: PersonId | null;
  updatedAt: number | null;
}

export type EarlyPick = Partial<Record<ParkId, string>>;
export interface PassPrices {
  multi?: Record<string, number>;
  single?: Record<string, number>;
}

export const SLOT_ORDER: readonly Slot[] = ["early", "am", "lunch", "pm", "dinner", "night"];

export const SLOT_LABEL: Record<Slot, string> = {
  early: "朝イチ（開園前入園）",
  am: "午前",
  lunch: "昼",
  pm: "午後",
  dinner: "夕食",
  night: "夜",
};

export const METHOD_LABEL: Record<Method, string> = {
  early: "朝イチで直行",
  single: "Single Pass（事前に購入・有料）",
  multi: "Multi Pass（事前予約）",
  multiExtra: "Multi Pass（使った後の追加予約）",
  singleRider: "1人乗り専用の列",
  standby: "ふつうに並ぶ",
  show: "上演時刻に行く",
  meal: "予約して食事",
};

export const emptyPlan = (): Plan => ({ days: [], updatedBy: null, updatedAt: null });

const RANK_WEIGHT: Record<Rank, number> = { S: 5, A: 3, B: 1 };

/** 混雑の影響の受けやすさ（人気パークほど大きい） */
const PARK_POPULARITY: Record<ParkId, number> = { MK: 3, HS: 3, EP: 2, AK: 1.5 };

/** 2人が手で決めた「この日はこのパーク」（日付 → パーク）。自動で組み直しても変えない */
export type FixedParks = Partial<Record<string, ParkId>>;

/** 本命パークの優先順位ごとに、混雑の重みを何倍にして空いている日へ寄せるか（第1優先 → 第4優先） */
const FOCUS_FACTORS = [4, 2.5, 1.6, 1.2] as const;
const focusFactor = (park: ParkId, focusParks: readonly ParkId[]): number => {
  const i = focusParks.indexOf(park);
  return i < 0 ? 1 : (FOCUS_FACTORS[i] ?? 1);
};

const PARK_IDS: readonly ParkId[] = ["MK", "EP", "HS", "AK"];

export { STAR_WARS_DAY, isWeekend } from "./crowd";

/** 1日に詰め込みすぎないための目安（乗り物・ショー・グリーティングの数） */
const DAY_CAPACITY = 10;
const MULTI_PREBOOK = 3;
const SINGLE_PER_DAY = 2;
/** 食事はあとから入れるので、その分の見込み（昼食・夕食） */
const MEAL_RESERVE = 150;
/** S・Aは1日の目安をこの分まで超えて入れる */
const OVER_SA = 60;

export interface Entry {
  ride: Ride;
  rank: Rank;
  meal?: MealPeriod;
  order: number;
}

function permutations<T>(xs: readonly T[]): T[][] {
  if (xs.length <= 1) return [xs.slice()];
  return xs.flatMap((x, i) => permutations([...xs.slice(0, i), ...xs.slice(i + 1)]).map((p) => [x, ...p]));
}

/**
 * パークを回る日を決める。4パークを1日ずつ（最終日は予備日）。ハリウッド・スタジオはスター・ウォーズの日を避ける。
 * - 本命パークの優先順位があれば、それを最優先: 第1優先のパークに、そのパークがいちばん空いている日を。
 *   次に第2優先に、残りの日でいちばん空いている日を…（優先順位の順に、混雑予想の低い日を取っていく）
 * - 優先順位のないパークと同点のときは、重い（S・Aが多い）パーク・人気のパークほど混む日を避ける
 */
export function chooseParkOrder(
  entries: readonly Entry[],
  dates: readonly string[],
  focusParks: readonly ParkId[] = [],
  crowd: CrowdFeed | null = null,
  fixed: FixedParks = {},
): ParkId[] {
  const weight = (p: ParkId): number => entries.filter((e) => e.ride.park === p).reduce((s, e) => s + RANK_WEIGHT[e.rank], 0) + 1;
  const mainDates = dates.slice(0, PARK_IDS.length);
  // 比べる順: スター・ウォーズの日の禁止 → 第1優先の日の混雑 → 第2優先 → … → 全体の負担
  const keyOf = (order: readonly ParkId[]): number[] => {
    const dateOf = (p: ParkId): string | undefined => mainDates[order.indexOf(p)];
    const banned = order.some((p, i) => p === "HS" && mainDates[i] === STAR_WARS_DAY) ? 1 : 0;
    const prio = focusParks.map((p) => {
      const d = dateOf(p);
      return d ? Math.round(crowdScore(p, d, crowd) * 100) / 100 : 0;
    });
    let cost = 0;
    order.forEach((park, i) => {
      const date = mainDates[i];
      if (date) cost += crowdScore(park, date, crowd) * PARK_POPULARITY[park] * weight(park) * focusFactor(park, focusParks);
    });
    return [banned, ...prio, cost];
  };
  const less = (a: readonly number[], b: readonly number[]): boolean => {
    for (let i = 0; i < a.length; i++) {
      const x = a[i] ?? 0;
      const y = b[i] ?? 0;
      if (Math.abs(x - y) > 1e-9) return x < y;
    }
    return false;
  };
  // 2人が手で決めた日はそのまま。残りの日に、残りのパークを割り当てる
  const used = new Set(mainDates.flatMap((d) => (fixed[d] ? [fixed[d]] : [])));
  const freeParks = PARK_IDS.filter((p) => !used.has(p));
  let best: { order: ParkId[]; key: number[] } | null = null;
  for (const perm of permutations(freeParks)) {
    let k = 0;
    const order = mainDates.map((d) => fixed[d] ?? perm[k++] ?? "MK");
    const key = keyOf(order);
    if (!best || less(key, best.key)) best = { order, key };
  }
  return best ? best.order : [...PARK_IDS];
}

const isRideKind = (r: Ride): boolean => r.kind === "ride";

/** 朝イチに向いている順（Single Pass対象 → 人気グループ → そのほか） */
const earlyScore = (r: Ride): number => (r.lightningLane === "single" ? 3 : r.multiPassTier === 1 ? 2 : 1);

export function placeParkDay(day: DayPlan, pool: Entry[], placed: Set<string>, opts: { allowB: boolean; earlyPick?: EarlyPick; noLimit?: boolean; skipSingle?: readonly string[] }): void {
  const skipSingle = new Set(opts.skipSingle ?? []);
  // Multi Pass で乗れる（使わない日は並ぶ）か、Single Pass を買わないと決めた乗り物 → 並ぶ時間帯を選ぶ対象
  const queues = (r: Ride): boolean => r.lightningLane === "multi" || (r.lightningLane === "single" && skipSingle.has(r.id));
  const inPark = pool.filter((e) => !placed.has(e.ride.id) && e.ride.park === day.morningPark && e.ride.kind !== "dining");
  const put = (e: Entry, slot: Slot, method: Method): void => {
    day.items.push({ rideId: e.ride.id, slot, method });
    placed.add(e.ride.id);
  };
  const count = (): number => day.items.filter((i) => i.method !== "meal").length;
  const cap = Math.min(DAY_CAPACITY, dayCapacity(restOf(day)));
  // 入れる量は「時間」で決める: 入れたときの1日の合計（移動・余裕・休憩・食事の見込みを含む）が目安（約13時間）に収まるか
  const lookup = new Map(pool.map((e) => [e.ride.id, e.ride]));
  const totalWith = (e: Entry): number => {
    const method: Method = e.ride.kind !== "ride" ? (e.ride.kind === "greet" || e.ride.kind === "walk" ? "standby" : "show") : e.ride.lightningLane === "multi" && day.multiPass === true ? "multi" : "standby";
    const tmp: DayPlan = { ...day, items: [...day.items, { rideId: e.ride.id, slot: "pm", method }] };
    return dayTimeline(tmp, (id) => lookup.get(id)).totalMinutes + MEAL_RESERVE;
  };

  // 朝イチ: 2人が決めたものがあればそれ。なければ S→Aの順に、開園前入園できる乗り物から1本
  const pickId = opts.earlyPick?.[day.morningPark];
  const picked = pickId ? inPark.find((e) => e.ride.id === pickId && isRideKind(e.ride) && e.ride.earlyEntry) : undefined;
  const early =
    picked ??
    inPark
      .filter((e) => isRideKind(e.ride) && e.ride.earlyEntry && e.rank !== "B")
      .sort((a, b) => RANK_WEIGHT[b.rank] - RANK_WEIGHT[a.rank] || earlyScore(b.ride) - earlyScore(a.ride) || a.order - b.order)[0];
  if (early) put(early, "early", "early");

  // Multi Pass を使わない日: 朝イチの次に人気の乗り物（S→A、人気グループ★を先に）を「開園直後に並ぶ」、もう1本を「夜に並ぶ」
  // 待ちが短い時間帯に人気のものを集め、Multi Pass がなくても待ち時間を減らす
  if (day.multiPass !== true) {
    const popular = inPark
      .filter((e) => !placed.has(e.ride.id) && e.ride.kind === "ride" && queues(e.ride) && (e.ride.lightningLane !== "multi" || day.multiPass !== true) && e.rank !== "B")
      .sort((a, b) => RANK_WEIGHT[b.rank] - RANK_WEIGHT[a.rank] || (a.ride.multiPassTier ?? 9) - (b.ride.multiPassTier ?? 9) || a.order - b.order);
    const [first, second] = popular;
    if (first) {
      day.items.push({ rideId: first.ride.id, slot: "am", method: first.ride.singleRider ? "singleRider" : "standby", when: "open" });
      placed.add(first.ride.id);
    }
    // 夜は、夕方に別のパークへ行かない日だけ
    if (second && day.eveningPark === day.morningPark) {
      day.items.push({ rideId: second.ride.id, slot: "night", method: second.ride.singleRider ? "singleRider" : "standby", when: "night" });
      placed.add(second.ride.id);
    }
  }

  let singles = 0;
  let multiTier1 = 0;
  let multiPre = 0;
  let toggle = 0;
  const nextSlot = (): Slot => (toggle++ % 2 === 0 ? "am" : "pm");
  for (const e of inPark) {
    if (placed.has(e.ride.id)) continue;
    // 時刻の決まった夜のショー・パレードは時間で外さない
    const timed = e.ride.kind === "night" || e.ride.kind === "parade";
    // 入りきらないとき、外すのはBだけ。S・Aは目安を1時間・2件まで超えて入れ、それでも入らなければ予備日（5/5）へ
    // その日だけ組み直すとき（noLimit）は、入っている予定を減らさない
    if (!opts.noLimit) {
      if (e.rank === "B" && (!opts.allowB || count() >= cap || (!timed && totalWith(e) > DAY_LIMIT_MINUTES))) continue;
      if (!timed && (count() >= cap + 2 || totalWith(e) > DAY_LIMIT_MINUTES + OVER_SA)) continue;
    }
    const r = e.ride;
    if (r.kind === "ride") {
      if (r.lightningLane === "single") {
        if (skipSingle.has(r.id)) put(e, nextSlot(), "standby");
        else if (singles < SINGLE_PER_DAY) {
          singles += 1;
          put(e, nextSlot(), "single");
        } else put(e, nextSlot(), "standby");
      } else if (r.lightningLane === "multi" && day.multiPass !== true) {
        // Multi Pass を使わない日: 1人乗り専用の列があれば使い、なければ並ぶ
        put(e, nextSlot(), r.singleRider ? "singleRider" : "standby");
      } else if (r.lightningLane === "multi") {
        const tierLimited = r.multiPassTier === 1 && r.park !== "AK";
        // 事前予約の3枠は、空いていればBでも使う（買った Multi Pass を無駄にしない）
        if (multiPre < MULTI_PREBOOK && (!tierLimited || multiTier1 === 0)) {
          multiPre += 1;
          if (tierLimited) multiTier1 += 1;
          put(e, nextSlot(), "multi");
        } else if (r.singleRider) put(e, nextSlot(), "singleRider");
        else put(e, nextSlot(), e.rank === "B" ? "standby" : "multiExtra");
      } else put(e, nextSlot(), r.singleRider ? "singleRider" : "standby");
    } else if (r.kind === "night") {
      if (day.eveningPark === day.morningPark) put(e, "night", "show");
    } else if (r.kind === "parade") {
      put(e, /starlight|night/.test(r.id) ? "night" : "pm", "show");
    } else if (r.kind === "show") {
      put(e, "pm", "show");
    } else {
      put(e, nextSlot(), "standby");
    }
  }

  // 夕方に別のパークへ行く日は、そのパークの夜のショーと残りのSを夜に回る
  if (day.eveningPark !== day.morningPark) {
    for (const e of pool) {
      if (placed.has(e.ride.id) || e.ride.park !== day.eveningPark || e.ride.kind === "dining") continue;
      if (e.ride.kind === "night") put(e, "night", "show");
      else if (e.rank === "S" && e.ride.kind === "ride") put(e, "night", e.ride.singleRider ? "singleRider" : "standby");
    }
  }
}

/** 食事: 朝・昼は朝のパーク、夜は夕方以降のパークにある店を、その時間帯が空いている日に入れる */
function placeDining(days: DayPlan[], pool: Entry[], placed: Set<string>): void {
  const mealSlot: Record<MealPeriod, Slot> = { breakfast: "am", lunch: "lunch", dinner: "dinner" };
  for (const e of pool) {
    if (placed.has(e.ride.id) || e.ride.kind !== "dining") continue;
    const meal = e.meal ?? e.ride.dining?.meals[0];
    if (!meal) continue;
    const slot = mealSlot[meal];
    const day = days.find(
      (d) => (meal === "dinner" ? d.eveningPark : d.morningPark) === e.ride.park && !d.items.some((i) => i.method === "meal" && i.slot === slot),
    );
    if (!day) continue;
    day.items.push({ rideId: e.ride.id, slot, method: "meal" });
    placed.add(e.ride.id);
  }
}

const sortItems = (items: PlanItem[]): PlanItem[] => [...items].sort((a, b) => SLOT_ORDER.indexOf(a.slot) - SLOT_ORDER.indexOf(b.slot));

/**
 * 合意リストから、おすすめの5日間の作戦を組む。
 * - 1〜4日目: 4パークを1日ずつ（重いパークは週末を避ける。スタジオは5/4を避ける）
 * - アニマルキングダムの日は閉園が早いので、夕方はエプコットへ（ゴンドラでホテルに帰れる）
 * - 5日目: 予備日。置ききれなかったS・Aが一番多いパークへ
 * - 乗り方: 朝イチ1本 → Single Pass（1日2本まで）→ Multi Pass 事前予約3本（人気グループは1本）→ 追加予約・1人乗り列・ふつうに並ぶ
 * - パレード: マジックキングダムの日に1つは入れる（合意リストになければ昼のパレードをおすすめで足す）
 */
export function buildPlan(
  consensus: readonly ConsensusItem[],
  rideById: (id: string) => Ride | undefined,
  dates: readonly string[],
  opts: { focusParks?: readonly ParkId[]; excluded?: readonly ExcludedItem[]; crowd?: CrowdFeed | null; fixedParks?: FixedParks; rest?: Readonly<Record<string, RestSetting>>; multiPass?: Readonly<Record<string, true>>; earlyPick?: EarlyPick; skipSingle?: readonly string[] } = {},
): Plan {
  const skip = new Set((opts.excluded ?? []).map((e) => e.rideId));
  const pool: Entry[] = consensus.flatMap((c, order): Entry[] => {
    if (skip.has(c.rideId)) return [];
    const ride = rideById(c.rideId);
    return ride ? [{ ride, rank: c.rank, ...(c.meal ? { meal: c.meal } : {}), order }] : [];
  });
  pool.sort((a, b) => RANK_WEIGHT[b.rank] - RANK_WEIGHT[a.rank] || a.order - b.order);

  const focusParks = opts.focusParks ?? [];
  const order = chooseParkOrder(pool, dates, focusParks, opts.crowd ?? null, opts.fixedParks ?? {});
  return placeAll(pool, order, dates, focusParks, skip, rideById, opts);
}

/** 今の合意リスト・優先順位・混雑予想なら、どの日にどのパークへ行くのがよいか（作戦を作り直さずに確かめる） */
export function parkOrderFor(
  consensus: readonly ConsensusItem[],
  rideById: (id: string) => Ride | undefined,
  dates: readonly string[],
  opts: { focusParks?: readonly ParkId[]; excluded?: readonly ExcludedItem[]; crowd?: CrowdFeed | null; fixedParks?: FixedParks } = {},
): ParkId[] {
  const skip = new Set((opts.excluded ?? []).map((e) => e.rideId));
  const pool: Entry[] = consensus.flatMap((c, order): Entry[] => {
    const ride = skip.has(c.rideId) ? undefined : rideById(c.rideId);
    return ride ? [{ ride, rank: c.rank, order }] : [];
  });
  return chooseParkOrder(pool, dates, opts.focusParks ?? [], opts.crowd ?? null, opts.fixedParks ?? {});
}

function placeAll(
  pool: Entry[],
  order: readonly ParkId[],
  dates: readonly string[],
  focusParks: readonly ParkId[],
  skip: ReadonlySet<string>,
  rideById: (id: string) => Ride | undefined,
  opts: { excluded?: readonly ExcludedItem[]; fixedParks?: FixedParks; rest?: Readonly<Record<string, RestSetting>>; multiPass?: Readonly<Record<string, true>>; earlyPick?: EarlyPick; skipSingle?: readonly string[] },
): Plan {
  const days: DayPlan[] = dates.slice(0, PARK_IDS.length).map((date, i) => {
    const park = order[i] ?? "MK";
    return { date, morningPark: park, eveningPark: park === "AK" ? "EP" : park, items: [], ...(opts.rest?.[date] ? { rest: opts.rest[date] } : {}), ...(opts.multiPass?.[date] ? { multiPass: true as const } : {}) };
  });
  const placed = new Set<string>();
  const extra = { ...(opts.earlyPick ? { earlyPick: opts.earlyPick } : {}), ...(opts.skipSingle ? { skipSingle: opts.skipSingle } : {}) };
  for (const d of days) placeParkDay(d, pool, placed, { allowB: true, ...extra });

  // 予備日: 残ったS・Aがいちばん多いパーク
  const reserveDate = dates[PARK_IDS.length];
  if (reserveDate) {
    const left = (p: ParkId): number => pool.filter((e) => !placed.has(e.ride.id) && e.rank !== "B" && e.ride.park === p && e.ride.kind !== "dining").reduce((s, e) => s + RANK_WEIGHT[e.rank], 0);
    // 残りがなければ、Sがいちばん多いパーク（もう一度乗る・取りこぼし回収の日）
    const sCount = (p: ParkId): number => pool.filter((e) => e.rank === "S" && e.ride.park === p && e.ride.kind !== "dining").length;
    // 本命パークは、残りが同じなら優先（本命の取りこぼし回収・もう一度乗る）
    const focusBonus = (p: ParkId): number => (focusParks.includes(p) ? PARK_IDS.length - focusParks.indexOf(p) : 0);
    const park = opts.fixedParks?.[reserveDate] ?? [...PARK_IDS].sort((a, b) => left(b) - left(a) || focusBonus(b) - focusBonus(a) || sCount(b) - sCount(a))[0] ?? "MK";
    const reserve: DayPlan = { date: reserveDate, morningPark: park, eveningPark: park, items: [], ...(opts.rest?.[reserveDate] ? { rest: opts.rest[reserveDate] } : {}), ...(opts.multiPass?.[reserveDate] ? { multiPass: true as const } : {}) };
    placeParkDay(reserve, pool, placed, { allowB: false, ...extra });
    days.push(reserve);
  }

  placeDining(days, pool, placed);

  // パレードはマジックキングダムの日に1つ
  const mk = days.find((d) => d.morningPark === "MK");
  const hasParade = days.some((d) => d.items.some((i) => rideById(i.rideId)?.kind === "parade"));
  if (mk && !hasParade && !skip.has("festival-of-fantasy") && rideById("festival-of-fantasy")) mk.items.push({ rideId: "festival-of-fantasy", slot: "pm", method: "show", suggested: true });

  return {
    days: days.map((d) => ({ ...d, items: sortItems(d.items) })),
    updatedBy: null,
    updatedAt: null,
    ...(opts.fixedParks && Object.keys(opts.fixedParks).length > 0 ? { fixedParks: { ...opts.fixedParks } } : {}),
    ...(focusParks.length > 0 ? { focusParks: [...focusParks] } : {}),
    ...(opts.earlyPick && Object.keys(opts.earlyPick).length > 0 ? { earlyPick: { ...opts.earlyPick } } : {}),
    ...(opts.skipSingle && opts.skipSingle.length > 0 ? { skipSingle: [...opts.skipSingle] } : {}),
    ...(opts.excluded && opts.excluded.length > 0 ? { excluded: [...opts.excluded] } : {}),
  };
}

/** 合意リストのうち、どの日にも置かれていないもの（自分たちで外したものは除く） */
export function unplaced(plan: Plan, consensus: readonly ConsensusItem[]): ConsensusItem[] {
  const ids = new Set(plan.days.flatMap((d) => d.items.map((i) => i.rideId)));
  const out = new Set((plan.excluded ?? []).map((e) => e.rideId));
  return consensus.filter((c) => !ids.has(c.rideId) && !out.has(c.rideId));
}

/** 1つの項目を別の日・枠・乗り方に動かす（日の中の並びは時間の枠の順） */
export function moveItem(plan: Plan, rideId: string, to: { date: string; slot: Slot; method: Method }, opts: { pin?: boolean } = {}): Plan {
  let found: PlanItem | undefined;
  const days = plan.days.map((d) => {
    const hit = d.items.find((i) => i.rideId === rideId);
    if (hit) found = hit;
    return hit ? { ...d, items: d.items.filter((i) => i.rideId !== rideId) } : d;
  });
  const { pinned: wasPinned, ...base } = found ?? { pinned: undefined };
  // 手で午前／午後を選んだら固定。そうでなければ、同じ枠にとどまるときだけ固定を引き継ぐ
  const pin = (to.slot === "am" || to.slot === "pm") && (opts.pin === true || (wasPinned === true && found?.slot === to.slot));
  // 時間の枠や乗り方を変えたら「並ぶ時間帯」は外す
  const { when: oldWhen, ...rest0 } = base as PlanItem;
  const keepWhen = oldWhen !== undefined && found?.slot === to.slot && (to.method === "standby" || to.method === "singleRider") ? { when: oldWhen } : {};
  const item: PlanItem = { ...rest0, rideId, slot: to.slot, method: to.method, ...keepWhen, ...(pin ? { pinned: true as const } : {}) };
  const excluded = (plan.excluded ?? []).filter((e) => e.rideId !== rideId);
  return { ...withExcluded(plan, excluded), days: days.map((d) => (d.date === to.date ? { ...d, items: sortItems([...d.items, item]) } : d)) };
}

/** 図鑑から「作戦に入れる」: 選んだ日・時間・乗り方に入れ、手で入れた印を付ける（すでに入っていれば移す） */
export function addForced(plan: Plan, rideId: string, to: { date: string; slot: Slot; method: Method }): Plan {
  const moved = moveItem(plan, rideId, to);
  return { ...moved, days: moved.days.map((d) => (d.date === to.date ? { ...d, items: d.items.map((i) => (i.rideId === rideId ? { ...i, forced: true as const } : i)) } : d)) };
}

/** 作戦を組み直した後に、前の作戦で手で入れたもの（forced）を同じ日・時間・乗り方に戻す（組み直しで消さない） */
/** 保険の Single Pass（朝イチで乗るものを、念のため買う）を入れる／外す。キーは "日付:rideId" */
export function setInsureSingle(plan: Plan, key: string, on: boolean): Plan {
  const cur = new Set(plan.insureSingle ?? []);
  if (on) cur.add(key);
  else cur.delete(key);
  const { insureSingle: _old, ...rest } = plan;
  return cur.size > 0 ? { ...rest, insureSingle: [...cur] } : rest;
}

/** メモの長さの上限（文字） */
export const MEMO_MAX = 1000;

/** その日のその予定のメモを書く（空なら消す） */
export const setItemMemo = (plan: Plan, date: string, rideId: string, memo: string): Plan => ({
  ...plan,
  days: plan.days.map((d) =>
    d.date !== date
      ? d
      : {
          ...d,
          items: d.items.map((i) => {
            if (i.rideId !== rideId) return i;
            const { memo: _old, ...rest } = i;
            const text = memo.trim() === "" ? "" : memo.slice(0, MEMO_MAX);
            return text ? { ...rest, memo: text } : rest;
          }),
        },
  ),
});

/**
 * 作戦全体を組み直した後に、前の作戦のメモを同じ予定に戻す（日が変わっていても、その予定に付けて動かす）。
 * 組み直しで入らなくなった予定のメモは「外したもの」に残す
 */
export function keepMemos(prev: Plan, next: Plan): Plan {
  const memos = new Map(prev.days.flatMap((d) => d.items.flatMap((i) => (i.memo ? [[i.rideId, i.memo] as const] : []))));
  if (memos.size === 0) return next;
  const placed = new Set<string>();
  const days = next.days.map((d) => ({
    ...d,
    items: d.items.map((i) => {
      const m = memos.get(i.rideId);
      if (!m || placed.has(i.rideId)) return i;
      placed.add(i.rideId);
      return { ...i, memo: m };
    }),
  }));
  return { ...next, days };
}

export function keepForced(prev: Plan, next: Plan): Plan {
  let out = next;
  for (const d of prev.days) {
    for (const it of d.items) {
      if (!it.forced || !out.days.some((x) => x.date === d.date)) continue;
      out = moveItem(out, it.rideId, { date: d.date, slot: it.slot, method: it.method });
      out = {
        ...out,
        days: out.days.map((x) =>
          x.date === d.date ? { ...x, items: x.items.map((i) => (i.rideId === it.rideId ? { ...i, ...it } : i)) } : x,
        ),
      };
    }
  }
  return out;
}

/** その日の休憩を選ぶ */
export const setDayRest = (plan: Plan, date: string, rest: RestSetting): Plan => ({ ...plan, days: plan.days.map((d) => (d.date === date ? { ...d, rest } : d)) });

/** 作戦の日ごとの休憩（組み直すときに日付ごとに引き継ぐ） */
/**
 * 朝イチ（開園前入園）に乗るものを決める: そのパークの朝イチとして覚え（組み直しても使う）、その日の朝イチにする。
 * すでに別の朝イチがあれば、そのまま2本になる（🔴でどちらにするか選ぶ）
 */
export function setEarlyPick(plan: Plan, date: string, rideId: string, park: ParkId): Plan {
  const moved = moveItem(plan, rideId, { date, slot: "early", method: "early" });
  return { ...moved, earlyPick: { ...(plan.earlyPick ?? {}), [park]: rideId } };
}

/** 朝イチが2本以上の日に、どれを朝イチにするか選ぶ: 選んだもの以外は午前に回す（並ぶ。乗り方はその後の「この日を組み直す」で決め直す） */
export function chooseEarly(plan: Plan, date: string, rideId: string, park: ParkId): Plan {
  return {
    ...plan,
    earlyPick: { ...(plan.earlyPick ?? {}), [park]: rideId },
    days: plan.days.map((d) =>
      d.date !== date
        ? d
        : {
            ...d,
            items: d.items.map((i) => {
              if (i.rideId === rideId) return { ...i, slot: "early" as const, method: "early" as const };
              if (i.method !== "early" && i.slot !== "early") return i;
              const { pinned: _p, when: _w, ...x } = i;
              return { ...x, slot: "am" as const, method: "standby" as const };
            }),
          },
    ),
  };
}

/** Multi Pass を使う日（日付 → true）。組み直しても日付ごとに残す */
export const multiPassByDate = (plan: Plan): Record<string, true> => Object.fromEntries(plan.days.flatMap((d) => (d.multiPass ? [[d.date, true as const]] : [])));

/**
 * その日に Multi Pass を使うかを決める。予定の乗り方もその場で替える。
 * - 使わない: Multi Pass の予定 → 1人乗り専用の列（あれば）か、並ぶ
 * - 使う: 並ぶ予定の Multi Pass 対象を、上から順に事前予約（3本まで・人気グループは1日1本）→ 使った後の追加予約に
 */
export function setDayMultiPass(plan: Plan, date: string, on: boolean, rideById: (id: string) => Ride | undefined): Plan {
  return {
    ...plan,
    days: plan.days.map((d) => {
      if (d.date !== date) return d;
      const { multiPass: _old, ...base } = d;
      if (!on) return { ...base, items: d.items.map((i) => (i.method === "multi" || i.method === "multiExtra" ? { ...i, method: rideById(i.rideId)?.singleRider ? ("singleRider" as const) : ("standby" as const) } : i)) };
      const tier1 = (r: Ride | undefined): boolean => r?.multiPassTier === 1 && r.park !== "AK";
      let pre = d.items.filter((i) => i.method === "multi").length;
      let t1 = d.items.filter((i) => i.method === "multi" && tier1(rideById(i.rideId))).length;
      const items = d.items.map((i): PlanItem => {
        const r = rideById(i.rideId);
        if (!r || r.lightningLane !== "multi" || (i.method !== "standby" && i.method !== "singleRider")) return i;
        if (pre < MULTI_PREBOOK && (!tier1(r) || t1 === 0)) {
          pre += 1;
          if (tier1(r)) t1 += 1;
          const { when: _w, ...x } = i;
          return { ...x, method: "multi" };
        }
        if (i.method === "singleRider") return i;
        const { when: _w, ...x } = i;
        return { ...x, method: "multiExtra" };
      });
      return { ...base, items, multiPass: true };
    }),
  };
}

/** すべての日をまとめて Multi Pass を使う／使わないにする */
export const setAllMultiPass = (plan: Plan, on: boolean, rideById: (id: string) => Ride | undefined): Plan =>
  plan.days.reduce((p, d) => setDayMultiPass(p, d.date, on, rideById), plan);

export const restByDate = (plan: Plan): Record<string, RestSetting> => Object.fromEntries(plan.days.flatMap((d) => (d.rest ? [[d.date, d.rest]] : [])));

/**
 * 1日の中で予定を好きな位置へ動かす（to = 動かした後の並びでの位置）。
 * 時間の枠は前の予定に合わせる（先頭なら次の予定に合わせる）ので、枠の順番（朝イチ→…→夜）は崩れない。
 * 朝イチの予定を朝イチ以外の位置へ動かしたら「ふつうに並ぶ」にする（開園前入園は朝いちばんだけ）
 */
export function reorderDay(day: DayPlan, rideId: string, to: number): DayPlan {
  const from = day.items.findIndex((i) => i.rideId === rideId);
  if (from < 0) return day;
  const rest = day.items.filter((i) => i.rideId !== rideId);
  const at = Math.max(0, Math.min(to, rest.length));
  const prev = rest[at - 1];
  const next = rest[at];
  const cur = day.items[from]!;
  // 食事は動かしても朝食・昼食・夕食の区別を変えない（前の予定の枠に合わせると、昼食が「朝食」扱いになってしまう）
  // 食事以外は前の予定の枠に合わせる。ただし朝イチ（開園前入園）の後は「午前」、昼食の後は「午後」、夕食の後は「夜」
  // 先頭に置いたときは次の予定の枠に合わせる（次が昼食なら「午前」、夕食なら「午後」）
  const after: Partial<Record<Slot, Slot>> = { early: "am", lunch: "pm", dinner: "night" };
  const before: Partial<Record<Slot, Slot>> = { lunch: "am", dinner: "pm" };
  const slot: Slot =
    cur.method === "meal"
      ? cur.slot
      : prev
        ? prev.slot === "early" && cur.method === "early"
          ? "early"
          : (after[prev.slot] ?? prev.slot)
        : next
          ? (before[next.slot] ?? next.slot)
          : cur.slot;
  const { pinned: _p, when: _w, ...base } = cur;
  const moved: PlanItem = { ...base, slot, ...(cur.method === "early" && slot !== "early" ? { method: "standby" as const } : {}) };
  const items = [...rest.slice(0, at), moved, ...rest.slice(at)];
  return { ...day, items, manualOrder: true };
}

/** 並べ替えを作戦に当てる */
export const reorderItem = (plan: Plan, date: string, rideId: string, to: number): Plan => ({
  ...plan,
  days: plan.days.map((d) => (d.date === date ? reorderDay(d, rideId, to) : d)),
});

/** 手で並べた日を、自動の並び（近い順）に戻す */
export const autoOrder = (plan: Plan, date: string): Plan => ({
  ...plan,
  days: plan.days.map((d) => {
    if (d.date !== date) return d;
    const { manualOrder: _m, ...rest } = d;
    return rest;
  }),
});

/** お土産を見る時間として選べる分（プルダウン） */
export const SHOP_OPTIONS = [5, 10, 15, 20, 25, 30] as const;
const isShop = (v: unknown): v is number => typeof v === "number" && (SHOP_OPTIONS as readonly number[]).includes(v);

/** その日のその予定の後に、お土産を見る時間を決める（0 で なし） */
export const setShop = (plan: Plan, date: string, rideId: string, minutes: number): Plan => ({
  ...plan,
  days: plan.days.map((d) =>
    d.date !== date
      ? d
      : {
          ...d,
          items: d.items.map((i) => {
            if (i.rideId !== rideId) return i;
            const { shop: _old, ...rest } = i;
            return isShop(minutes) ? { ...rest, shop: minutes } : rest;
          }),
        },
  ),
});

/** 予定の後の余裕として選べる分（プルダウン。5〜120分の5分刻み） */
export const BUFFER_OPTIONS: readonly number[] = Array.from({ length: 24 }, (_, i) => (i + 1) * 5);
export const DEFAULT_BUFFER = 15;
const isBuffer = (v: unknown): v is number => typeof v === "number" && BUFFER_OPTIONS.includes(v);

/** その日のその予定の後の余裕を決める（既定の15分なら記録しない） */
export const setBuffer = (plan: Plan, date: string, rideId: string, minutes: number): Plan => ({
  ...plan,
  days: plan.days.map((d) => (d.date !== date ? d : { ...d, items: d.items.map((i) => (i.rideId === rideId ? withBuffer(i, minutes) : i)) })),
});

/** すべての予定の後の余裕を、まとめて同じ分にする */
export const setBufferAll = (plan: Plan, minutes: number): Plan => ({
  ...plan,
  days: plan.days.map((d) => ({ ...d, items: d.items.map((i) => withBuffer(i, minutes)) })),
});

const withBuffer = (i: PlanItem, minutes: number): PlanItem => {
  const { buffer: _old, ...rest } = i;
  return isBuffer(minutes) && minutes !== DEFAULT_BUFFER ? { ...rest, buffer: minutes } : rest;
};

const isHm = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** その日のその予定を始める時刻を手で決める（null で自動の時刻に戻す） */
export const setItemAt = (plan: Plan, date: string, rideId: string, at: string | null): Plan => ({
  ...plan,
  days: plan.days.map((d) =>
    d.date !== date
      ? d
      : {
          ...d,
          items: d.items.map((i) => {
            if (i.rideId !== rideId) return i;
            const { startAt: _old, ...rest } = i;
            return at !== null && isHm(at) ? { ...rest, startAt: at } : rest;
          }),
        },
  ),
});

/** 手で決めた午前／午後の固定を外す（自動の「近い順」に任せる） */
export const unpinItem = (plan: Plan, rideId: string): Plan => ({
  ...plan,
  days: plan.days.map((d) => ({ ...d, items: d.items.map((i) => (i.rideId === rideId && i.pinned ? (({ pinned: _p, ...rest }) => rest)(i) : i)) })),
});

export const withKept = (plan: Plan, kept: string[]): Plan => {
  const { keptLow: _old, ...rest } = plan;
  return kept.length > 0 ? { ...rest, keptLow: kept } : rest;
};

const withExcluded = (plan: Plan, excluded: ExcludedItem[]): Plan => {
  const { excluded: _old, ...rest } = plan;
  return excluded.length > 0 ? { ...rest, excluded } : rest;
};

/** まとめて外す（外したものは「外したもの」に記録し、あとで元の日・時間に戻せる） */
export function removeItems(plan: Plan, rideIds: ReadonlySet<string>, date?: string, by: PersonId | null = null): Plan {
  const at = Date.now();
  const removed: ExcludedItem[] = [];
  const days = plan.days.map((d) => {
    if (date && d.date !== date) return d;
    const hit = d.items.filter((i) => rideIds.has(i.rideId));
    removed.push(...hit.map((i) => ({ ...i, date: d.date, by, at })));
    return hit.length > 0 ? { ...d, items: d.items.filter((i) => !rideIds.has(i.rideId)) } : d;
  });
  const keep = (plan.excluded ?? []).filter((e) => !removed.some((r) => r.rideId === e.rideId));
  return withKept({ ...withExcluded(plan, [...keep, ...removed]), days }, (plan.keptLow ?? []).filter((id) => !rideIds.has(id)));
}

export const removeItem = (plan: Plan, rideId: string, by: PersonId | null = null): Plan => removeItems(plan, new Set([rideId]), undefined, by);

/**
 * 外したものを元の日・時間・乗り方に戻す。作り直しなどで元の日のパークが変わっていたら、
 * そのアトラクションのパークの日に戻す（なければ元の日）
 */
export function restoreItem(plan: Plan, rideId: string, parkOf?: (id: string) => ParkId | undefined): Plan {
  const ex = (plan.excluded ?? []).find((e) => e.rideId === rideId);
  if (!ex) return plan;
  const park = parkOf?.(rideId);
  const fits = (d: DayPlan): boolean => !park || d.morningPark === park || d.eveningPark === park;
  const original = plan.days.find((d) => d.date === ex.date);
  const target = (original && fits(original) ? original : plan.days.find(fits)) ?? original ?? plan.days[0];
  const rest = (plan.excluded ?? []).filter((e) => e.rideId !== rideId);
  if (!target) return withExcluded(plan, rest);
  const item: PlanItem = { rideId, slot: target.date === ex.date || ex.method === "meal" || ex.method === "show" ? ex.slot : "am", method: ex.method, ...(ex.suggested ? { suggested: true } : {}), ...(ex.memo ? { memo: ex.memo } : {}) };
  return {
    ...withExcluded(plan, rest),
    days: plan.days.map((d) => (d.date === target.date ? { ...d, items: sortItems([...d.items.filter((i) => i.rideId !== rideId), item]) } : d)),
  };
}

export const setDayParks = (plan: Plan, date: string, parks: { morningPark: ParkId; eveningPark: ParkId }): Plan => ({
  ...plan,
  days: plan.days.map((d) => (d.date === date ? { ...d, ...parks } : d)),
});

/** その日に Multi Pass を買う必要があるか */
export const needsMultiPass = (d: DayPlan): boolean => d.items.some((i) => i.method === "multi" || i.method === "multiExtra");

const SLOTS = new Set<string>(SLOT_ORDER);
const METHODS = new Set<string>(["early", "single", "multi", "multiExtra", "singleRider", "standby", "show", "meal"]);
const PARKS = new Set<string>(PARK_IDS);
const isPark = (v: unknown): v is ParkId => typeof v === "string" && PARKS.has(v);

/** 保存データを読み直す（壊れた項目は捨てる） */
export function parsePlan(data: unknown): Plan {
  if (typeof data !== "object" || data === null) return emptyPlan();
  const d = data as Record<string, unknown>;
  const days = Array.isArray(d.days)
    ? d.days.flatMap((x: unknown): DayPlan[] => {
        if (typeof x !== "object" || x === null) return [];
        const day = x as Record<string, unknown>;
        if (typeof day.date !== "string" || !isPark(day.morningPark) || !isPark(day.eveningPark)) return [];
        const items = Array.isArray(day.items)
          ? day.items.flatMap((y: unknown): PlanItem[] => {
              if (typeof y !== "object" || y === null) return [];
              const it = y as Record<string, unknown>;
              if (typeof it.rideId !== "string" || typeof it.slot !== "string" || !SLOTS.has(it.slot) || typeof it.method !== "string" || !METHODS.has(it.method)) return [];
              return [
                {
                  rideId: it.rideId,
                  slot: it.slot as Slot,
                  method: it.method as Method,
                  ...(it.suggested === true ? { suggested: true } : {}),
                  ...(it.pinned === true ? { pinned: true as const } : {}),
                  ...(isShop(it.shop) ? { shop: it.shop } : {}),
                  ...(isBuffer(it.buffer) ? { buffer: it.buffer } : {}),
                  ...(it.forced === true ? { forced: true as const } : {}),
                  ...(isHm(it.startAt) ? { startAt: it.startAt } : {}),
                  ...(it.when === "open" || it.when === "night" ? { when: it.when } : {}),
                  ...(typeof it.memo === "string" && it.memo.trim() !== "" ? { memo: it.memo.slice(0, MEMO_MAX) } : {}),
                },
              ];
            })
          : [];
        return [
          {
            date: day.date,
            morningPark: day.morningPark,
            eveningPark: day.eveningPark,
            items,
            ...(isRestSetting(day.rest) ? { rest: day.rest } : {}),
            ...(day.manualOrder === true ? { manualOrder: true as const } : {}),
            ...(day.multiPass === true ? { multiPass: true as const } : {}),
          },
        ];
      })
    : [];
  const excluded = Array.isArray(d.excluded)
    ? d.excluded.flatMap((y: unknown): ExcludedItem[] => {
        if (typeof y !== "object" || y === null) return [];
        const e = y as Record<string, unknown>;
        if (typeof e.rideId !== "string" || typeof e.date !== "string" || typeof e.slot !== "string" || !SLOTS.has(e.slot) || typeof e.method !== "string" || !METHODS.has(e.method)) return [];
        return [
          {
            rideId: e.rideId,
            date: e.date,
            slot: e.slot as Slot,
            method: e.method as Method,
            by: e.by === "toshi" || e.by === "tsuma" ? e.by : null,
            at: typeof e.at === "number" ? e.at : 0,
            ...(e.suggested === true ? { suggested: true } : {}),
            ...(typeof e.memo === "string" && e.memo.trim() !== "" ? { memo: e.memo.slice(0, MEMO_MAX) } : {}),
          },
        ];
      })
    : [];
  // 以前の形式（本命パーク1つ: focusPark）も読める
  const focusParks: ParkId[] = Array.isArray(d.focusParks) ? d.focusParks.filter(isPark).filter((p: ParkId, k: number, a: ParkId[]) => a.indexOf(p) === k) : isPark(d.focusPark) ? [d.focusPark] : [];
  return {
    days,
    ...(excluded.length > 0 ? { excluded } : {}),
    ...(focusParks.length > 0 ? { focusParks } : {}),
    ...(d.dropLow === true ? { dropLow: true as const } : {}),
    ...(() => {
      const raw = typeof d.fixedParks === "object" && d.fixedParks !== null ? (d.fixedParks as Record<string, unknown>) : {};
      const fp: FixedParks = {};
      for (const [k, v] of Object.entries(raw)) if (/^\d{4}-\d{2}-\d{2}$/.test(k) && isPark(v)) fp[k] = v;
      return Object.keys(fp).length > 0 ? { fixedParks: fp } : {};
    })(),
    ...(() => {
      const raw = typeof d.earlyPick === "object" && d.earlyPick !== null ? (d.earlyPick as Record<string, unknown>) : {};
      const ep: EarlyPick = {};
      for (const [k, v] of Object.entries(raw)) if (isPark(k) && typeof v === "string") ep[k] = v;
      return Object.keys(ep).length > 0 ? { earlyPick: ep } : {};
    })(),
    ...(() => {
      const raw = typeof d.prices === "object" && d.prices !== null ? (d.prices as Record<string, unknown>) : {};
      const nums = (v: unknown): Record<string, number> => {
        const out: Record<string, number> = {};
        if (typeof v === "object" && v !== null) for (const [k, x] of Object.entries(v)) if (typeof x === "number" && x > 0 && x < 1000) out[k] = x;
        return out;
      };
      const multi = nums(raw.multi);
      const single = nums(raw.single);
      const prices: PassPrices = { ...(Object.keys(multi).length > 0 ? { multi } : {}), ...(Object.keys(single).length > 0 ? { single } : {}) };
      return Object.keys(prices).length > 0 ? { prices } : {};
    })(),
    ...(typeof d.valuePerHour === "number" && d.valuePerHour > 0 && d.valuePerHour < 10000 ? { valuePerHour: d.valuePerHour } : {}),
    ...(Array.isArray(d.insureSingle) && d.insureSingle.some((x: unknown) => typeof x === "string") ? { insureSingle: d.insureSingle.filter((x: unknown): x is string => typeof x === "string") } : {}),
    ...(Array.isArray(d.skipSingle) && d.skipSingle.some((x: unknown) => typeof x === "string") ? { skipSingle: d.skipSingle.filter((x: unknown): x is string => typeof x === "string") } : {}),
    ...(Array.isArray(d.keptLow) && d.keptLow.some((x: unknown) => typeof x === "string") ? { keptLow: d.keptLow.filter((x: unknown): x is string => typeof x === "string") } : {}),
    updatedBy: d.updatedBy === "toshi" || d.updatedBy === "tsuma" ? d.updatedBy : null,
    updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : null,
  };
}
