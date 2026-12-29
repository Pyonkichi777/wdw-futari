import { LL_VERIFIED_AT } from "../lib/lightningLane";
import { llStatus } from "../lib/llLive";
import { eeStatus } from "../lib/eeLive";

const LL_NAME = { single: "Single Pass専用", multi: "Multi Pass", none: "時短パスなし" } as const;

/** 時短パスの対象を公式でいつ確かめたか。アプリのデータから変わったもの・公式の注記（休止など）も出す */
export function LlStatusNote() {
  const at = llStatus.checkedAt ?? LL_VERIFIED_AT;
  const feed = llStatus.feed;
  return (
    <div className="ll-status">
      <small className="note">
        時短パスの対象は、ディズニー公式の「Lightning Lane Passes」のページで <strong>{at}</strong> に確認したものです{llStatus.checkedAt ? "（毎朝の巡回で最新に更新）" : ""}。
      </small>
      {llStatus.changes.length > 0 && (
        <ul className="ll-changes">
          {llStatus.changes.map((c) => (
            <li key={c.ride.id}>
              🔄 {c.ride.nameJa}: {LL_NAME[c.from.ll]}
              {c.from.ll === "multi" ? (c.from.tier === 1 ? " ティア1" : " ティア2") : ""} → <strong>{LL_NAME[c.to.ll]}{c.to.ll === "multi" ? (c.to.tier === 1 ? " ティア1" : " ティア2") : ""}</strong>（公式に合わせました）
            </li>
          ))}
        </ul>
      )}
      <small className="note">
        開園前入園（直営ホテルの宿泊者が開園30分前から入れる）の対象は、公式の「Early Theme Park Entry」のページで <strong>{eeStatus.checkedAt ?? "2026-12-29"}</strong> に確認したものです{eeStatus.checkedAt ? "（毎朝の巡回で最新に更新）" : ""}。
      </small>
      {eeStatus.changes.length > 0 && (
        <ul className="ll-changes">
          {eeStatus.changes.map((c) => (
            <li key={c.ride.id}>
              🌅 {c.ride.nameJa}: 開園前入園の<strong>{c.to ? "対象になりました" : "対象から外れました"}</strong>（公式に合わせました）
            </li>
          ))}
        </ul>
      )}
      {feed && feed.notes.length > 0 && (
        <ul className="ll-changes">
          {feed.notes.map((n) => (
            <li key={`${n.name}:${n.note}`}>
              📌 公式の注記: {n.name} — {n.note}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
