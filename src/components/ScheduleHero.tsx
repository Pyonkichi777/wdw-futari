import { TRIP } from "../data/trip";
import type { DayPlan } from "../lib/plan";
import { areaRuns, milestones, scheduleTiles, tripDayNumber } from "../lib/schedule";

interface Props {
  days: readonly DayPlan[];
  /** オーランドの今日（"2027-05-02"）。旅の間はそのマスを光らせる */
  today: string;
  /** パークの日のマスを押したとき（その日のカードへ飛ぶ） */
  onJump: (iso: string) => void;
}

/** 作戦の一番上に出す、旅の全体スケジュール（12日間を1列で見渡す） */
export function ScheduleHero({ days, today, onJump }: Props) {
  const tiles = scheduleTiles(days);
  const runs = areaRuns(tiles);
  const nth = tripDayNumber(today);
  const next = milestones(new Date()).filter((m) => m.daysLeft >= 0);
  const parkCount = TRIP.parkDays.length;

  return (
    <section className="sched-hero" aria-label="旅の全体スケジュール">
      <header className="sched-head">
        <p className="sched-kicker">FLORIDA 2027 · THE GRAND TOUR</p>
        <h2 className="sched-title">旅の全体スケジュール</h2>
        <p className="sched-stats">
          <span>
            <b>{tiles.length}</b>日間
          </span>
          <span>
            パーク<b>{parkCount}</b>日
          </span>
          <span>
            <b>{runs.filter((r) => r.area !== "帰国").length}</b>都市
          </span>
          {nth !== null && (
            <span className="sched-now">
              いま<b>{nth}</b>日目
            </span>
          )}
        </p>
      </header>

      <div className="sched-scroll">
        <div className="sched-grid" style={{ gridTemplateColumns: `repeat(${tiles.length}, var(--sched-col))` }}>
          {runs.map((r, i) => (
            <div key={`${r.area}-${i}`} className={`sched-area sched-area-${i % 4}`} style={{ gridColumn: `span ${r.span}` }}>
              {r.area}
            </div>
          ))}
          {tiles.map((t) => {
            const cls = `sched-tile kind-${t.kind}${t.park ? ` park-${t.park}` : ""}${t.iso === today ? " is-today" : ""}`;
            const body = (
              <>
                <span className="sched-date">
                  {t.md}
                  <small>{t.wd}</small>
                </span>
                <span className="sched-dot" aria-hidden="true" />
                <span className="sched-icon" aria-hidden="true">
                  {t.icon}
                </span>
                <strong className="sched-name">{t.title}</strong>
                <small className="sched-sub">{t.sub}</small>
              </>
            );
            return t.jump ? (
              <button key={t.iso} className={cls} onClick={() => onJump(t.iso)} aria-label={`${t.md} ${t.title}の作戦へ`}>
                {body}
              </button>
            ) : (
              <div key={t.iso} className={cls}>
                {body}
              </div>
            );
          })}
        </div>
      </div>
      <p className="sched-hint">← 横にスクロール。パークの日を押すと、その日の作戦へ</p>

      {next.length > 0 && (
        <ol className="sched-miles" aria-label="出発までの大事な日">
          {next.map((m, i) => (
            <li key={m.label} className={i === 0 ? "is-next" : undefined}>
              <span className="mile-label">{m.label}</span>
              <span className="mile-when">
                {m.at.toLocaleDateString("ja-JP", { month: "numeric", day: "numeric", weekday: "short", timeZone: "Asia/Tokyo" })}
              </span>
              <span className="mile-left">{m.daysLeft === 0 ? "今日！" : `あと${m.daysLeft}日`}</span>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
