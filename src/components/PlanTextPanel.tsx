import { rideById } from "../data/rides";
import type { Checks } from "../lib/checks";
import type { HoursFeed } from "../lib/hours";
import type { Plan } from "../lib/plan";
import { planToText } from "../lib/planText";
import { TextExportPanel } from "./TextExportPanel";

/** 電波がないときのために、作戦を文字で控える（コピー・メモに共有・ファイルに保存） */
export function PlanTextPanel({ plan, checks, hours }: { plan: Plan; checks: Checks; hours: HoursFeed | null }) {
  if (plan.days.length === 0) return null;
  return (
    <TextExportPanel id="plan-text" title="📋 作戦を文字で控える（電波がないとき用）" name="作戦の控え" getText={() => planToText(plan, checks, rideById, hours, new Date())}>
      日ごとの予定・目安時刻・取れた予約の時刻・予約の状況を、文字だけにして端末に控えます。アプリは前に開いた作戦を端末に残しますが、念のため出発前と作戦を変えたときに控えておくと安心です。控えた後の変更は入らないので、控えた日時を書き込みます。
    </TextExportPanel>
  );
}
