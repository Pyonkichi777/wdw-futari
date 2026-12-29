import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, useCallback } from "react";
import { LL_LONG, LL_SHORT, LL_VERIFIED_AT, llKind, llLabel, llMark, type LlKind } from "../lib/lightningLane";
import { llStatus } from "../lib/llLive";
import { eeStatus } from "../lib/eeLive";
/** rides.ts の開園前入園の対象を最後に公式で確認した日（ee.json がまだ読めないとき） */
const EE_VERIFIED_AT = "2026-12-29";
import { LlStatusNote } from "./LlStatusNote";
import { TripBox } from "./TripBox";
import { StrategyPanel } from "./StrategyPanel";
import { SALES_TAX, applyStrategies } from "../lib/strategies";
import { closeOf, closeText, closingIssues } from "../lib/closing";
import { newDaySaveId, restoreDay, type DaySave } from "../lib/daySaves";
import { rideRanks } from "../lib/popularity";
import { RIDES } from "../data/rides";
import { DAY_LIMIT_MINUTES, TRANSPORT_LABEL, dayTimeline, hoursText, travel } from "../lib/timing";
import { MULTI_PASS_PRICE_EXAMPLE } from "../lib/passCompare";
import { SINGLE_PASS_PRICE_EXAMPLE, passAdvice, type PassAdvice, applyPassAdvice, multiValue, passTotals, setPassPrice, singleKey, singleValues, valuePerHourOf, type PassValue, type Verdict } from "../lib/passValue";
import type { Fix } from "../lib/planFixes";
import { WhereNow, todayInOrlando } from "./WhereNow";
import { REST_AWAY_OPTIONS, REST_FROM_OPTIONS, SHORT_STAY_MINUTES, canRestIndoor, restLabel, restOf, withTiming, type RestSetting } from "../lib/rest";
import { PARKS, parkName } from "../data/parks";
import { rideById } from "../data/rides";
import { ITINERARY, TRIP } from "../data/trip";
import { ScheduleHero } from "./ScheduleHero";
import { nextAction, type NextAction } from "../lib/nextAction";
import {
  unpinItem,
  setShop,
  SHOP_OPTIONS,
  setBuffer,
  setItemAt,
  setItemMemo,
  setInsureSingle,
  keepMemos,
  setBufferAll,
  BUFFER_OPTIONS,
  DEFAULT_BUFFER,
  METHOD_LABEL,
  SLOT_LABEL,
  SLOT_ORDER,
  buildPlan,
  moveItem,
  keepForced,
  setDayRest,
  restByDate,
  multiPassByDate,
  setDayMultiPass,
  setEarlyPick,
  setAllMultiPass,
  reorderDay,
  reorderItem,
  autoOrder,
  needsMultiPass,
  removeItem,
  removeItems,
  restoreItem,
  setDayParks,
  unplaced,
  parkOrderFor,
  withKept,
  type DayPlan,
  type FixedParks,
  type Method,
  type Plan,
  type PlanItem,
  type Slot,
  WHEN_LABEL,
} from "../lib/plan";
import { checkPlan, fixAllReds, type PlanWarning } from "../lib/planChecks";
import { clock, dayTimes, timeHints, type FixedTimes, type TimeHint } from "../lib/bookTimes";
import type { HoursFeed } from "../lib/hours";
import { newSnapshotId, type PlanSnapshot } from "../lib/snapshots";
import { SnapshotPanel } from "./SnapshotPanel";
import { PlanTextPanel } from "./PlanTextPanel";
import { CROWD_ICON, CROWD_LABEL, CROWD_SOURCE, crowdInfo, type CrowdFeed } from "../lib/crowd";
import { applyFix, excludeAllLow, skipUnplaced } from "../lib/planFixes";
import { optimizePlan, routeDay, rebuildDay } from "../lib/route";
import { bookingSteps, daysUntil, isHardToBook } from "../lib/reservations";
import { voteLabel, type AllVotes } from "../lib/consensus";
import { fixedTimesFor, type Checks } from "../lib/checks";
import { dayAdvice } from "../lib/dayAdvice";
import { ParkMap } from "./ParkMap";
import { isLowPriority, isVetoed } from "../lib/priority";
import { NECESSITY_LABEL, necessityOf, type Necessity } from "../lib/necessity";
import type { Consensus, ParkId, PersonId, Rank, Ride } from "../types";
import { SLOT_LABEL as SLOT_NAMES } from "../lib/plan";

interface Props {
  me: PersonId;
  consensus: Consensus;
  plan: Plan;
  /** 最新の作戦に変更を当てて保存する（2人の同時操作でも相手の変更を消さない） */
  onUpdate: (change: (p: Plan) => Plan) => void;
  /** 自分の変更がまだ相手に届いていない（電波待ち） */
  pending: boolean;
  votes: AllVotes;
  checks: Checks;
  onCheck: (id: string, done: boolean) => void;
  /** 取れた予約の時刻を入れる（"HH:MM"、null で消す） */
  onGotTime: (id: string, rideId: string, hm: string | null) => void;
  /** 図鑑でそのアトラクション・店を見る（anchor = 戻ってきたときに表示する場所） */
  onZukan: (rideId: string, anchor: string) => void;
  /** 混雑予想サイトから取り込んだ値（まだ無ければ null） */
  crowd: CrowdFeed | null;
  /** 公式の営業時間（まだ公開されていなければ null） */
  hours: HoursFeed | null;
  /** 作戦の保存（2人それぞれ。合計10件まで） */
  snapshots: readonly PlanSnapshot[];
  onSaveSnapshot: (snap: PlanSnapshot, replaceOldestOwn: boolean) => Promise<void>;
  onDeleteSnapshot: (id: string) => Promise<void>;
  /** 1日（そのパーク）ごとの保存 */
  daySaves: readonly DaySave[];
  onSaveDay: (item: DaySave) => Promise<void>;
  onDeleteDaySave: (id: string) => Promise<void>;
}

const parkDayLabels = ITINERARY.filter((d) => d.park).map((d) => d.date);
const dayLabel = (iso: string): string => parkDayLabels[TRIP.parkDays.indexOf(iso as (typeof TRIP.parkDays)[number])] ?? iso;

/** その項目で選べる乗り方 */
export function methodsFor(r: Ride, multiPass = true): Method[] {
  if (r.kind === "dining") return ["meal"];
  if (r.kind === "show" || r.kind === "parade" || r.kind === "night") return ["show"];
  if (r.kind !== "ride") return ["standby"];
  const out: Method[] = [];
  if (r.earlyEntry) out.push("early");
  if (r.lightningLane === "single") out.push("single");
  // Multi Pass を使わない日は選べない
  if (r.lightningLane === "multi" && multiPass) out.push("multi", "multiExtra");
  if (r.singleRider) out.push("singleRider");
  out.push("standby");
  return out;
}

/** A5 日割り作戦ボード＋自動チェック＋A7 時短パス段取り表 */
export function PlanScreen({ me, consensus, plan: stored, onUpdate, pending, votes, checks, onCheck, onGotTime, onZukan, crowd, hours, snapshots, onSaveSnapshot, onDeleteSnapshot, daySaves, onSaveDay, onDeleteDaySave }: Props) {
  const [editing, setEditing] = useState<string | null>(null);
  const [here, setHere] = useState<ParkId | "HOTEL" | null>(null);
  const [leftOpen, setLeftOpen] = useState(false);
  // 作戦タブの中の切り替え（日程／予約／調整）と、日程で見ている日。端末ごとに覚える
  const [view, setViewState] = useState<PlanView>(readView);
  const [selDate, setSelDateState] = useState<string | null>(() => readStored(DAY_KEY));
  // 「旅の全体と次にやること」を開いているか（初めは閉じる。開け閉めを覚える）
  const [overviewOpen, setOverviewOpen] = useState(() => readStored(OVERVIEW_KEY) === "1");
  const setView = (v: PlanView): void => {
    setViewState(v);
    writeStored(VIEW_KEY, v);
  };
  const setSelDate = (d: string): void => {
    setSelDateState(d);
    writeStored(DAY_KEY, d);
  };
  const today = todayInOrlando();
  // どちらか1人でも「乗らない」と答えたものは、作戦に入れない（前に作った作戦からも外して表示・保存する）
  const vetoed = (id: string): boolean => isVetoed(votes, id);
  const items = useMemo(() => consensus.items.filter((c) => !isVetoed(votes, c.rideId)), [consensus, votes]);
  // 図鑑から手で入れたもの（forced）は、片方が「乗らない」でも外さない
  const dropVetoed = (p: Plan): Plan => ({ ...p, days: p.days.map((d) => ({ ...d, items: d.items.filter((i) => i.forced || !vetoed(i.rideId)) })) });
  // 道順はいつも「近い順」（作った直後も、手で直した後も、前に保存した作戦も）
  const plan = useMemo(() => optimizePlan(dropVetoed(stored)), [stored, votes]);
  const save = (change: (p: Plan) => Plan): void => onUpdate((p) => ({ ...optimizePlan(dropVetoed(change(p))), updatedBy: me, updatedAt: Date.now() }));
  const rankOf = (id: string): Rank | undefined => consensus.items.find((c) => c.rideId === id)?.rank;

  if (!consensus.confirmed || consensus.items.length === 0) {
    return (
      <section>
        <h2>5日間の作戦</h2>
        <div className="empty-state">
          <p>「合意」タブで合意リストを確定すると、ここで5日間の作戦を作れます。</p>
        </div>
      </section>
    );
  }

  // 本命パークも2人で共有（作戦と一緒に保存）
  const focusParks: ParkId[] = plan.focusParks ?? (plan.days.length === 0 ? ["AK"] : []);
  /** 優先順位・混雑予想・合意リストから作戦を組み直す（外したもの・「どちらでも」の設定・予約のチェックは引き継ぐ） */
  const rebuild = (cur: Plan, fp: readonly ParkId[]): Plan => {
    // 外したものは作り直しても入れない（記録も引き継ぐ）。「どちらでも」をまとめて外した後なら、それも入れない
    const base = cur.dropLow ? excludeAllLow(cur, items, (id) => isLowPriority(votes, id), rideById, me) : cur;
    const p = buildPlan(items, rideById, TRIP.parkDays, {
      focusParks: fp,
      crowd,
      ...(base.excluded ? { excluded: base.excluded } : {}),
      ...(base.fixedParks ? { fixedParks: base.fixedParks } : {}),
      rest: restByDate(base),
      multiPass: multiPassByDate(base),
      ...(base.earlyPick ? { earlyPick: base.earlyPick } : {}),
      ...(base.skipSingle ? { skipSingle: base.skipSingle } : {}),
    });
    // 図鑑から手で入れたものは、組み直しても同じ日・時間・乗り方に戻す
    const kept = keepMemos(cur, keepForced(cur, { ...p, days: p.days.map(routeDay) }));
    return {
      ...kept,
      days: kept.days.map(routeDay),
      ...(base.dropLow ? { dropLow: true as const } : {}),
      ...(base.keptLow ? { keptLow: base.keptLow } : {}),
    };
  };
  // 優先順位を変えたら、その場で作戦全体（日割り・乗り方・時刻・事前予約）を組み直す
  const setFocusParks = (fp: ParkId[]): void =>
    save((p) => {
      if (p.days.length > 0) return rebuild(p, fp);
      const { focusParks: _old, ...rest } = p;
      return fp.length > 0 ? { ...rest, focusParks: fp } : rest;
    });
  const generate = (): void => save((cur) => rebuild(cur, focusParks));
  /** 確認してから作戦全体を組み直す（いつでも押せるボタンと、日割りがおすすめと違うときの帯で共通） */
  const confirmRebuild = (): void => {
    if (window.confirm("合意リスト・最新の混雑予想・本命パークの優先順位で、作戦全体を組み直します。手で直したところは元に戻ります（外したもの・予約のチェックは残ります）。元に戻せるよう、先に「💾 作戦の保存」で今の作戦を保存しておくと安心です。組み直しますか？")) generate();
  };
  /** 「この日はこのパーク」を2人で決める（もう一度押すと自動に戻す）。決めたら作戦全体を組み直す */
  const pickPark = (date: string, park: ParkId): void =>
    save((cur) => {
      const fixed = { ...(cur.fixedParks ?? {}) };
      if (fixed[date] === park) delete fixed[date];
      else fixed[date] = park;
      const { fixedParks: _old, ...rest } = cur;
      const next: Plan = Object.keys(fixed).length > 0 ? { ...rest, fixedParks: fixed } : rest;
      return next.days.length > 0 ? rebuild(next, focusParks) : next;
    });
  const clearFixed = (): void =>
    save((cur) => {
      const { fixedParks: _old, ...rest } = cur;
      return rest.days.length > 0 ? rebuild(rest, focusParks) : rest;
    });
  const voteText = (r: Ride): string | null => {
    const t = votes.toshi[r.id];
    const w = votes.tsuma[r.id];
    if (!t && !w) return null;
    return `Toshi: ${t ? voteLabel(r, t) : "—"} ／ 妻: ${w ? voteLabel(r, w) : "—"}`;
  };

  if (plan.days.length === 0) {
    return (
      <section>
        <h2>5日間の作戦</h2>
        <div className="empty-state">
          <p>確定した合意リストから、おすすめの5日間の作戦を自動で組みます。そのあと2人で手直しできます。</p>
          <FocusPicker value={focusParks} onChange={setFocusParks} plan={null} crowd={crowd} fixed={plan.fixedParks ?? {}} onPick={pickPark} onClearFixed={clearFixed} />
          <button className="primary wide" onClick={generate}>
            合意リストからおすすめの作戦を作る
          </button>
        </div>
      </section>
    );
  }

  const isLow = (id: string): boolean => isLowPriority(votes, id);
  const lowIds = (date?: string): Set<string> =>
    new Set(plan.days.filter((d) => !date || d.date === date).flatMap((d) => d.items.filter((i) => !i.forced).map((i) => i.rideId)).filter(isLow));
  const removeLow = (date?: string): void => {
    const ids = lowIds(date);
    if (ids.size === 0 && (date || plan.dropLow)) return;
    if (date) {
      if (window.confirm(`2人とも「どちらでも」の${ids.size}件をこの日の作戦から外します。外したものは下の「🗑 外したもの」に記録され、2人で共有されます。作り直しても戻りません（自分で戻すことはできます）。よろしいですか？`)) {
        save((p) => removeItems(p, ids, date, me));
      }
      return;
    }
    if (window.confirm(`2人とも「どちらでも」を、すべての日の作戦から外します（今入っている${ids.size}件と、どの日にも入っていないものも）。今後は作り直しても、優先順位を変えても入りません。外したものは「🗑 外したもの」に記録され、1つずつ元に戻せます。よろしいですか？`)) {
      save((p) => excludeAllLow(p, items, isLow, rideById, me));
    }
  };
  // 取れた予約の時刻に、前の予定から間に合わない（🔴）
  const lateWarnings: PlanWarning[] = plan.days.flatMap((d): PlanWarning[] => {
    const h = dayTimes(d, rideById, hours, fixedTimesFor(checks, d.date)).hints;
    const dr = dayTimes(d, rideById, hours, fixedTimesFor(checks, d.date)).rest;
    const shortRest: PlanWarning[] =
      dr && dr.mode === "hotel" && dr.stay < SHORT_STAY_MINUTES
        ? [{ level: "yellow", date: d.date, message: `${dayLabel(d.date)}: 昼の休憩でホテルにいられるのは${hoursText(dr.stay)}だけです（往復の移動に時間がかかるため）。日の見出しの「昼の休憩」で、パークを離れる時間を長くできます` }]
        : [];
    const late = d.items.flatMap((i): PlanWarning[] => {
      const x = h.get(i.rideId);
      const name = rideById(i.rideId)?.nameJa ?? i.rideId;
      if (x?.late && x.showFixed)
        return [{ level: "red" as const, date: d.date, message: `${dayLabel(d.date)}: 「${name}」は ${clock(x.at)} から（上演時刻は決まっていて動かせません）。前の予定からだと ${clock(x.arrive)} 着で間に合いません。前の予定を減らすか、昼の休憩を短くしてください` }];
      if (x?.worstLate && x.showFixed)
        return [{ level: "yellow" as const, date: d.date, message: `${dayLabel(d.date)}: 「${name}」（${clock(x.at)}から）は、前の時短パスに予約枠の最後の時刻で乗ると間に合いません。前の時短パスは枠の早めに乗る` }];
      if (x?.late && x.manual)
        return [{ level: "red" as const, date: d.date, message: `${dayLabel(d.date)}: 「${name}」を ${clock(x.at)} に決めていますが、前の予定からだと ${clock(x.arrive)} 着で間に合いません。時刻を遅くするか、前の予定を減らしてください` }];
      if (x?.worstLate && x.manual)
        return [{ level: "yellow" as const, date: d.date, message: `${dayLabel(d.date)}: 「${name}」（${clock(x.at)}に決めた時刻）は、前の時短パスに予約枠の最後の時刻で乗ると間に合いません。前の時短パスは枠の早めに乗る` }];
      if (x?.late) return [{ level: "red" as const, date: d.date, message: `${dayLabel(d.date)}: 取れた予約「${name}」（${clock(x.at)}）に、前の予定から間に合いません（移動・余裕・トイレ休憩を含めて計算）。前の予定を外すか動かしてください` }];
      if (x?.worstLate) return [{ level: "yellow" as const, date: d.date, message: `${dayLabel(d.date)}: 取れた予約「${name}」（${clock(x.at)}）は、前の時短パスに予約枠の最後の時刻で乗ると間に合いません。前の時短パスは枠の早めに乗る` }];
      return [];
    });
    // 閉園の後に始まる予定（公式の営業時間が出ていればその日の閉園で🔴、出るまでは例年の目安の閉園で🟡）
    const closing = closingIssues(d, rideById, hours, fixedTimesFor(checks, d.date)).map(
      (c): PlanWarning => ({
        level: c.close.official ? "red" : "yellow",
        date: d.date,
        message: `${dayLabel(d.date)}: 「${c.name}」は${clock(c.at)}頃からで、${parkName(c.park)}の閉園（${closeText(c.close)}）の後です。${c.close.official ? "公式の営業時間で閉園後なので、" : "閉園時刻は例年の目安。"}前の予定を減らすか、別の日に動かしてください`,
      }),
    );
    // 空きすぎ（3時間以上）と、食事なし（🟡）
    const adv = dayAdvice(d, rideById, hours, fixedTimesFor(checks, d.date));
    const advice: PlanWarning[] = [
      ...adv.idle.map((x): PlanWarning => ({
        level: "yellow",
        date: d.date,
        message: `${dayLabel(d.date)}: ${clock(x.from)}〜${clock(x.to)} に約${hoursText(x.to - x.from).replace("約", "")}の空き時間があります。ホテル（ポップセンチュリー）で休むなら、${parkName(x.park)}から往復 約${x.hotelRoundTrip}分。食事やショーを入れてもよい`,
      })),
      ...(adv.noLunch ? [{ level: "yellow" as const, date: d.date, message: `${dayLabel(d.date)}: 昼の時間帯にパークにいますが、昼食が入っていません（予約なしで入れるカウンターの店も「食事」タブから選べます）` }] : []),
      ...(adv.noDinner ? [{ level: "yellow" as const, date: d.date, message: `${dayLabel(d.date)}: 夜までパークにいますが、夕食が入っていません（夜のショーの前、17:30〜18:30ごろが目安）` }] : []),
    ];
    return [...late, ...closing, ...advice, ...shortRest];
  });
  const warnings = [...lateWarnings, ...checkPlan(plan, items, rideById)];
  // 優先順位・混雑予想が変わって、今の日割りがおすすめと違うとき
  const best = parkOrderFor(items, rideById, TRIP.parkDays, {
    focusParks,
    crowd,
    ...(plan.excluded ? { excluded: plan.excluded } : {}),
    ...(plan.fixedParks ? { fixedParks: plan.fixedParks } : {}),
  });
  const stale = plan.days.slice(0, best.length).some((d, i) => d.morningPark !== best[i]) ? best : null;
  const reds = warnings.filter((w) => w.level === "red");
  const fixableReds = reds.filter((w) => w.fix).length;
  const kept = new Set(plan.keptLow ?? []);
  // 「どちらでも」をまとめて外した後は、新しく「どちらでも」になったものも作戦に出さない（次の作り直しで記録される）
  const left = unplaced(plan, items).filter((c) => !(plan.dropLow && isLow(c.rideId) && !kept.has(c.rideId)));
  const leftSA = left.filter((c) => c.rank === "S" || c.rank === "A");

  // 日程で見る日: 選んだ日 → 旅行中なら今日 → 1日目
  const sel = plan.days.find((d) => d.date === selDate) ?? plan.days.find((d) => d.date === today) ?? plan.days[0]!;
  const selIndex = plan.days.indexOf(sel);
  const redDates = new Set(reds.flatMap((w) => (w.date ? [w.date] : [])));
  // 2日以上にまたがる警告（同じ予定が2日に入っているなど）は、関係するどの日にも出す
  // 予定ごとの「買うべき時短パス」（Single Pass が買い得・Multi Pass がお得な日）
  const advice = passAdvice(plan, rideById);
  const dayWarnings = warnings.filter((w) => w.date === sel.date || (w.choices?.some((c) => c.kind === "keepOn" && c.date === sel.date) ?? false) || (!w.date && w.level === "red"));
  const rsvLeft = bookingSteps(plan, rideById, hours)
    .flatMap((st) => st.tasks)
    .filter((t) => checks[t.id] === undefined && t.kind !== "singleOptional").length;
  const yellows = warnings.length - reds.length;
  const openDay = (iso: string): void => {
    setView("days");
    setSelDate(iso);
    requestAnimationFrame(() => document.getElementById("plan-views")?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const fixOne = (w: PlanWarning, choice?: Fix): void => {
    const f = choice ?? w.fix;
    if (!f) return;
    // 朝イチを選んだら、その日を自動で組み直す（乗り方・時間の枠・並び）
    save((p) => (f.kind === "earlyPick" ? rebuildDay(applyFix(p, f), f.date, items, rideById) : applyFix(p, f)));
  };

  return (
    <section className="plan">
      {(() => {
        const action = nextAction(new Date(), plan, checks, rideById, hours);
        // 旅行中（パークの日・移動の日）は「次はこれ」をいつも見せる。出発前の「次にやること」は全体スケジュールと一緒にたたむ
        const live = action !== null && action.kind !== "booking" && action.kind !== "ready";
        const peek = action?.kind === "booking" ? `👉 ${action.title}` : action?.kind === "ready" ? "✅ 予約・購入はすべて済み" : "";
        return (
          <>
            {live && <NextCard action={action} onRsv={() => setView("rsv")} onDay={openDay} />}
            <details
              className="trip-overview"
              open={overviewOpen}
              onToggle={(e) => {
                const o = (e.currentTarget as HTMLDetailsElement).open;
                if (o !== overviewOpen) {
                  setOverviewOpen(o);
                  writeStored(OVERVIEW_KEY, o ? "1" : "0");
                }
              }}
            >
              <summary>
                <strong>🗓 旅の全体と次にやること</strong>
                {!overviewOpen && peek && <small>{peek}</small>}
              </summary>
              <ScheduleHero days={plan.days} today={today} onJump={openDay} />
              <TripBox />
              {!live && <NextCard action={action} onRsv={() => setView("rsv")} onDay={openDay} />}
            </details>
          </>
        );
      })()}
      <div className="plan-title-row">
        <h2>作戦</h2>
        <span className={pending ? "sync-dot pending" : "sync-dot ok"} title={pending ? "送信待ち（電波が戻ると自動で相手に届きます）" : "2人で同期済み"}>
          {pending ? "⏳ 送信待ち" : "☁ 同期済み"}
        </span>
        {plan.updatedBy && plan.updatedAt && (
          <small className="note">
            最終更新 {plan.updatedBy === "toshi" ? "Toshi" : "妻"} {new Date(plan.updatedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}
          </small>
        )}
      </div>

      <div className="plan-sticky">
      <nav className="plan-views" id="plan-views" role="tablist" aria-label="作戦の切り替え">
        {(
          [
            ["days", "📅 日程", reds.length > 0 ? <span className="pv-badge red">🔴{reds.length}</span> : null],
            ["rsv", "🎟 予約", rsvLeft > 0 ? <span className="pv-badge">残り{rsvLeft}</span> : <span className="pv-badge ok">✓</span>],
            ["tune", "⚙ 調整", stale ? <span className="pv-badge">🔄</span> : null],
          ] as const
        ).map(([id, label, badge]) => (
          <button key={id} role="tab" aria-selected={view === id} className={view === id ? "pv on" : "pv"} onClick={() => setView(id)}>
            {label}
            {badge}
          </button>
        ))}
      </nav>

      {view === "days" && (
          <nav className="day-tabs" aria-label="日を選ぶ">
            {plan.days.map((d) => (
              <button
                key={d.date}
                aria-pressed={d === sel}
                className={`day-tab park-${d.morningPark}${d === sel ? " on" : ""}${d.date === today ? " today" : ""}`}
                onClick={() => setSelDate(d.date)}
              >
                <strong>{shortDay(d.date)}</strong>
                <small>{PARK_SHORT[d.morningPark]}</small>
                {redDates.has(d.date) && <span className="day-red" aria-label="直すところあり">●</span>}
              </button>
            ))}
          </nav>
      )}
      </div>

      {view === "days" && (
        <>

          {/* 今いるパークは、オーランドにいる間だけ使う */}
          {today >= TRIP.checkIn && today <= TRIP.lodgeCheckOut && <WhereNow plan={plan} onHere={setHere} />}

          {stale && (
            <div className="stale-bar">
              <p>
                🔄 今の優先順位と最新の混雑予想なら、日割りは <strong>{stale.map((p, i) => `${shortDay(TRIP.parkDays[i] ?? "")} ${PARK_SHORT[p]}`).join("・")}</strong> がおすすめです（今の作戦と違います）
              </p>
              <button className="primary" onClick={confirmRebuild}>
                組み直す
              </button>
              <small>パークの日を手で変えた場合は、このままで構いません</small>
            </div>
          )}

          {leftSA.length > 0 && (
            <button
              className="left-sa-line"
              onClick={() => {
                setLeftOpen(true);
                requestAnimationFrame(() => document.getElementById("plan-left")?.scrollIntoView({ behavior: "smooth", block: "start" }));
              }}
            >
              📦 まだどの日にも入っていない{" "}
              {(["S", "A"] as const)
                .map((rk) => {
                  const n = leftSA.filter((c) => c.rank === rk).length;
                  return n > 0 ? `${rk} ${n}件` : null;
                })
                .filter(Boolean)
                .join("・")}
              <span aria-hidden="true">›</span>
            </button>
          )}

          {dayWarnings.length > 0 && <WarningList warnings={dayWarnings} onFix={fixOne} />}

          <DayCard
            key={sel.date}
            day={sel}
            rankOf={rankOf}
            voteText={voteText}
            isLow={isLow}
            lowCount={lowIds(sel.date).size}
            onRemoveLow={() => removeLow(sel.date)}
            checks={checks}
            onUnpin={(id) => save((p) => unpinItem(p, id))}
            onShop={(id, m) => save((p) => setShop(p, sel.date, id, m))}
            onBuffer={(id, m) => save((p) => setBuffer(p, sel.date, id, m))}
            onAt={(id, at) => save((p) => setItemAt(p, sel.date, id, at))}
            onMemo={(id, m) => save((p) => setItemMemo(p, sel.date, id, m))}
            editing={editing}
            here={sel.date === today ? here : null}
            onEdit={setEditing}
            onParks={(parks) =>
              // 朝のパークを変えたら「この日はこのパーク」として作戦全体を組み直す。夕方からのパーク（ホッパー）だけならその日だけ変える
              parks.morningPark !== sel.morningPark ? pickPark(sel.date, parks.morningPark) : save((p) => setDayParks(p, sel.date, parks))
            }
            onRest={(r) => save((p) => setDayRest(p, sel.date, r))}
            onReorder={(id, to) => save((p) => reorderItem(p, sel.date, id, to))}
            onAutoOrder={() => save((p) => autoOrder(p, sel.date))}
            earlyPickId={plan.earlyPick?.[sel.morningPark]}
            advice={advice}
            onEarlyPick={(id) =>
              save((p) => {
                const next = setEarlyPick(p, sel.date, id, sel.morningPark);
                // ほかに朝イチがなければ、そのまま組み直す。あれば🔴でどちらにするか選ぶ（選ぶと組み直す）
                const others = sel.items.filter((i) => i.rideId !== id && (i.method === "early" || i.slot === "early")).length;
                return others === 0 ? rebuildDay(next, sel.date, items, rideById) : next;
              })
            }
            daySaves={daySaves.filter((s) => s.park === sel.morningPark)}
            otherSaves={daySaves.filter((s) => s.park !== sel.morningPark)}
            me={me}
            onSaveDay={() => {
              const name = window.prompt(`${dayLabel(sel.date)}（${parkName(sel.morningPark)}）の作戦に名前を付けて保存します`, `${parkName(sel.morningPark)} ${new Date().toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}`);
              if (name === null) return;
              void onSaveDay({ id: newDaySaveId(), by: me, savedAt: Date.now(), name: name.trim() || parkName(sel.morningPark), park: sel.morningPark, day: sel });
            }}
            onRestoreDay={(ds, date) => {
              const target = plan.days.find((d) => d.date === date);
              if (!target) return;
              const parkNote =
                target.morningPark !== ds.park
                  ? `\n${dayLabel(date)}は今${parkName(target.morningPark)}の日ですが、${parkName(ds.park)}の日に変わります（作戦全体を組み直しても${parkName(ds.park)}のまま）。`
                  : "";
              if (!window.confirm(`「${ds.name}」を${dayLabel(date)}に戻します。${parkNote}\nこの日の今の作戦は「戻す前の自動保存」として残します。よろしいですか？`)) return;
              // 戻す前のその日を自動で残す（間違えて戻しても元に戻せる）
              void onSaveDay({ id: newDaySaveId(), by: me, savedAt: Date.now(), name: `戻す前の自動保存（${dayLabel(date)}）`, park: target.morningPark, day: target, auto: true });
              save((p) => restoreDay(p, ds, date)?.plan ?? p);
              setSelDate(date);
            }}
            onDeleteDaySave={(id) => {
              if (window.confirm("この保存を消します。よろしいですか？")) void onDeleteDaySave(id);
            }}
            onRebuildDay={() => {
              if (window.confirm(`${dayLabel(sel.date)}の予定の乗り方・時間の枠・並びを組み直します（予定は減らしません。食事・自分で決めた時刻・お土産・余裕はそのまま）。よろしいですか？`))
                save((p) => rebuildDay(p, sel.date, items, rideById));
            }}
            onMove={(id, to) => {
              // 午前／午後を手で変えたものは固定（自動の「近い順」で入れ替えない）
              const cur = sel.items.find((i) => i.rideId === id);
              save((p) => moveItem(p, id, to, { pin: cur !== undefined && cur.slot !== to.slot }));
              setEditing(null);
            }}
            onRemove={(id) => {
              save((p) => removeItem(p, id, me));
              setEditing(null);
            }}
            onZukan={onZukan}
            crowd={crowd}
            hours={hours}
            days={plan.days}
          />

          <div className="day-pager">
            {selIndex > 0 ? (
              <button className="mini" onClick={() => openDay(plan.days[selIndex - 1]!.date)}>
                ← {shortDay(plan.days[selIndex - 1]!.date)}
              </button>
            ) : (
              <span />
            )}
            {selIndex < plan.days.length - 1 && (
              <button className="mini" onClick={() => openDay(plan.days[selIndex + 1]!.date)}>
                {shortDay(plan.days[selIndex + 1]!.date)} →
              </button>
            )}
          </div>

          {left.length > 0 && (
            <details className="plan-day left-list" id="plan-left" open={leftOpen} onToggle={(e) => setLeftOpen(e.currentTarget.open)}>
              <summary>
                <strong>📦 どの日にも入っていないもの（{left.length}件）</strong>
                <span className="note">{leftOpen ? "押すと閉じます" : "押すと開きます。押して日に入れられます"}</span>
              </summary>
              <ul className="plan-items">
                {left.map((c) => {
                  const r = rideById(c.rideId);
                  if (!r) return null;
                  return (
                    <li key={c.rideId} id={`pi-left-${c.rideId}`}>
                      <ItemRow ride={r} rank={c.rank} item={null} onZukan={() => onZukan(r.id, `pi-left-${r.id}`)} onClick={() => setEditing(editing === r.id ? null : r.id)} />
                      <button
                        className="mini skip-left"
                        onClick={() => {
                          if (window.confirm(`「${r.nameJa}」を今回は見送ります。「🗑 外したもの」に記録され、作り直しても入りません。いつでも戻せます。よろしいですか？`)) save((p) => skipUnplaced(p, c, rideById, me));
                        }}
                      >
                        今回は見送る
                      </button>
                      {editing === r.id && (
                        <ItemEditor
                          ride={r}
                          days={plan.days}
                          current={null}
                          onMove={(to) => {
                            save((p) => moveItem(p, r.id, to));
                            setEditing(null);
                          }}
                        />
                      )}
                    </li>
                  );
                })}
              </ul>
            </details>
          )}
        </>
      )}

      {view === "rsv" && (
        <>
          <ReservationPanel
            plan={plan}
            checks={checks}
            onCheck={onCheck}
            onGotTime={onGotTime}
            votes={votes}
            onZukan={onZukan}
            hours={hours}
            pass={{
              onDay: (date, on) => save((p) => setDayMultiPass(p, date, on, rideById)),
              onSingle: (date, id, buy) =>
                save((p) => {
                  const skip = new Set(p.skipSingle ?? []);
                  if (buy) skip.delete(id);
                  else skip.add(id);
                  const { skipSingle: _s, ...rest } = p;
                  return rebuildDay(skip.size > 0 ? { ...rest, skipSingle: [...skip] } : rest, date, items, rideById);
                }),
              onInsure: (key, on) => save((p) => setInsureSingle(p, key, on)),
              onPrice: (kind, key, price) => save((p) => setPassPrice(p, kind, key, price)),
            }}
          />
          <LightningLaneGuide />
        </>
      )}

      {view === "tune" && (
        <>
          <TuneGroup id="build" title="🔄 作戦を組む" sub="組み直す・本命パーク・余裕・外したもの" defaultOpen>
            <div className="plan-day rebuild-all" id="plan-rebuild">
              <button className="primary" onClick={confirmRebuild}>
                🔄 作戦を組み直す
              </button>
              <Info>
                合意リストを変えたときなどに、作戦全体（日割り・乗り方・時刻・事前の予約）を自動で作り直します。手で直したところは元に戻るので、先に
                <button
                  className="linkish"
                  onClick={() => {
                    const el = document.getElementById("plan-save");
                    // 閉じた箱の中にあれば、外側から開く
                    for (let d = el?.parentElement?.closest("details") ?? null; d; d = d.parentElement?.closest("details") ?? null) d.open = true;
                    if (el instanceof HTMLDetailsElement) el.open = true;
                    el?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  💾 作戦の保存
                </button>
                をしておくと戻せます。1つずつ入れたいときは「📅 日程」の「📦 まだどの日にも入っていない」から入れられます。
              </Info>
            </div>
            <details className="plan-day focus-panel" id="plan-focus">
              <summary>
                <strong>⭐ 本命パークの優先順位と混雑予想</strong>
                <span className="note">{focusParks.length > 0 ? focusParks.map((p, i) => `${i + 1}.${PARK_SHORT[p]}`).join(" ") : "未設定"}</span>
              </summary>
              <FocusPicker value={focusParks} onChange={setFocusParks} plan={plan} crowd={crowd} fixed={plan.fixedParks ?? {}} onPick={pickPark} onClearFixed={clearFixed} />
              <Info>優先順位を変えると、その場で作戦全体（日割り・乗り方・時刻・事前の予約）を組み直し、2人で共有します。手で直したところは元に戻ります（外したもの・予約のチェックは残ります）。</Info>
            </details>
            <div className="plan-day buffer-all">
              <label>
                ⏳ 予定と予定の間の余裕を、すべての予定でまとめて
                <select
                  value=""
                  onChange={(e) => {
                    const m = Number(e.target.value);
                    if (m && window.confirm(`すべての予定の後の余裕を${m}分にします（予定ごとに変えたものも上書き）。よろしいですか？`)) save((p) => setBufferAll(p, m));
                  }}
                >
                  <option value="">選ぶ…</option>
                  {BUFFER_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}分
                    </option>
                  ))}
                </select>
              </label>
              <Info>予定を押して出る板で、1つずつ変えることもできます（5〜120分）。15分以上にすると、そこでトイレ・休憩もとれるとみなします。</Info>
            </div>
            {lowIds().size > 0 && (
              <div className="low-bar">
                <span>
                  💤 2人とも「どちらでも」が <strong>{lowIds().size}件</strong> 入っています（優先度低）
                </span>
                <button className="mini" onClick={() => removeLow()}>
                  全部の日からまとめて外す
                </button>
              </div>
            )}
            {plan.dropLow && (
              <div className="low-bar off">
                <span>💤 「2人ともどちらでも」は外したままにする設定です（作り直しても、優先順位を変えても入りません）。戻したいものは「🗑 外したもの」から1つずつ戻せます</span>
              </div>
            )}
            <ExcludedList plan={plan} rankOf={rankOf} onRestore={(ids) =>
                save((p) => {
                  const restored = ids.reduce((acc, id) => restoreItem(acc, id, (x) => rideById(x)?.park), p);
                  // 自分で戻した「どちらでも」は、作り直しても外さない
                  const back = ids.filter(isLow);
                  return back.length > 0 ? withKept(restored, [...new Set([...(restored.keptLow ?? []), ...back])]) : restored;
                })
              } />
          </TuneGroup>
          <TuneGroup id="pass" title="🎟 時短パス" sub="回り方の案と見積もり・Multi Pass・Single Pass の損得と値段">
            <StrategyPanel
              plan={plan}
              consensus={items}
              onApply={(picks, label) => {
                if (!window.confirm(`「${label}」を作戦に当てます（並び順はそのまま。乗り方・足す・外すだけ）。今の作戦は「💾 保存」に自動で残します。よろしいですか？`)) return;
                // 当てる前の作戦を自動で保存（いっぱいなら自分のいちばん古い保存と入れ替える）
                void onSaveSnapshot({ id: newSnapshotId(), by: me, savedAt: Date.now(), name: `案を当てる前（自動）`, plan: { ...plan, updatedBy: me, updatedAt: Date.now() } }, true).catch(() => undefined);
                save((p) => applyStrategies(p, picks, me));
              }}
            />
            <PassPanel
              plan={plan}
              onDay={(date, on) => save((p) => setDayMultiPass(p, date, on, rideById))}
              onAll={(on) => {
                if (window.confirm(on ? "すべての日で Multi Pass を使うようにします。並ぶ予定の一部が Multi Pass に替わります。よろしいですか？" : "すべての日で Multi Pass を使わないようにします。Multi Pass の予定は、1人乗り専用の列か並ぶに替わります。よろしいですか？"))
                  save((p) => setAllMultiPass(p, on, rideById));
              }}
              onSingle={(date, id, buy) =>
                save((p) => {
                  const skip = new Set(p.skipSingle ?? []);
                  if (buy) skip.delete(id);
                  else skip.add(id);
                  const { skipSingle: _s, ...rest } = p;
                  return rebuildDay(skip.size > 0 ? { ...rest, skipSingle: [...skip] } : rest, date, items, rideById);
                })
              }
              onPrice={(kind, key, price) => save((p) => setPassPrice(p, kind, key, price))}
              onValuePerHour={(v) => save((p) => ({ ...p, valuePerHour: v }))}
              onAdvice={() => {
                if (window.confirm("損得の判定どおりに、Multi Pass を使う日と Single Pass を買う乗り物を決め、すべての日を組み直します（予定は減らしません）。よろしいですか？")) save((p) => applyPassAdvice(p, items, rideById));
              }}
            />
          </TuneGroup>
          <TuneGroup id="save" title="💾 保存" sub="5日分の作戦の保存（1日ごとの保存は「📅 日程」の「⚙ この日の設定」から）">
            <SnapshotPanel
              me={me}
              list={snapshots}
              plan={plan}
              onSave={(name, replace) => onSaveSnapshot({ id: newSnapshotId(), by: me, savedAt: Date.now(), name, plan: { ...plan, updatedBy: me, updatedAt: Date.now() } }, replace)}
              onDelete={onDeleteSnapshot}
              onRestore={(snap) => save(() => snap.plan)}
            />
          </TuneGroup>
          <TuneGroup id="share" title="📤 共有" sub="作戦を文字で控える（電波がないとき用）">
            <PlanTextPanel plan={plan} checks={checks} hours={hours} />
          </TuneGroup>
          <details id="plan-check" className={reds.length > 0 ? "plan-check bad" : "plan-check ok"}>
            <summary className="plan-check-title">
              {reds.length > 0 ? `🔴 直すところが${reds.length}件あります` : "✅ 自動チェックで見つかった🔴はありません（時刻は目安。営業時間・上演時刻の確定はまだ）"}
              {yellows > 0 && `　🟡 注意 ${yellows}件`}
            </summary>
            <WarningList warnings={warnings} onFix={fixOne} bare />
            {fixableReds > 1 && (
              <button className="mini fix-all" onClick={() => save((p) => fixAllReds(p, items, rideById))}>
                💡 おすすめどおりに🔴をまとめて直す（{fixableReds}件）
              </button>
            )}
          </details>
        </>
      )}
    </section>
  );
}

/** 作戦タブの一番上の「次にやること」（出発前は予約、旅行中はその日の次の予定） */
function NextCard({ action, onRsv, onDay }: { action: NextAction | null; onRsv: () => void; onDay: (iso: string) => void }) {
  if (!action) return null;
  switch (action.kind) {
    case "booking":
      return (
        <div className="next-card">
          <p className="next-label">👉 次にやること</p>
          <p className="next-title">{action.title}</p>
          <p className="next-when">
            🕗 {action.when}
            {action.daysLeft !== null && <span className="next-left">{action.daysLeft > 0 ? `あと${action.daysLeft}日` : "受付中"}</span>}
          </p>
          <button className="next-go" onClick={onRsv}>
            🎟 予約を見る（残り{action.left}件）
          </button>
        </div>
      );
    case "ready":
      return (
        <div className="next-card ok">
          <p className="next-label">✅ 事前の予約・購入はすべて済み</p>
          <p className="next-title">出発まで あと{action.daysLeft}日</p>
          <button className="next-go" onClick={onRsv}>
            🎟 予約を見直す
          </button>
        </div>
      );
    case "next":
      return (
        <div className="next-card trip">
          <p className="next-label">👉 次は</p>
          <p className="next-title">{action.name}</p>
          <p className="next-when">
            🕐 {action.time}・{action.method}
            {action.after > 0 && <span className="next-left">今日はこのあと{action.after}件</span>}
          </p>
          <button className="next-go" onClick={() => onDay(action.date)}>
            📅 今日の日程を見る
          </button>
        </div>
      );
    case "rest":
      return (
        <div className="next-card trip">
          <p className="next-label">{action.mode === "hotel" ? "🏨 昼の休憩" : "🏰 昼の休憩（パークの中）"}</p>
          <p className="next-title">
            {action.mode === "indoor"
              ? `${action.time}ごろから、涼しい屋内のショーやレストランで${action.until}まで休む`
              : action.step === "leave"
                ? `${action.time}ごろパークを出て、ホテルで休む`
                : `${action.time}ごろホテルを出て、${action.to}へ（${action.until}着）`}
          </p>
          <button className="next-go" onClick={() => onDay(action.date)}>
            📅 今日の日程を見る
          </button>
        </div>
      );
    case "dayDone":
      return (
        <div className="next-card trip">
          <p className="next-label">🌙 今日の予定はおしまい</p>
          <p className="next-title">🏨 {action.hotel}頃 ホテル着の予定。おつかれさま！</p>
          <button className="next-go" onClick={() => onDay(action.date)}>
            📅 今日の日程を見る
          </button>
        </div>
      );
    case "travel":
      return (
        <div className="next-card trip">
          <p className="next-label">📅 {action.label}</p>
          <p className="next-title">{action.plan}</p>
          {action.stay && <p className="next-when">🛏 今夜: {action.stay}</p>}
        </div>
      );
  }
}

/** その日の休憩を選ぶ（毎日ホテルで休むのが基本。マジックキングダムの日だけ、パークの中で休むも選べる） */
function RestPicker({ day, onChange }: { day: DayPlan; onChange: (r: RestSetting) => void }) {
  const r = restOf(day);
  const key = r.mode === "hotel" ? `hotel-${r.away}` : r.mode;
  const mk = canRestIndoor(day.morningPark);
  const parade = mk && day.items.some((i) => rideById(i.rideId)?.kind === "parade" && (i.slot === "pm" || i.slot === "lunch"));
  const timing = r.mode === "none" ? {} : { ...(r.after ? { after: r.after } : {}), ...(r.from !== undefined ? { from: r.from } : {}) };
  // 休み方・長さを変えても、2人が選んだタイミングは残す
  const pick = (v: string): void => {
    if (v === "none") return onChange({ mode: "none" });
    if (v === "indoor") return onChange({ mode: "indoor", ...timing });
    const opt = REST_AWAY_OPTIONS.find((m) => m === Number(v.replace("hotel-", "")));
    onChange({ mode: "hotel", away: opt ?? 180, ...timing });
  };
  const after = r.mode !== "none" && r.after && day.items.some((i) => i.rideId === r.after) ? r.after : "";
  return (
    <div className="rest-pick">
      <label className="rest-row">
        <span>🏨 昼の休憩</span>
        <select value={key} onChange={(e) => pick(e.target.value)}>
          {REST_AWAY_OPTIONS.map((m) => (
            <option key={m} value={`hotel-${m}`}>
              {parade && !after ? "パレードの後に" : ""}ホテルで休む（パークを離れる {m / 60}時間）
            </option>
          ))}
          {mk && <option value="indoor">パークの中の屋内ショーで休む（約1時間）</option>}
          <option value="none">休憩なし</option>
        </select>
      </label>
      {r.mode !== "none" && (
        <div className="rest-timing">
          <label>
            <span>いつ休む</span>
            <select value={after} onChange={(e) => onChange(withTiming(r, { ...timing, after: e.target.value || undefined }))}>
              <option value="">自動（昼食の後{parade ? "・パレードの後" : ""}）</option>
              {day.items.slice(0, -1).map((i) => (
                <option key={i.rideId} value={i.rideId}>
                  「{rideById(i.rideId)?.nameJa ?? i.rideId}」の後
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>何時から</span>
            <select
              value={r.from ?? ""}
              onChange={(e) => onChange(withTiming(r, { ...timing, from: e.target.value === "" ? undefined : Number(e.target.value) }))}
            >
              <option value="">自動（早くても12:00）</option>
              {REST_FROM_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {clock(m)}より後
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
    </div>
  );
}

/** 自動チェックの🔴🟡と「この提案で直す」（日程ではその日の分、調整では全部） */
function WarningList({ warnings, onFix, bare = false }: { warnings: readonly PlanWarning[]; onFix: (w: PlanWarning, choice?: Fix) => void; bare?: boolean }) {
  const list = (
    <ul>
      {warnings.map((w, i) => (
        <li key={i} className={`w-${w.level}`}>
          {w.level === "red" ? "🔴" : "🟡"} {w.message}
          {w.choices ? (
            <div className="fix choices">
              {w.choices.map((c) => (
                <button key={c.text} className="mini" onClick={() => onFix(w, c)}>
                  {c.text}
                </button>
              ))}
            </div>
          ) : w.fix && (
            <div className="fix">
              <span>💡 おすすめ: {w.fix.text}</span>
              <button className="mini" onClick={() => onFix(w)}>
                この提案で直す
              </button>
            </div>
          )}
        </li>
      ))}
    </ul>
  );
  if (bare) return list;
  const red = warnings.filter((w) => w.level === "red").length;
  const yellow = warnings.length - red;
  // 🔴は開いたまま、🟡だけなら件数だけ見せて押すと開く
  return (
    <details className={red > 0 ? "plan-check bad day-warn" : "plan-check day-warn"} open={red > 0}>
      <summary>
        {red > 0 && `🔴 直すところ ${red}件`}
        {red > 0 && yellow > 0 && "・"}
        {yellow > 0 && `🟡 この日の注意 ${yellow}件`}
      </summary>
      {list}
    </details>
  );
}

type PlanView = "days" | "rsv" | "tune";
const VIEW_KEY = "wdw-futari:plan-view";
const DAY_KEY = "wdw-futari:plan-day";
const OVERVIEW_KEY = "wdw-futari:plan-overview";
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function writeStored(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // 保存できない端末では、その場だけ覚える
  }
}
const readView = (): PlanView => {
  const v = readStored(VIEW_KEY);
  return v === "rsv" || v === "tune" ? v : "days";
};

function DayCard({
  day,
  days,
  rankOf,
  voteText,
  isLow,
  lowCount,
  onRemoveLow,
  checks,
  onUnpin,
  onShop,
  onBuffer,
  onAt,
  onMemo,
  editing,
  here,
  onEdit,
  onParks,
  onRest,
  onReorder,
  onAutoOrder,
  earlyPickId,
  advice,
  onEarlyPick,
  onRebuildDay,
  daySaves,
  me,
  onSaveDay,
  onRestoreDay,
  onDeleteDaySave,
  otherSaves,
  onMove,
  onRemove,
  onZukan,
  crowd,
  hours,
}: {
  day: DayPlan;
  days: readonly DayPlan[];
  rankOf: (id: string) => Rank | undefined;
  voteText: (r: Ride) => string | null;
  isLow: (id: string) => boolean;
  lowCount: number;
  onRemoveLow: () => void;
  checks: Checks;
  onUnpin: (id: string) => void;
  onShop: (id: string, minutes: number) => void;
  onBuffer: (id: string, minutes: number) => void;
  onAt: (id: string, at: string | null) => void;
  onMemo: (id: string, memo: string) => void;
  editing: string | null;
  here: ParkId | "HOTEL" | null;
  onEdit: (id: string | null) => void;
  onParks: (p: { morningPark: ParkId; eveningPark: ParkId }) => void;
  onRest: (r: RestSetting) => void;
  onReorder: (id: string, to: number) => void;
  onAutoOrder: () => void;
  /** この日のパークで2人が決めた朝イチ */
  earlyPickId: string | undefined;
  /** 予定ごとの「買うべき時短パス」 */
  advice: { items: Map<string, PassAdvice>; multiDays: Map<string, PassValue> };
  onEarlyPick: (rideId: string) => void;
  onRebuildDay: () => void;
  /** そのパークの1日の保存（新しい順） */
  daySaves: readonly DaySave[];
  me: PersonId;
  onSaveDay: () => void;
  onRestoreDay: (save: DaySave, date: string) => void;
  /** ほかのパークの保存（この日に戻せる） */
  otherSaves: readonly DaySave[];
  onDeleteDaySave: (id: string) => void;
  onMove: (id: string, to: { date: string; slot: Slot; method: Method }) => void;
  onRemove: (id: string) => void;
  onZukan: (rideId: string, anchor: string) => void;
  crowd: CrowdFeed | null;
  hours: HoursFeed | null;
}) {
  const isReserve = day.date === TRIP.parkDays[TRIP.parkDays.length - 1];
  // 並べ替え: つまみを押したまま上下に動かすと、その場で並びと時刻が変わる（離すと確定）
  const [sorting, setSorting] = useState(false);
  // 「⚙ この日の設定」の板（パーク・休憩・組み直す・保存）
  const [setup, setSetup] = useState(false);
  const closeSetup = useCallback(() => setSetup(false), []);
  const [drag, setDrag] = useState<{ id: string; to: number } | null>(null);
  const dragRef = useRef<{ id: string; to: number } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const shown = drag ? reorderDay(day, drag.id, drag.to) : day;
  const grab = (id: string, e: ReactPointerEvent): void => {
    e.preventDefault();
    if (!confirmMoveShow(id)) return;
    const from = day.items.findIndex((i) => i.rideId === id);
    if (from < 0) return;
    dragRef.current = { id, to: from };
    setDrag({ id, to: from });
    let lastY = e.clientY;
    // 指の位置より上にある（中心が上の）予定の数 = 入れる位置
    const target = (y: number): number =>
      [...(listRef.current?.querySelectorAll<HTMLElement>("[data-line-id]") ?? [])]
        .filter((el) => el.dataset.lineId !== id)
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return y > r.top + r.height / 2;
        }).length;
    const move = (ev: PointerEvent): void => {
      lastY = ev.clientY;
      const to = target(ev.clientY);
      if (dragRef.current && dragRef.current.to !== to) {
        dragRef.current = { id, to };
        setDrag({ id, to });
      }
    };
    // 画面の端に来たら自動でスクロール
    let raf = 0;
    const tick = (): void => {
      if (lastY < 100) window.scrollBy(0, -10);
      else if (lastY > window.innerHeight - 150) window.scrollBy(0, 10);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    const up = (): void => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      cancelAnimationFrame(raf);
      const d = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (d && d.to !== from) onReorder(d.id, d.to);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
  };
  return (
    <div id={`plan-day-${day.date}`} className={`plan-day park-${day.morningPark}${here !== null ? " today" : ""}`}>
      <div className="plan-day-head">
        <h3>
          {dayLabel(day.date)}
          {isReserve && <span className="plan-tag">予備日</span>}
          {needsMultiPass(day) && <span className="plan-tag mp">Multi Pass</span>}
        </h3>
        <CrowdBadge park={day.morningPark} date={day.date} crowd={crowd} />
        <p className="day-summary">
          📍 {parkName(day.morningPark)}
          {day.eveningPark !== day.morningPark && ` → 夕方から ${parkName(day.eveningPark)}`}
          {" ・ "}
          {restLabel(restOf(day))}
          {" ・ "}Multi Pass {day.multiPass ? "使う" : "使わない"}
          {" ・ "}閉園 {closeText(closeOf(hours, day.date, day.morningPark))}
          {day.eveningPark !== day.morningPark && `（${PARK_SHORT[day.eveningPark]} ${closeText(closeOf(hours, day.date, day.eveningPark))}）`}
        </p>
        {advice.multiDays.has(day.date) && (
          <p className="pass-advice-day">
            🎟 この日は <strong>Multi Pass がお得</strong>（{passLine(advice.multiDays.get(day.date)!)}）
            {!day.multiPass && "。「⚙ 調整 → 🎟 時短パス」で使う日にできます"}
          </p>
        )}
        <div className="sort-bar">
          <button className="mini" onClick={() => setSetup(true)}>
            ⚙ この日の設定
            {daySaves.length > 0 && <span className="pv-badge">保存{daySaves.length}</span>}
          </button>
          {day.items.length > 1 && (
            <button className={sorting ? "mini on" : "mini"} onClick={() => setSorting(!sorting)} aria-pressed={sorting}>
              {sorting ? "✓ 並べ替えを終える" : "↕ 並べ替え"}
            </button>
          )}
          {day.manualOrder && (
            <button className="mini" onClick={onAutoOrder}>
              自動の並び（近い順）に戻す
            </button>
          )}
          {sorting && <small>≡ を押したまま上下に動かすと、時刻もその場で変わります（▲▼でも動かせます）</small>}
        </div>
        {setup && (
          <BottomSheet title={`${dayLabel(day.date)}の設定`} onClose={closeSetup}>
            <p className="sheet-sub">パーク</p>
            <div className="plan-parks">
              <label>
                朝
                <select value={day.morningPark} onChange={(e) => onParks({ morningPark: e.target.value as ParkId, eveningPark: day.eveningPark })}>
                  {PARKS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameJa}
                    </option>
                  ))}
                </select>
              </label>
              <span>→</span>
              <label>
                夕方から
                <select value={day.eveningPark} onChange={(e) => onParks({ morningPark: day.morningPark, eveningPark: e.target.value as ParkId })}>
                  {PARKS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.nameJa}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <RestPicker day={day} onChange={onRest} />
            <p className="sheet-sub">組み直す・保存する</p>
            <div className="sort-bar">
              {day.items.length > 1 && (
                <button
                  className="mini"
                  onClick={() => {
                    setSetup(false);
                    onRebuildDay();
                  }}
                >
                  🔄 この日を組み直す
                </button>
              )}
              <button className="mini" onClick={onSaveDay}>
                💾 この日を保存
              </button>
            </div>
            {daySaves.length + otherSaves.length > 0 ? (
              <details className="day-saves" open>
                <summary>
                  📂 保存した日の作戦 {parkName(day.morningPark)} {daySaves.length}件{otherSaves.length > 0 ? `・ほかのパーク ${otherSaves.length}件` : ""}
                </summary>
                <ul>
                  {[...daySaves, ...otherSaves].map((ds) => (
                    <DaySaveRow
                      key={ds.id}
                      save={ds}
                      days={days}
                      hours={hours}
                      defaultDate={ds.park === day.morningPark ? day.date : (days.find((d) => d.morningPark === ds.park)?.date ?? day.date)}
                      canDelete={ds.by === me || ds.auto === true}
                      onRestore={(date) => {
                        setSetup(false);
                        onRestoreDay(ds, date);
                      }}
                      onDelete={() => onDeleteDaySave(ds.id)}
                    />
                  ))}
                </ul>
              </details>
            ) : (
              <small className="note">「💾 この日を保存」で保存した作戦は、ここに出ます。別の日にも戻せます。</small>
            )}
          </BottomSheet>
        )}
      </div>
      <div ref={listRef}>
      <DayTimeline
        day={shown}
        hours={hours}
        fixed={fixedTimesFor(checks, day.date)}
        here={here}
        render={(it, r, minutes, hint) => (
          <>
            <ItemLine
              ride={r}
              rank={rankOf(r.id)}
              item={it}
              hint={hint}
              low={isLow(r.id)}
              reserved={it.method === "meal" && r.dining && r.dining.booking !== "none" ? checks[`dine:${day.date}:${r.id}`] !== undefined : undefined}
              pass={advice.items.get(singleKey(day.date, r.id))}
              onOpen={() => onEdit(r.id)}
              sort={
                sorting
                  ? {
                      dragging: drag?.id === r.id,
                      first: shown.items[0]?.rideId === r.id,
                      last: shown.items[shown.items.length - 1]?.rideId === r.id,
                      onGrab: (e) => grab(r.id, e),
                      onStep: (dir) => {
                        if (confirmMoveShow(r.id)) onReorder(r.id, day.items.findIndex((i) => i.rideId === r.id) + dir);
                      },
                    }
                  : null
              }
            />
            {editing === r.id && (
              <ItemSheet
                ride={r}
                rank={rankOf(r.id)}
                item={it}
                minutes={hint ? hint.end - hint.at : minutes}
                hint={hint}
                pass={advice.items.get(singleKey(day.date, r.id))}
                votes={voteText(r)}
                low={isLow(r.id)}
                reserved={it.method === "meal" && r.dining && r.dining.booking !== "none" ? checks[`dine:${day.date}:${r.id}`] !== undefined : undefined}
                onClose={() => onEdit(null)}
                onBuffer={(m) => onBuffer(r.id, m)}
                onMemo={(m) => onMemo(r.id, m)}
                multiPass={day.multiPass === true}
                onAt={(at) => {
                  // 上演時刻が決まっているショーを手で動かすときは確かめる
                  if (at !== null && (r.showOnce || r.showTimes) && !window.confirm(`「${r.nameJa}」は上演時刻が決まっているショーです。上演時刻と違う時刻にすると、見られないかもしれません。${at} にしますか？`)) return;
                  onAt(r.id, at);
                }}
                onShop={(m) => onShop(r.id, m)}
                onZukan={() => {
                  onEdit(null);
                  onZukan(r.id, `pi-${day.date}-${r.id}`);
                }}
                early={
                  r.kind === "ride" && r.earlyEntry && r.park === day.morningPark
                    ? {
                        on: it.method === "early" && earlyPickId === r.id,
                        isEarly: it.method === "early",
                        set: () => {
                          onEarlyPick(r.id);
                          onEdit(null);
                        },
                      }
                    : null
                }
                restAfter={(() => {
                  const cur = restOf(day);
                  const isLast = day.items[day.items.length - 1]?.rideId === r.id;
                  if (isLast) return null;
                  const on = cur.mode !== "none" && cur.after === r.id;
                  const timing = cur.mode === "none" ? {} : cur.from !== undefined ? { from: cur.from } : {};
                  return {
                    on,
                    label: cur.mode === "indoor" ? "🏰 この予定の後に、屋内で休む" : "🏨 この予定の後にホテルで休む",
                    toggle: () => {
                      onRest(withTiming(cur, on ? timing : { ...timing, after: r.id }));
                      onEdit(null);
                    },
                  };
                })()}
              >
                <ItemEditor
                  ride={r}
                  days={days}
                  current={{ date: day.date, slot: it.slot, method: it.method }}
                  onMove={(to) => {
                    if (!confirmMoveShow(r.id)) return;
                    onMove(r.id, to);
                    onEdit(null);
                  }}
                  onRemove={() => {
                    onRemove(r.id);
                    onEdit(null);
                  }}
                  {...(it.pinned ? { onUnpin: () => onUnpin(r.id) } : {})}
                />
              </ItemSheet>
            )}
          </>
        )}
      />
      </div>
      {lowCount > 0 && (
        <button className="mini low-day" onClick={onRemoveLow}>
          💤 この日の「2人ともどちらでも」{lowCount}件をまとめて外す
        </button>
      )}
      <DayMap day={day} rankOf={rankOf} />
      {day.items.length === 0 && <p className="empty">{isReserve ? "予備日です。取りこぼした乗り物の回収や、もう一度乗りたいものに使います。" : "まだ何も入っていません。"}</p>}
    </div>
  );
}

/** 予定のメモ（自由記載）。打ち終わって離れたときに保存する */
function MemoBox({ value, onSave }: { value: string; onSave: (v: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  return (
    <label className="sheet-memo">
      📝 メモ（2人で共有。予定と一緒に別の日へも動きます）
      <textarea
        value={text}
        maxLength={1000}
        rows={text.split("\n").length > 2 ? 4 : 2}
        placeholder="例: ファストパスの列は左側／写真スポットはここ／妻が乗りたいと言っていた など"
        onChange={(e) => setText(e.target.value)}
        onBlur={() => {
          if (text !== value) onSave(text);
        }}
      />
    </label>
  );
}

/** 時短パスの損得の短い説明（2人分の値段・減る時間・1時間あたり） */
const passLine = (v: PassValue): string =>
  `2人 $${v.price}${v.entered ? "" : "（例）"}・${hoursText(v.minutes).replace("約", "")}短く・1時間あたり $${v.perHour !== null ? Math.round(v.perHour) : "—"}`;

/** 長い説明は ⓘ を押すと出す（画面には数字と結論だけ） */
function Info({ children }: { children: ReactNode }) {
  return (
    <details className="info-tip">
      <summary aria-label="説明を見る">ⓘ 説明</summary>
      <div className="note">{children}</div>
    </details>
  );
}

/** 「⚙ 調整」の箱（開け閉めを端末に覚える） */
function TuneGroup({ id, title, sub, defaultOpen = false, children }: { id: string; title: string; sub: string; defaultOpen?: boolean; children: ReactNode }) {
  const key = `wdw-futari:tune-${id}`;
  const [open, setOpen] = useState(() => {
    const v = readStored(key);
    return v === null ? defaultOpen : v === "1";
  });
  return (
    <details
      className="tune-group"
      open={open}
      onToggle={(e) => {
        const o = (e.currentTarget as HTMLDetailsElement).open;
        if (o !== open) {
          setOpen(o);
          writeStored(key, o ? "1" : "0");
        }
      }}
    >
      <summary>
        <strong>{title}</strong>
        <small>{sub}</small>
      </summary>
      <div className="tune-body">{children}</div>
    </details>
  );
}

/** 下から出る板（予定の板と同じ見た目）。Esc・外側を押すと閉じる */
function BottomSheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <header className="sheet-head">
          <h4>{title}</h4>
          <button ref={closeRef} className="sheet-close" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </header>
        {children}
      </div>
    </div>
  );
}

/** 保存した1日の作戦: 戻す日を選んで戻す（初期値は今そのパークに行く日） */
function DaySaveRow({
  save: ds,
  days,
  hours,
  defaultDate,
  canDelete,
  onRestore,
  onDelete,
}: {
  save: DaySave;
  days: readonly DayPlan[];
  hours: HoursFeed | null;
  defaultDate: string;
  canDelete: boolean;
  onRestore: (date: string) => void;
  onDelete: () => void;
}) {
  const [to, setTo] = useState(defaultDate);
  const [open, setOpen] = useState(false);
  return (
    <li>
      <span className="ds-name">
        {ds.auto ? "🕘 " : "💾 "}
        {parkName(ds.park)}「{ds.name}」
        <small>
          {ds.by === "toshi" ? "Toshi" : "妻"}・{new Date(ds.savedAt).toLocaleString("ja-JP", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}・{ds.day.items.length}件
        </small>
      </span>
      <span className="ds-actions">
        <select value={to} onChange={(e) => setTo(e.target.value)} aria-label="戻す日">
          {days.map((d) => (
            <option key={d.date} value={d.date}>
              {dayLabel(d.date)}（今は{parkName(d.morningPark)}）
            </option>
          ))}
        </select>
        <button className={open ? "mini on" : "mini"} onClick={() => setOpen(!open)} aria-expanded={open}>
          {open ? "▲ 中身を閉じる" : "👀 中身を見る"}
        </button>
        <button className="mini" onClick={() => onRestore(to)}>
          この日に戻す
        </button>
        {canDelete && (
          <button className="mini danger" onClick={onDelete}>
            消す
          </button>
        )}
      </span>
      {open && <SavePreview day={{ ...ds.day, date: to }} hours={hours} />}
    </li>
  );
}

/** 保存した1日の中身（戻す前に確かめる用。選んだ日に戻した場合の時刻で） */
function SavePreview({ day, hours }: { day: DayPlan; hours: HoursFeed | null }) {
  const t = dayTimes(day, rideById, hours);
  const rest = restOf(day);
  return (
    <div className="save-preview">
      <p className="sp-head">
        📍 {parkName(day.morningPark)}
        {day.eveningPark !== day.morningPark && ` → 夕方 ${parkName(day.eveningPark)}`}・{restLabel(rest)}・Multi Pass {day.multiPass ? "使う" : "使わない"}
      </p>
      <p className="sp-head">
        🕘 {clock(t.start)} パーク着 → 🏁 {clock(t.end)}頃 終わる
      </p>
      <ol className="sp-items">
        {day.items.map((it, i) => {
          const r = rideById(it.rideId);
          const h = t.hints.get(it.rideId);
          // 休憩は、休憩から戻った後の最初の予定の前に1回だけ出す
          const prevAt = i > 0 ? (t.hints.get(day.items[i - 1]!.rideId)?.at ?? 0) : -1;
          const restHere = t.rest !== null && h !== undefined && h.at >= t.rest.backAt && prevAt < t.rest.backAt;
          return (
            <li key={it.rideId}>
              {restHere && t.rest && (
                <span className="sp-rest">
                  {t.rest.mode === "indoor" ? "🏰" : "🏨"} {clock(t.rest.leaveAt)}〜{clock(t.rest.backAt)} 休憩
                </span>
              )}
              <span className="sp-time">{h ? clock(h.at) : "—"}</span>
              <span className="sp-name">{r?.nameJa ?? it.rideId}</span>
              <span className={`pl-method m-${it.method}`}>{it.when ? WHEN_LABEL[it.when] : METHOD_SHORT[it.method]}</span>
              {it.startAt && <small>✋ 決めた時刻</small>}
            </li>
          );
        })}
      </ol>
      {day.items.length === 0 && <p className="note">予定は入っていません。</p>}
    </div>
  );
}

/** 1日の流れ: 📍パーク → 項目（所要時間つき）→ 🚌移動 → … */
function DayTimeline({
  day,
  hours,
  fixed,
  here,
  render,
}: {
  day: DayPlan;
  hours: HoursFeed | null;
  fixed: FixedTimes;
  here: ParkId | "HOTEL" | null;
  render: (it: PlanItem, r: Ride, minutes: number, hint: TimeHint | undefined) => ReactNode;
}) {
  const { segments, totalMinutes } = dayTimeline(day, rideById);
  const times = dayTimes(day, rideById, hours, fixed);
  const official = hours?.days[day.date]?.[day.morningPark];
  const early = day.items.some((i) => i.method === "early");
  // 「夕方から」のパークに予定がない（移動は描かず、案内だけ出す）
  const eveningIdle = day.items.length > 0 && day.eveningPark !== day.morningPark && !day.items.some((i) => rideById(i.rideId)?.park === day.eveningPark);
  let lastSlot: Slot | null = null;
  return (
    <>
      <div className="plan-clock-row">
        <p className="plan-clock">
          {day.items.length > 0
            ? times.lateStart
              ? `🕗 朝はゆっくり → ${clock(times.start)}頃から → 🏨 ${clock(times.end)}頃 ホテル着`
              : `🕗 ${clock(times.start)} パーク着（${early ? "開園前入園" : "開園"}）→ 🏨 ${clock(times.end)}頃 ホテル着`
            : "🕗 まだ予定がありません"}
          {day.items.length > 0 && totalMinutes > DAY_LIMIT_MINUTES && <span className="over-tag">詰め込みすぎかも</span>}
        </p>
        <details className="plan-info">
          <summary aria-label="この日の時間のくわしい説明">ⓘ</summary>
          {day.items.length > 0 && (
            <p>
              ⏱ 予定の時間（パーク着から、乗り物・食事・ショー・移動の合計）{hoursText(times.busy)}
              <br />
              🕗 パーク着〜ホテル着 {hoursText(Math.max(0, times.end - times.start))}
              {times.idle >= 30 && `（うち空き時間 ${hoursText(times.idle)}。食事やショーの時刻を待つ時間で、休憩にあててもよい）`}
            </p>
          )}
          <p>
            {official
              ? `公式の営業時間 ${official.early ? `開園前入園 ${official.early}・` : ""}開園 ${official.open}〜閉園 ${official.close}（${hours?.fetchedAt}取得）で計算。`
              : "公式の営業時間がまだ出ていないため、開園9:00（開園前入園8:30）と仮定。"}
            予約の「選ぶ時間枠」と同じ計算です。時短パスは、予約枠の最後の時刻に乗っても次の予約・食事・ショーに間に合う枠を選んでいます。予定と予定の間には、歩く時間・余裕（ふだんは15分）・1時間半ごとのトイレ休憩を足しています。予定を押すと、余裕やお土産の時間を変えられます
          </p>
        </details>
      </div>
      {day.items.length > 0 && !times.rest && restOf(day).mode !== "none" && (
        <p className="plan-evening-idle">🏨 午後の予定がないので、昼の休憩はありません（予定が終わったらホテルへ戻って休めます）</p>
      )}
      {eveningIdle && (
        <p className="plan-evening-idle">
          🌙 夕方から{parkName(day.eveningPark)}の予定（ホッパー）ですが、まだ何も入っていません。行くなら移動 約{travel(day.morningPark, day.eveningPark)?.minutes ?? 30}分
        </p>
      )}
      <ul className="plan-items timeline">
        {segments.map((seg, i) => {
          if (seg.type === "gap") {
            const g = seg.gap;
            // 次の予定に着く時刻（前の予定の終わり＋お土産・歩く・余裕・休憩）と、始まるまでの待ち
            const nextSeg = segments.slice(i + 1).find((x) => x.type === "item");
            const next = nextSeg && nextSeg.type === "item" ? times.hints.get(nextSeg.ride.id) : undefined;
            const wait = next ? next.at - next.arrive : 0;
            return (
              <li key={`g${i}`} className={next?.late ? "plan-gap late" : "plan-gap"}>
                {g.walk > 0 && <span>🚶 {g.walk}分</span>}
                {g.shop > 0 && <span className="shop">🛍 {g.shop}分</span>}
                {g.rest > 0 && <span className="rest">🚻 {g.rest}分</span>}
                {next && nextSeg?.type === "item" && (next.fixed || next.manual) && next.arrive > next.at ? (
                  <span className="arrive late">🔴 {clock(next.arrive)}着で、{next.manual ? "決めた時刻" : "取れた予約の時刻"}に遅れる</span>
                ) : wait >= 60 ? (
                  <span className="arrive">☕ {hoursText(wait)}あき</span>
                ) : wait >= 15 ? (
                  <span className="arrive">☕ {wait}分待ち</span>
                ) : null}
              </li>
            );
          }
          if (seg.type === "travel") {
            return (
              <li key={`t${i}`} className="plan-travel-wrap">
                <p className={seg.to === "HOTEL" ? "plan-travel" : `plan-travel to-park park-${seg.to}`}>
                  {seg.leg.by === "skyliner" ? "🚡" : seg.leg.by === "monorail" ? "🚝" : seg.leg.by === "bus" ? "🚌" : "🚶"} {TRANSPORT_LABEL[seg.leg.by]} {hoursText(seg.leg.minutes)} →{" "}
                  <strong>{seg.to === "HOTEL" ? "🏨 ホテル" : `📍 ${parkName(seg.to)}`}</strong>
                  {here === seg.to && <span className="here">今ここ</span>}
                </p>
              </li>
            );
          }
          if (seg.type === "rest") {
            const r = times.rest;
            const icon = (l: { by: string } | null): string => (l?.by === "skyliner" ? "🚡" : l?.by === "bus" ? "🚌" : "🚶");
            return (
              <li key={`r${i}`} className={seg.mode === "hotel" && seg.stay < SHORT_STAY_MINUTES ? "plan-rest short" : "plan-rest"}>
                <p className="rest-title">
                  {seg.mode === "hotel" ? "🏨" : "🏰"} {r ? `${clock(r.leaveAt)}〜${clock(r.backAt)}` : ""}{" "}
                  <strong>{seg.mode === "hotel" ? "ホテルで休憩" : "パークの中の涼しい屋内で休憩"}</strong>
                </p>
                <p className="rest-sub">
                  {seg.mode === "hotel" ? (
                    <>
                      {icon(seg.out)} {seg.out ? `${TRANSPORT_LABEL[seg.out.by]} 約${seg.out.minutes}分` : ""} でホテルへ → ホテルにいるのは <strong>{hoursText(seg.stay)}</strong> → {icon(seg.back)}{" "}
                      {seg.back ? `約${seg.back.minutes}分` : ""}で{parkName(seg.to)}へ
                      {seg.stay < SHORT_STAY_MINUTES && <span className="rest-warn">（短め。日の見出しで長くできます）</span>}
                    </>
                  ) : (
                    <>屋内のショーやレストランで約1時間、座って涼む（昼のパレードを見た後など）</>
                  )}
                </p>
              </li>
            );
          }
          const showSlot = seg.item.slot !== lastSlot;
          lastSlot = seg.item.slot;
          return (
            <li key={seg.item.rideId} id={`pi-${day.date}-${seg.item.rideId}`}>
              {showSlot && <p className="plan-slot-label">{SLOT_LABEL[seg.item.slot]}</p>}
              {render(seg.item, seg.ride, seg.minutes, times.hints.get(seg.ride.id))}
            </li>
          );
        })}
      </ul>
    </>
  );
}

function ItemRow({
  ride,
  rank,
  item,
  minutes,
  time,
  end,
  votes,
  reserved,
  low = false,
  onQuickRemove,
  onZukan,
  onClick,
}: {
  ride: Ride;
  rank: Rank | undefined;
  item: PlanItem | null;
  minutes?: number;
  time?: string | undefined;
  /** 終わる目安（例: 「10:55」） */
  end?: string | undefined;
  votes?: string | null;
  reserved?: boolean;
  low?: boolean;
  onQuickRemove?: () => void;
  onZukan?: () => void;
  onClick: () => void;
}) {
  const row = (
    <button className={low ? "plan-item low" : "plan-item"} onClick={onClick}>
      {time && (
        <span className="plan-time">
          🕐 {time}
          {end && <span className="plan-end"> → 🏁 {end}頃 終わる</span>}
        </span>
      )}
      {low && <span className="low-tag">💤 優先度低</span>}
      {rank && <span className={`plan-rank rank-${rank}`}>{rank}</span>}
      {item?.suggested && <span className="plan-rank sug">おすすめ</span>}
      {item?.pinned && <span className="plan-pin" title="午前／午後を手で決めたもの（自動の「近い順」でも入れ替えない）">📌</span>}
      <span className="plan-item-name">{ride.nameJa}</span>
      {item && <span className={`plan-method m-${item.method}`}>{METHOD_LABEL[item.method]}</span>}
      {ride.lightningLane !== "none" && <span className={`ll ll-${llKind(ride)}`}>{llLabel(ride)}</span>}
      {minutes !== undefined && <span className="plan-min">⏱ {hoursText(minutes)}</span>}
      {reserved !== undefined && <span className={reserved ? "rsv done" : "rsv todo"}>{reserved ? "✓ 予約済み" : "要予約・未"}</span>}
      {votes && <span className="plan-votes">{votes}</span>}
    </button>
  );
  const remove = low && onQuickRemove;
  if (!remove && !onZukan) return row;
  return (
    <div className="plan-item-wrap">
      {row}
      <div className="plan-item-side">
        {onZukan && (
          <button className="zukan-link" onClick={onZukan} aria-label={`${ride.nameJa}を図鑑で見る`}>
            📖<small>図鑑</small>
          </button>
        )}
        {remove && (
          <button className="quick-remove" onClick={onQuickRemove} aria-label={`${ride.nameJa}を作戦から外す`}>
            外す
          </button>
        )}
      </div>
    </div>
  );
}

/**
 * 上演時刻が決まっているショー・パレードを動かす前に確かめる（動かしても上演時刻は変わらないため）。
 * 動かしてよければ true
 */
function confirmMoveShow(rideId: string): boolean {
  const r = rideById(rideId);
  if (!r || !(r.showOnce || r.showTimes)) return true;
  // 1日に何回もあるショー（4回以上）は、動かしても間に合う回を選び直すだけなので確かめない
  if (!r.showOnce && (r.showTimes?.length ?? 0) >= 4) return true;
  const when = r.showOnce ? `${r.showAt ?? "決まった時刻"}に1日1回だけ` : `1日${r.showTimes?.length ?? 0}回（${(r.showTimes ?? []).join("・")}）`;
  return window.confirm(
    `⚠️「${r.nameJa}」は${when}上演するので、時刻は動かせません。\n並びや日を変えても上演時刻はそのままで、前後の予定の時刻だけが変わります（間に合わなければ🔴で知らせます）。\nそれでも動かしますか？`,
  );
}

/** 予定の乗り方の短い名前（1行の表示用） */
const METHOD_SHORT: Record<Method, string> = {
  early: "朝イチ",
  single: "Single Pass",
  multi: "Multi Pass",
  multiExtra: "追加予約",
  singleRider: "1人乗り列",
  standby: "並ぶ",
  show: "上演",
  meal: "食事",
};

/** 日ごとの予定の1行（時刻・名前・乗り方・ランク）。押すと編集の板が開く */
function ItemLine({
  ride,
  rank,
  item,
  hint,
  low,
  reserved,
  pass,
  onOpen,
  sort,
}: {
  ride: Ride;
  rank: Rank | undefined;
  item: PlanItem;
  hint: TimeHint | undefined;
  low: boolean;
  reserved: boolean | undefined;
  /** 買うべき時短パス（Single Pass が買い得・Multi Pass がお得な日の予定） */
  pass?: PassAdvice | undefined;
  onOpen: () => void;
  /** 並べ替えの状態のとき: つまみ（ドラッグ）と ▲▼ */
  sort?: { dragging: boolean; first: boolean; last: boolean; onGrab: (e: ReactPointerEvent) => void; onStep: (d: -1 | 1) => void } | null;
}) {
  const body = (
    <>
      <span className="pl-time">
        {hint ? clock(hint.at) : "—"}
        {hint?.window && <small>枠 {clock(hint.window.from)}〜</small>}
        {hint?.fixed && <small>取れた予約</small>}
        {hint?.manual && <small>✋ 決めた時刻</small>}
        {hint?.showFixed && <small>🔒 上演時刻</small>}
        {/* 時短パスの印（SP・MP T1・MP T2）は時刻の下に（名前の行を増やさない） */}
        {llMark(ride) && (
          <span className="pl-marks">
            <small className={`pl-ll ll-${llKind(ride)}`} title={llLabel(ride)}>
              {llMark(ride)}
            </small>
          </span>
        )}
      </span>
      <span className="pl-main">
        <span className="pl-name">
          {item.pinned && "📌 "}
          {ride.nameJa}
        </span>
        <span className="pl-tags">
          <span className={`pl-method m-${item.method}`}>{item.when ? `${item.method === "singleRider" ? "1人乗り列・" : ""}${WHEN_LABEL[item.when]}` : METHOD_SHORT[item.method]}</span>
          {(() => {
            // 1行に出す札は、乗り方とあと1つだけ（要予約 > 買うべき時短パス > 人気の順位 > 後悔TOP10）。ほかは予定の板に
            if (reserved !== undefined) return <span className={reserved ? "rsv done" : "rsv todo"}>{reserved ? "✓予約済み" : "要予約"}</span>;
            if (pass) return <span className={`pl-buy b-${pass.kind}`}>{pass.kind === "single" ? "💳 Single Pass を買う" : "🎟 Multi Pass がお得"}</span>;
            const rk = rideRanks(ride, RIDES);
            if (rk.park) return <span className="pl-pop" title={`${parkName(ride.park)}の乗り物の人気ランキング`}>🏆{rk.park.rank}位</span>;
            if (rk.top10 !== null) return <span className="pl-top10" title="乗らなかったら後悔するTOP10">後悔TOP{rk.top10}</span>;
            return null;
          })()}
          {low && <span className="pl-low" title="2人とも「どちらでも」">💤</span>}
          {item.memo && (
            <span className="pl-memo" title={item.memo} aria-label="メモあり">
              📝
            </span>
          )}
        </span>
      </span>
      {rank && <span className={`plan-rank rank-${rank}`}>{rank}</span>}
    </>
  );
  if (sort) {
    return (
      <div className={`plan-line sorting${sort.dragging ? " dragging" : ""}${low ? " low" : ""}${hint?.late ? " late" : ""}`} data-line-id={ride.id}>
        <span className="pl-grip" onPointerDown={sort.onGrab} role="button" aria-label={`${ride.nameJa}を押したまま上下に動かす`} title="押したまま上下に動かす">
          ≡
        </span>
        {body}
        <span className="pl-steps">
          <button className="mini" onClick={() => sort.onStep(-1)} disabled={sort.first} aria-label={`${ride.nameJa}を1つ上へ`}>
            ▲
          </button>
          <button className="mini" onClick={() => sort.onStep(1)} disabled={sort.last} aria-label={`${ride.nameJa}を1つ下へ`}>
            ▼
          </button>
        </span>
      </div>
    );
  }
  return (
    <button className={`plan-line${low ? " low" : ""}${hint?.late ? " late" : ""}`} onClick={onOpen} aria-label={`${ride.nameJa}（押すと、くわしく見る・変える）`} data-line-id={ride.id}>
      {body}
      <span className="pl-more" aria-hidden="true">
        ›
      </span>
    </button>
  );
}

/** 予定を押すと下から出る板: くわしい時刻・投票・余裕・お土産・日や乗り方の変更・外す */
function ItemSheet({
  ride,
  rank,
  item,
  minutes,
  hint,
  votes,
  low,
  reserved,
  onClose,
  onBuffer,
  onAt,
  onMemo,
  onShop,
  onZukan,
  restAfter,
  early,
  multiPass,
  pass,
  children,
}: {
  ride: Ride;
  rank: Rank | undefined;
  item: PlanItem;
  minutes: number;
  hint: TimeHint | undefined;
  votes: string | null;
  low: boolean;
  reserved: boolean | undefined;
  onClose: () => void;
  onBuffer: (minutes: number) => void;
  /** 始める時刻を手で決める（null で自動に戻す） */
  onAt: (at: string | null) => void;
  /** メモを書く（空なら消す） */
  onMemo: (memo: string) => void;
  onShop: (minutes: number) => void;
  onZukan: () => void;
  /** この予定の後に昼の休憩を入れる（最後の予定では null）。on = 今この予定の後に休む設定 */
  restAfter: { on: boolean; label: string; toggle: () => void } | null;
  /** その日は Multi Pass を使う */
  multiPass: boolean;
  /** 買うべき時短パス */
  pass?: PassAdvice | undefined;
  /** 朝イチ（開園前入園）にできる乗り物のとき: on = 2人が朝イチに決めたもの */
  early: { on: boolean; isEarly: boolean; set: () => void } | null;
  children: ReactNode;
}) {
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);
  return (
    <div className="sheet-backdrop" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={`${ride.nameJa}の予定`} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-grip" aria-hidden="true" />
        <header className="sheet-head">
          {rank && <span className={`plan-rank rank-${rank}`}>{rank}</span>}
          <h4>{ride.nameJa}</h4>
          <button ref={closeRef} className="sheet-close" onClick={onClose} aria-label="閉じる">
            ✕
          </button>
        </header>
        {hint && (
          <p className={hint.late ? "sheet-time late" : "sheet-time"}>
            🕐 {hint.text} → 🏁 {clock(hint.end)}頃 終わる
            {hint.late && <strong>（{hint.manual ? "決めた時刻" : hint.showFixed ? "上演時刻" : "取れた予約の時刻"}に、前の予定から間に合わない。{clock(hint.arrive)}着）</strong>}
          </p>
        )}
        <MemoBox value={item.memo ?? ""} onSave={onMemo} />
        <div className="sheet-at">
          <label>
            🕐 始める時刻を決める
            <input type="time" step={300} value={item.startAt ?? ""} onChange={(e) => onAt(e.target.value || null)} />
          </label>
          {item.startAt !== undefined && (
            <button className="link-btn" onClick={() => onAt(null)}>
              自動の時刻に戻す
            </button>
          )}
          {hint?.fixed && <small>取れた予約の時刻が入っているので、そちらが優先されます</small>}
        </div>
        {pass && (
          <p className={`sheet-buy b-${pass.kind}`}>
            {pass.kind === "single" ? "💳 Single Pass を買うのがおすすめ" : "🎟 この日は Multi Pass がお得"}（{passLine(pass.value)}）
            {pass.kind === "single" && item.method !== "single" && "。今は並ぶ予定"}
            {pass.kind === "multi" && !multiPass && "。今は Multi Pass を使わない日"}
          </p>
        )}
        <ul className="sheet-tags">
          <li className={`plan-method m-${item.method}`}>{METHOD_LABEL[item.method]}</li>
          {item.when && <li className="plan-when">{item.when === "open" ? "⏰ 開園直後に並ぶ（いちばん空く時間）" : "🌙 夜に並ぶ（夜のショーの前。昼より空く）"}</li>}
          {ride.kind !== "dining" && ride.kind !== "greet" && ride.kind !== "walk" && (
            <li className={ride.earlyEntry ? "ee ok" : "ee no"} title={`開園前入園（公式で${eeStatus.checkedAt ?? EE_VERIFIED_AT}に確認）`}>
              {ride.earlyEntry ? "🌅 開園前入園できる" : "開園前入園の対象外"}
            </li>
          )}
          {ride.lightningLane !== "none" && (
            <li className={`ll ll-${llKind(ride)}`}>
              {llLabel(ride)}
              {!multiPass && ride.lightningLane === "multi" && "（この日は Multi Pass を使わないので並ぶ）"}
            </li>
          )}
          <li>⏱ {hoursText(minutes)}</li>
          {(() => {
            const rk = rideRanks(ride, RIDES);
            return (
              <>
                {rk.park && (
                  <li className="pl-pop">
                    🏆 {parkName(ride.park)}の人気 {rk.park.rank}位／{rk.park.total}（乗り物）
                  </li>
                )}
                {rk.top10 !== null && <li className="pl-top10">★ 乗らなかったら後悔するTOP10 {rk.top10}位</li>}
                {rk.review && <li>口コミ {rk.review}</li>}
              </>
            );
          })()}
          {reserved !== undefined && <li className={reserved ? "rsv done" : "rsv todo"}>{reserved ? "✓ 予約済み" : "要予約・まだ"}</li>}
          {low && <li>💤 2人とも「どちらでも」</li>}
          {item.suggested && <li>アプリのおすすめで追加</li>}
          {item.forced && <li>図鑑から手で追加（組み直しても残る）</li>}
        </ul>
        {votes && <p className="sheet-votes">{votes}</p>}
        <div className="sheet-picks">
          <label>
            ⏳ 次の予定までの余裕
            <select value={item.buffer ?? DEFAULT_BUFFER} onChange={(e) => onBuffer(Number(e.target.value))}>
              {BUFFER_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}分
                </option>
              ))}
            </select>
          </label>
          <label>
            🛍 終わった後にお土産を見る
            <select value={item.shop ?? 0} onChange={(e) => onShop(Number(e.target.value))}>
              <option value={0}>なし</option>
              {SHOP_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}分
                </option>
              ))}
            </select>
          </label>
        </div>
        {early &&
          (early.on ? (
            <p className="sheet-early on">⏰ このパークの朝イチに決めています（組み直してもこれを朝イチに）</p>
          ) : (
            <button className="sheet-rest sheet-early" onClick={early.set}>
              {early.isEarly ? "⏰ 朝イチをこれに決める（組み直しても変えない）" : "⏰ この日の朝イチ（開園前入園）にする"}
            </button>
          ))}
        {restAfter && (
          <button className={restAfter.on ? "sheet-rest on" : "sheet-rest"} onClick={restAfter.toggle}>
            {restAfter.on ? "✓ この予定の後に休む（押すと自動に戻す）" : restAfter.label}
          </button>
        )}
        <p className="sheet-sub">日・時間帯・乗り方を変える</p>
        {children}
        <button className="mini sheet-zukan" onClick={onZukan}>
          📖 図鑑でくわしく見る
        </button>
      </div>
    </div>
  );
}

export function ItemEditor({
  ride,
  days,
  current,
  onMove,
  onRemove,
  onUnpin,
}: {
  ride: Ride;
  days: readonly DayPlan[];
  current: { date: string; slot: Slot; method: Method } | null;
  onMove: (to: { date: string; slot: Slot; method: Method }) => void;
  onRemove?: () => void;
  /** 手で決めた午前／午後の固定を外す */
  onUnpin?: () => void;
}) {
  const [date, setDate] = useState(current?.date ?? days[0]?.date ?? "");
  // 選んだ日が Multi Pass を使わない日なら、Multi Pass は選べない
  const methods = methodsFor(ride, days.find((d) => d.date === date)?.multiPass === true);
  const fallback: Method = methods.includes("standby") ? "standby" : (methods[0] ?? "standby");
  const [slot, setSlot] = useState<Slot>(current?.slot ?? (ride.kind === "dining" ? "dinner" : "am"));
  const [picked, setMethod] = useState<Method>(current?.method ?? fallback);
  const method: Method = methods.includes(picked) ? picked : fallback;
  return (
    <div className="plan-editor">
      <label>
        日
        <select value={date} onChange={(e) => setDate(e.target.value)}>
          {days.map((d) => (
            <option key={d.date} value={d.date}>
              {dayLabel(d.date)}（{parkName(d.morningPark)}
              {d.eveningPark !== d.morningPark ? `→${parkName(d.eveningPark)}` : ""}）
            </option>
          ))}
        </select>
      </label>
      <label>
        時間
        <select value={slot} onChange={(e) => setSlot(e.target.value as Slot)}>
          {SLOT_ORDER.map((s) => (
            <option key={s} value={s}>
              {SLOT_LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      <label>
        乗り方
        <select value={method} onChange={(e) => setMethod(e.target.value as Method)}>
          {methods.map((m) => (
            <option key={m} value={m}>
              {METHOD_LABEL[m]}
            </option>
          ))}
        </select>
      </label>
      <div className="plan-editor-actions">
        <button className="primary" onClick={() => onMove({ date, slot, method })}>
          {current ? "この内容に変える" : "この日に入れる"}
        </button>
        {onUnpin && (
          <button className="mini" onClick={onUnpin}>
            📌 固定を外して「近い順」に任せる
          </button>
        )}
        {onRemove && (
          <button className="mini danger" onClick={onRemove}>
            作戦から外す
          </button>
        )}
      </div>
    </div>
  );
}

/** 値段の入力（1人分のドル）。打ち終わって離れたときに保存する */
function PriceInput({ value, placeholder, onSave, label }: { value: number | undefined; placeholder: number; onSave: (v: number | null) => void; label: string }) {
  const [text, setText] = useState(value !== undefined ? String(value) : "");
  useEffect(() => setText(value !== undefined ? String(value) : ""), [value]);
  const commit = (): void => {
    const n = Number(text);
    const next = text.trim() === "" ? null : Number.isFinite(n) && n > 0 && n < 1000 ? Math.round(n * 100) / 100 : (value ?? null);
    if (next !== (value ?? null)) onSave(next);
    else setText(value !== undefined ? String(value) : "");
  };
  return (
    <label className="price-in">
      $
      <input
        type="number"
        inputMode="decimal"
        min={1}
        max={999}
        value={text}
        placeholder={String(placeholder)}
        aria-label={label}
        onChange={(e) => setText(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === "Enter") (e.target as HTMLInputElement).blur();
        }}
      />
      <small>/人</small>
    </label>
  );
}

const VERDICT_LABEL: Record<Verdict, string> = { buy: "✅ 買い得", skip: "— 見送り", early: "⏰ 朝イチで乗るので不要" };

function ValueLine({ v }: { v: PassValue }) {
  return (
    <span className={`pass-value v-${v.verdict}`}>
      <strong>{VERDICT_LABEL[v.verdict]}</strong>
      {v.verdict !== "early" && (
        <>
          {" "}
          2人 ${v.price}
          {!v.entered && "（例）"}・{v.minutes > 0 ? `${hoursText(v.minutes).replace("約", "")}減` : "差なし"}
          {v.perHour !== null && `・1時間あたり $${Math.round(v.perHour)}`}
        </>
      )}
    </span>
  );
}

/**
 * 時短パスの方針と損得: 日ごとに Multi Pass を使うか、乗り物ごとに Single Pass を買うかを、
 * 2人分の値段・減る並ぶ時間・1時間あたりの値段で比べる（基準は2人で決める）
 */
function PassPanel({
  plan,
  onDay,
  onAll,
  onSingle,
  onPrice,
  onValuePerHour,
  onAdvice,
}: {
  plan: Plan;
  onDay: (date: string, on: boolean) => void;
  onAll: (on: boolean) => void;
  onSingle: (date: string, rideId: string, buy: boolean) => void;
  onPrice: (kind: "multi" | "single", key: string, price: number | null) => void;
  onValuePerHour: (v: number) => void;
  onAdvice: () => void;
}) {
  const singles = singleValues(plan, rideById);
  const buying = singles.filter((x) => x.item.method === "single");
  const mpDays = plan.days.filter((d) => d.multiPass).length;
  const total = passTotals(plan, rideById);
  const vph = valuePerHourOf(plan);
  // 今の作戦どおりに買った場合の合計（2人分）
  const nowPrice =
    plan.days.filter((d) => d.multiPass).reduce((s, d) => s + (multiValue(plan, d.date, rideById)?.price ?? 0), 0) + buying.reduce((s, x) => s + x.value.price, 0);
  return (
    <div className="plan-day pass-panel">
      <h4>🎟 時短パスの損得</h4>
      <Info>
        日ごとに <strong>Multi Pass</strong> を使うか、乗り物ごとに <strong>Single Pass</strong>（対象の5本だけ）を買うかを、2人分の値段と減る並ぶ時間で比べます。朝イチ（開園前入園）で乗るものは Single Pass を買いません。
        <LlStatusNote />
      </Info>
      <label className="vph">
        基準: 2人で並ぶ時間を1時間減らすのに
        <span>
          $
          <input
            type="number"
            inputMode="numeric"
            min={1}
            defaultValue={vph}
            key={vph}
            aria-label="1時間あたりいくらまで払うか（ドル）"
            onBlur={(e) => {
              const n = Number(e.target.value);
              if (Number.isFinite(n) && n > 0 && n !== vph) onValuePerHour(Math.round(n));
            }}
          />
          まで払う
        </span>
      </label>

      <p className="pass-sub">Multi Pass（日ごと。✓ = 使う）</p>
      <ul className="pass-days">
        {plan.days.map((d) => {
          const v = multiValue(plan, d.date, rideById);
          return (
            <li key={d.date}>
              <div className="pass-row">
                <label>
                  <input type="checkbox" checked={d.multiPass === true} onChange={(e) => onDay(d.date, e.target.checked)} />
                  {dayLabel(d.date)} {PARK_SHORT[d.morningPark]}
                </label>
                <PriceInput value={plan.prices?.multi?.[d.date]} placeholder={MULTI_PASS_PRICE_EXAMPLE[d.morningPark]} label={`${dayLabel(d.date)}の Multi Pass の値段`} onSave={(x) => onPrice("multi", d.date, x)} />
              </div>
              {v && v.minutes > 0 && <ValueLine v={v} />}
            </li>
          );
        })}
      </ul>

      {singles.length > 0 && (
        <>
          <p className="pass-sub">Single Pass（乗り物ごと）</p>
          <ul className="pass-days">
            {singles.map((x) => (
              <li key={`${x.date}:${x.ride.id}`}>
                <div className="pass-row">
                  <span className="pass-name">
                    {dayLabel(x.date)} {x.ride.nameJa}
                    <small>{x.item.method === "single" ? "（買う予定）" : x.item.method === "early" ? "（朝イチ）" : "（並ぶ予定）"}</small>
                  </span>
                  {x.item.method !== "early" && (
                    <PriceInput
                      value={plan.prices?.single?.[singleKey(x.date, x.ride.id)]}
                      placeholder={SINGLE_PASS_PRICE_EXAMPLE[x.ride.id] ?? 20}
                      label={`${x.ride.nameJa}の Single Pass の値段`}
                      onSave={(p) => onPrice("single", singleKey(x.date, x.ride.id), p)}
                    />
                  )}
                </div>
                <ValueLine v={x.value} />
                {x.item.method !== "early" && (
                  <button className="mini" onClick={() => onSingle(x.date, x.ride.id, x.item.method !== "single")}>
                    {x.item.method === "single" ? "買わずに並ぶにする" : "Single Pass を買うにする"}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="pass-sum">
        <p>
          今の作戦: Multi Pass <strong>{mpDays}日</strong>・Single Pass <strong>{buying.length}本</strong> ＝ 2人で約 <strong>${nowPrice}</strong>
        </p>
        <p>
          おすすめどおり: Multi Pass {total.multiDays}日・Single Pass {total.singles}本 ＝ 2人で約 <strong>${total.price}</strong>（並ぶ時間 {total.minutes > 0 ? `${hoursText(total.minutes)}減` : "変わらない"}）
        </p>
        <button className="mini primary" onClick={onAdvice}>
          おすすめどおりにする（組み直す）
        </button>
      </div>
      <Info>
        値段は日によって変わります。旅行の21日前（4/10ごろ）から公式アプリ「My Disney Experience」で見られるので、見たら1人分の値段を入れてください。入れるまでは2026年の例（Multi Pass 1人1日 MK$39・EP$32・HS$37・AK$25、Single Pass 1本$20〜25）で計算します（「（例）」と表示）。減る時間はアプリの待ち時間の目安から計算した概算です。
      </Info>
      {mpDays > 0 && (
        <button className="mini" onClick={() => onAll(false)}>
          すべての日で Multi Pass を使わない
        </button>
      )}
    </div>
  );
}

interface PassBuyActions {
  onDay: (date: string, on: boolean) => void;
  onSingle: (date: string, rideId: string, buy: boolean) => void;
  onInsure: (key: string, on: boolean) => void;
  onPrice: (kind: "multi" | "single", key: string, price: number | null) => void;
}

/**
 * 時短パスの購入の表（予約の手順の中）: 5日分すべての日に Multi Pass の行（買う／買わないと理由・この日は買う）、
 * Single Pass（買う・買わない）と保険の Single Pass（朝イチで乗るもの、任意）、値段の入力と合計
 */
function PassBuyTable({ plan, checks, hours, act }: { plan: Plan; checks: Checks; hours: HoursFeed | null; act: PassBuyActions }) {
  const singles = singleValues(plan, rideById);
  const insured = new Set(plan.insureSingle ?? []);
  let total = 0;
  const rows = plan.days.map((d) => {
    const v = multiValue(plan, d.date, rideById);
    const on = d.multiPass === true;
    if (on && v) total += v.price;
    const t = timeHints(d, rideById, hours);
    const pre = d.items.filter((i) => i.method === "multi").flatMap((i) => {
      const r = rideById(i.rideId);
      return r ? [`${r.multiPassTier === 1 && r.park !== "AK" ? "★" : ""}${r.nameJa} ${t.get(r.id) ? clock(t.get(r.id)!.at) : ""}`] : [];
    });
    const sp = singles.filter((x) => x.date === d.date);
    for (const x of sp) if (x.item.method === "single" || (x.item.method === "early" && insured.has(singleKey(d.date, x.ride.id)))) total += x.value.price;
    return { d, v, on, pre, sp };
  });
  const done = (id: string): boolean => checks[id] !== undefined;
  return (
    <div className="pass-buy">
      <p className="pass-sub">日ごとに買うものを決める（ここで切り替えると、作戦の乗り方もその場で替わります）</p>
      <ul className="pb-days">
        {rows.map(({ d, v, on, pre, sp }) => (
          <li key={d.date}>
            <div className="pb-head">
              <strong>
                {dayLabel(d.date)} {PARK_SHORT[d.morningPark]}
              </strong>
              <PriceInput value={plan.prices?.multi?.[d.date]} placeholder={MULTI_PASS_PRICE_EXAMPLE[d.morningPark]} label={`${dayLabel(d.date)}の Multi Pass の値段`} onSave={(x) => act.onPrice("multi", d.date, x)} />
            </div>
            <div className={on ? "pb-row buy" : "pb-row"}>
              <span className="pb-kind">Multi Pass</span>
              <span className="pb-what">
                {on ? (
                  <>
                    <strong>✅ 買う</strong>
                    {v && `（2人 $${v.price}${v.entered ? "" : "（例）"}）`}
                    {v && v.verdict === "skip" && v.perHour !== null && <small className="pb-warn">割高（1時間あたり ${Math.round(v.perHour)}）</small>}
                    {done(`mp:${d.date}`) && <small className="pb-done">✓ 済</small>}
                    {pre.length > 0 && <small className="pb-pre">事前予約: {pre.join(" ／ ")}</small>}
                  </>
                ) : (
                  <>
                    <strong>— 買わない</strong>
                    {v && v.minutes > 0 && v.perHour !== null && <small>（{v.verdict === "buy" ? "お得" : "見送り"}: 2人 ${v.price}・1時間あたり ${Math.round(v.perHour)}）</small>}
                    {v && v.verdict === "buy" && <small className="pb-warn">🟡 Multi Pass がお得（2人 ${v.price}）</small>}
                    {(!v || v.minutes === 0) && <small>（Multi Pass で短くなる予定なし）</small>}
                  </>
                )}
              </span>
              <button className="mini" onClick={() => act.onDay(d.date, !on)}>
                {on ? "この日は買わない" : "この日は買う"}
              </button>
            </div>
            {sp.map((x) => {
              const key = singleKey(d.date, x.ride.id);
              const early = x.item.method === "early";
              const buy = x.item.method === "single";
              const ins = early && insured.has(key);
              return (
                <div key={key} className={buy || ins ? "pb-row buy" : "pb-row"}>
                  <span className="pb-kind">{early ? "保険（任意）" : "Single Pass"}</span>
                  <span className="pb-what">
                    <strong>
                      {buy || ins ? "✅ 買う" : early ? "朝イチで乗る" : "— 買わない"}: {x.ride.nameJa}
                    </strong>
                    {early ? (
                      <small>（故障で朝イチに乗れなかったときの保険。2人 ${x.value.price}{x.value.entered ? "" : "（例）"}）</small>
                    ) : (
                      <small>
                        （2人 ${x.value.price}
                        {x.value.entered ? "" : "（例）"}・{hoursText(x.value.minutes).replace("約", "")}短く{x.value.perHour !== null ? `・1時間あたり $${Math.round(x.value.perHour)}` : ""}）
                      </small>
                    )}
                    {!early && !buy && x.value.verdict === "buy" && <small className="pb-warn">🟡 買い得</small>}
                    {(done(`sp:${d.date}:${x.ride.id}`) || done(`spo:${d.date}:${x.ride.id}`)) && <small className="pb-done">✓ 済</small>}
                  </span>
                  <span className="pb-act">
                    <PriceInput value={plan.prices?.single?.[key]} placeholder={SINGLE_PASS_PRICE_EXAMPLE[x.ride.id] ?? 20} label={`${x.ride.nameJa}の Single Pass の値段`} onSave={(pr) => act.onPrice("single", key, pr)} />
                    <button className="mini" onClick={() => (early ? act.onInsure(key, !ins) : act.onSingle(d.date, x.ride.id, !buy))}>
                      {buy || ins ? "買わない" : "買う"}
                    </button>
                  </span>
                </div>
              );
            })}
          </li>
        ))}
      </ul>
      <p className="pb-total">
        買う予定の合計: 2人で約 <strong>${Math.round(total * (1 + SALES_TAX))}</strong>（税込み目安。税抜き ${total}）
      </p>
      <Info>
        値段は旅行の21日前（4/10〜4/14）から公式アプリ「My Disney Experience」で見られます。見えたら1人分を入れてください（入れるまでは2026年の例）。判定の基準（2人で1時間あたりいくらまで払うか）は「⚙ 調整 → 🎟 時短パス」で変えられます。買ったら、下の手順の「済」を押してください。
      </Info>
    </div>
  );
}

/** パークごとの時短パスの対象一覧（公式サイトで確認した内容） */
function LightningLaneGuide() {
  const kinds: LlKind[] = ["singleOnly", "multiTier1", "multi"];
  return (
    <details className="plan-day ll-guide">
      <summary>
        <strong>📋 時短パスで乗れる乗り物の一覧</strong>
        <span className="note">（公式サイトで{llStatus.checkedAt ?? LL_VERIFIED_AT}に確認）</span>
      </summary>
      <LlStatusNote />
      <p className="note">
        Multi Pass（1日ごとに買う。事前予約3本＋使ったら追加予約）と Single Pass（1本ずつ買う）は<strong>別物</strong>です。Single Pass専用の乗り物は、Multi Passを持っていても時短の列には入れません。
      </p>
      {PARKS.map((p) => (
        <div key={p.id} className="ll-park">
          <h4>{p.nameJa}</h4>
          {kinds.map((k) => {
            const list = RIDES.filter((r) => r.park === p.id && r.kind === "ride" && llKind(r) === k);
            if (list.length === 0) return null;
            return (
              <p key={k}>
                <span className={`ll ll-${k}`}>{k === "multi" && p.id === "AK" ? "Multi Pass（ティアなし）" : LL_SHORT[k]}</span> {list.map((r) => r.nameJa).join("、")}
              </p>
            );
          })}
        </div>
      ))}
      <p className="note">ここに載っていない乗り物は、{LL_LONG.none}。対象は出発前（3月末）にもう一度確認します。</p>
    </details>
  );
}

/** その日に回るパークごとの地図と動線（押すと開く） */
function DayMap({ day, rankOf }: { day: DayPlan; rankOf: (id: string) => Rank | undefined }) {
  const [open, setOpen] = useState(false);
  const parks = [...new Set([day.morningPark, day.eveningPark])];
  if (day.items.length === 0) return null;
  return (
    <>
      <button className="map-toggle" onClick={() => setOpen(!open)}>
        🗺 {open ? "地図と動線をとじる" : "地図と動線を見る"}
      </button>
      {open && (
        <>
          {parks.map((park) => (
            <div key={park}>
              <p className={`plan-at park-${park}`}>📍 {parkName(park)}</p>
              <ParkMap park={park} items={day.items.filter((i) => rideById(i.rideId)?.park === park)} rankOf={rankOf} />
            </div>
          ))}
          <p className="note">🔁 午前・午後の乗り物は、いつも自動で「近い順」に並べています（手で午前／午後を決めた📌は動かしません）。</p>
        </>
      )}
    </>
  );
}

/** 事前の予約・購入が必要なもの（作戦から自動で作る）。済んだらチェック（2人で共有） */
type NeedFilter = "ALL" | Necessity | "optional";

const NEED_FILTERS: readonly { id: NeedFilter; label: string }[] = [
  { id: "ALL", label: "すべて" },
  { id: "both", label: "必須" },
  { id: "one", label: "ほぼ必須" },
  { id: "none", label: "できれば" },
  { id: "optional", label: "任意（保険）" },
];

function ReservationPanel({
  plan,
  checks,
  onCheck,
  votes,
  onZukan,
  hours,
  onGotTime,
  pass,
}: {
  plan: Plan;
  checks: Checks;
  onCheck: (id: string, done: boolean) => void;
  onGotTime: (id: string, rideId: string, hm: string | null) => void;
  votes: AllVotes;
  onZukan: (rideId: string, anchor: string) => void;
  hours: HoursFeed | null;
  pass: PassBuyActions;
}) {
  const [need, setNeed] = useState<NeedFilter>("ALL");
  const steps = bookingSteps(plan, rideById, hours).map((st) => ({ ...st, tasks: st.tasks.map((t) => ({ ...t, need: necessityOf(t.rideIds, votes) })) }));
  const all = steps.flatMap((st) => st.tasks).filter((t) => t.kind !== "prep");
  if (all.length === 0) return null;
  const match = (t: (typeof all)[number]): boolean =>
    need === "ALL" ? true : t.kind === "prep" ? false : need === "optional" ? t.kind === "singleOptional" : t.kind !== "singleOptional" && t.need === need;
  const countOf = (f: NeedFilter): number => (f === "ALL" ? all.length : f === "optional" ? all.filter((t) => t.kind === "singleOptional").length : all.filter((t) => t.kind !== "singleOptional" && t.need === f).length);
  // 予約する順番の番号は、済んだものを含めた通し番号（順番が変わらないように）
  const orderOf = new Map(steps.flatMap((st) => st.tasks).map((t, k) => [t.id, k + 1]));
  type Task = (typeof steps)[number]["tasks"][number];
  const taskItem = (t: Task) => {
    const done = checks[t.id];
    return (
      <li key={t.id} id={`rsv-${t.id}`} className={done ? "rsv-item is-done" : "rsv-item"}>
        <label className="rsv-check">
          <input type="checkbox" checked={done !== undefined} onChange={(e) => onCheck(t.id, e.target.checked)} />
          <span className="rsv-main">
            <span className="rsv-title">
              <span className="rsv-order">{orderOf.get(t.id)}.</span> {t.title}
            </span>
            <span className="rsv-tags">
              {t.kind === "dining" && isHardToBook(t.rideIds[0] ?? "") && <span className="hard">🔥 取りにくい</span>}
              {t.kind !== "singleOptional" && t.kind !== "prep" && <span className={`need need-${t.need}`}>{NECESSITY_LABEL[t.need]}</span>}
              {t.kind === "singleOptional" && <span className="need">任意（保険）</span>}
              {t.pick && <span className="rsv-pick">🕐 {t.pick}</span>}
              {done && (
                <span className="rsv-by">
                  ✓ {done.by === "toshi" ? "Toshi" : "妻"}・{new Date(done.at).toLocaleDateString("ja-JP", { month: "numeric", day: "numeric" })}
                </span>
              )}
            </span>
          </span>
        </label>
        {done && canTime(t) && (
          <div className="rsv-got">
            {t.rideIds.map((rid) => (
              <label key={rid}>
                <span>{t.rideIds.length > 1 ? `${rideById(rid)?.nameJa ?? rid}：` : ""}取れた時刻</span>
                <input type="time" value={done.got?.[rid] ?? ""} onChange={(e) => onGotTime(t.id, rid, e.target.value || null)} />
              </label>
            ))}
            {!done.got && <small>入れると作戦の時刻に反映されます</small>}
          </div>
        )}
        <details className="rsv-more">
          <summary>くわしく</summary>
          <p>{t.detail}</p>
          {t.opens && <p className="rsv-at">📆 予約する日時: {t.opens}</p>}
          {t.pick && <p className="rsv-at">🕐 選ぶ時間枠: {t.pick}（希望・おすすめ。取れたら上で時刻を入れる）</p>}
          {t.rideIds.length > 0 && (
            <div className="rsv-links">
              {t.rideIds.map((id) => (
                <button key={id} className="link" onClick={() => onZukan(id, `rsv-${t.id}`)}>
                  📖 {rideById(id)?.nameJa ?? id}
                </button>
              ))}
            </div>
          )}
        </details>
      </li>
    );
  };
  // 最初に開いておく段: まだのものが残っている最初の段（絞り込み中は全部）
  const firstOpen = steps.find((st) => st.tasks.some((t) => checks[t.id] === undefined && t.kind !== "singleOptional"))?.id;
  return (
    <div className="rsv-view" id="plan-rsv">
      <div className="chips wrap rsv-filter" role="group" aria-label="必須度で絞り込む">
        {NEED_FILTERS.map((f) => (
          <button key={f.id} aria-pressed={need === f.id} className={need === f.id ? "chip on" : "chip"} onClick={() => setNeed(f.id)}>
            {f.label}
            <span className="vs-num">{countOf(f.id)}</span>
          </button>
        ))}
      </div>
      <details className="rsv-legend">
        <summary>ⓘ 必須度の意味</summary>
        <p className="note">必須＝2人とも「絶対」／ほぼ必須＝1人が「絶対」／できれば＝「絶対」と答えた人はいない（乗りたい・どちらでも）／任意＝朝イチで乗る予定の保険。作戦を変えると、この一覧も自動で変わります（チェックは残ります）。🔥の店は一般的な傾向です。</p>
      </details>

      {steps.map((st, i) => {
        const shown = st.tasks.filter(match);
        if (need !== "ALL" && shown.length === 0) return null;
        const open = shown.filter((t) => checks[t.id] === undefined);
        const doneList = shown.filter((t) => checks[t.id] !== undefined);
        const countable = st.tasks.filter((t) => t.kind !== "singleOptional");
        const doneCount = countable.filter((t) => checks[t.id] !== undefined).length;
        const doneAll = countable.length > 0 && doneCount === countable.length;
        const left = st.at ? daysUntil(st.at) : null;
        return (
          <details key={st.id} className={doneAll ? "rsv-step is-done" : "rsv-step"} open={need !== "ALL" || st.id === firstOpen}>
            <summary>
              <span className="rsv-step-no">{STEP_NO[i] ?? i + 1}</span>
              <span className="rsv-step-head">
                <strong>{st.title}</strong>
                <small>
                  🕗 {st.when}
                  {left !== null && <span className="rsv-left">{left > 0 ? `あと${left}日` : "受付中"}</span>}
                </small>
              </span>
              {countable.length > 0 && <span className={doneAll ? "rsv done" : "rsv todo"}>{doneAll ? "✓ 済み" : `${doneCount}/${countable.length}`}</span>}
            </summary>
            {st.tips.length > 0 && (
              <details className="rsv-tips-box">
                <summary>💡 やり方のコツ（{st.tips.length}）</summary>
                <ul className="rsv-tips">
                  {st.tips.map((tip) => (
                    <li key={tip}>{tip}</li>
                  ))}
                </ul>
              </details>
            )}
            {open.length > 0 && <ol className="rsv-list">{open.map(taskItem)}</ol>}
            {doneList.length > 0 && (
              <details className="rsv-done-box">
                <summary>✓ 済んだもの {doneList.length}件（取れた時刻はここで入れる）</summary>
                <ol className="rsv-list">{doneList.map(taskItem)}</ol>
              </details>
            )}
            {st.id === "ll" && <PassBuyTable plan={plan} checks={checks} hours={hours} act={pass} />}
            {st.notes.length > 0 && (
              <ul className="rsv-notes">
                {st.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
          </details>
        );
      })}
    </div>
  );
}

const shortDay = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
const PARK_SHORT: Record<ParkId, string> = { MK: "マジック", EP: "エプコット", HS: "スタジオ", AK: "アニマル" };

/** 取れた時刻を入れられる予約（食事・Single Pass・Multi Pass の事前予約） */
const canTime = (t: { kind: string; rideIds: string[] }): boolean => (t.kind === "dining" || t.kind === "single" || t.kind === "multi") && t.rideIds.length > 0;

const STEP_NO = ["①", "②", "③", "④", "⑤", "⑥"];

function CrowdBadge({ park, date, crowd }: { park: ParkId; date: string; crowd: CrowdFeed | null }) {
  const c = crowdInfo(park, date, crowd);
  return (
    <p className={`crowd-badge crowd-${c.level}`}>
      {CROWD_ICON[c.level]} 混雑予想{c.basis === "estimate" ? "（推定）" : ""}: <strong>{CROWD_LABEL[c.level]}</strong>
      <small>（{c.reasons.join("・")}）</small>
    </p>
  );
}

const RANK_JA = ["第1優先", "第2優先", "第3優先", "第4優先"];

/** 本命パークの優先順位（第1〜第4）。上の優先ほど混雑予想の低い日に置き、予備日も優先する */
function FocusPicker({
  value,
  onChange,
  plan,
  crowd,
  fixed,
  onPick,
  onClearFixed,
}: {
  value: readonly ParkId[];
  onChange: (p: ParkId[]) => void;
  plan: Plan | null;
  crowd: CrowdFeed | null;
  fixed: FixedParks;
  onPick: (date: string, park: ParkId) => void;
  onClearFixed: () => void;
}) {
  const set = (rank: number, park: ParkId | ""): void => {
    const slots: (ParkId | "")[] = [0, 1, 2, 3].map((i) => value[i] ?? "");
    const prev = slots[rank] ?? "";
    // 同じパークが別の順位にあれば入れ替える
    const other = park ? slots.indexOf(park) : -1;
    if (other >= 0) slots[other] = prev;
    slots[rank] = park;
    onChange(slots.filter((p): p is ParkId => p !== ""));
  };
  const days = TRIP.parkDays;
  return (
    <div className="focus-picker">
      <p className="note">行きたい順に選んでください。第1優先ほど空いている日に置きます（予備日も第1優先のパークを優先）。</p>
      <div className="focus-ranks">
        {[0, 1, 2, 3].map((i) => (
          <label key={i}>
            <span>{RANK_JA[i]}</span>
            <select value={value[i] ?? ""} onChange={(e) => set(i, e.target.value as ParkId | "")} disabled={i > value.length}>
              <option value="">決めない</option>
              {PARKS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nameJa}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <table className="crowd-table">
        <caption>混雑予想（{CROWD_ICON.low}空き気味 {CROWD_ICON.mid}ふつう {CROWD_ICON.high}混む {CROWD_ICON.peak}とても混む）</caption>
        <thead>
          <tr>
            <th></th>
            {PARKS.map((p) => (
              <th key={p.id}>{PARK_SHORT[p.id]}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {days.map((date) => {
            const day = plan?.days.find((d) => d.date === date);
            return (
              <tr key={date}>
                <th>{dayLabel(date)}</th>
                {PARKS.map((p) => {
                  const c = crowdInfo(p.id, date, crowd);
                  const mine = day?.morningPark === p.id;
                  const pinned = fixed[date] === p.id;
                  return (
                    <td key={p.id} className={`${mine ? "mine" : ""}${pinned ? " pinned" : ""}`}>
                      <button
                        className="crowd-cell"
                        title={c.reasons.join("・")}
                        aria-pressed={mine}
                        aria-label={`${dayLabel(date)}を${p.nameJa}の日にする（${CROWD_LABEL[c.level]}）`}
                        onClick={() => onPick(date, p.id)}
                      >
                        {pinned ? "📌" : CROWD_ICON[c.level]}
                        <small>
                          {CROWD_LABEL[c.level]}
                          {crowd && c.basis === "estimate" && "*"}
                        </small>
                      </button>
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
      {plan && (
        <p className="note">
          枠で囲んだところが、今の作戦で行くパークです。<strong>マスを押すと、その日をそのパークに決められます（📌）。</strong>作戦全体（乗り物・食事・時刻・事前予約）がすぐ組み直されます。もう一度押すと自動に戻ります。
        </p>
      )}
      {Object.keys(fixed).length > 0 && (
        <button className="mini" onClick={onClearFixed}>
          📌 手で決めた日をすべて自動に戻す（{Object.keys(fixed).length}日）
        </button>
      )}
      {crowd ? (
        <p className="note crowd-src">
          📊 出典:{" "}
          <a href={crowd.source.url} target="_blank" rel="noreferrer">
            {crowd.source.name}
          </a>
          （{crowd.fetchedAt}取得。{crowd.method}）。値のないところ（*）は一般的な傾向からの推定です。
        </p>
      ) : (
        <p className="note crowd-src">
          ⚠️ まだ混雑予想サイトの値を取り込めていないため、一般的な傾向から作った推定です（土曜がいちばん混み水曜がいちばん空く、エプコットはフラワー＆ガーデンの週末が混む、5/4はスタジオがスター・ウォーズの日で混む。参考:{" "}
          <a href={CROWD_SOURCE.url} target="_blank" rel="noreferrer">
            {CROWD_SOURCE.label}
          </a>
          ）。
        </p>
      )}
    </div>
  );
}

/** 作戦から外したもの（2人で共有）。元の日・時間に戻せる */
function ExcludedList({ plan, rankOf, onRestore }: { plan: Plan; rankOf: (id: string) => Rank | undefined; onRestore: (ids: string[]) => void }) {
  const list = plan.excluded ?? [];
  if (list.length === 0) return null;
  return (
    <details className="plan-day excluded-list">
      <summary>
        <strong>🗑 外したもの（{list.length}件）</strong>
        <span className="note">作り直しても入りません。押すと元に戻せます</span>
      </summary>
      <ul className="plan-items">
        {list.map((e) => {
          const r = rideById(e.rideId);
          if (!r) return null;
          const rank = rankOf(e.rideId);
          return (
            <li key={e.rideId} className="excluded-row">
              <div>
                {rank && <span className={`plan-rank rank-${rank}`}>{rank}</span>} <strong>{r.nameJa}</strong>
                <small>
                  {e.date ? `元: ${dayLabel(e.date)} ${SLOT_NAMES[e.slot]}` : "どの日にも入っていなかったもの（まとめて外した）"}
                  {e.by && `・${e.by === "toshi" ? "Toshi" : "妻"}が外した`}
                  {e.at > 0 && `（${new Date(e.at).toLocaleDateString("ja-JP")}）`}
                </small>
              </div>
              <button className="mini" onClick={() => onRestore([e.rideId])}>
                ↩ 戻す
              </button>
            </li>
          );
        })}
      </ul>
      <button
        className="link"
        onClick={() => {
          if (window.confirm(`外した${list.length}件を、すべて元の日・時間に戻します。よろしいですか？`)) onRestore(list.map((e) => e.rideId));
        }}
      >
        すべて元に戻す
      </button>
    </details>
  );
}
