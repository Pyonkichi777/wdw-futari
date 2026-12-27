import { useState } from "react";
import { SLOT_LABEL, type Method, type Plan, type Slot } from "../lib/plan";
import type { Ride } from "../types";
import { ItemEditor } from "./PlanScreen";

const md = (iso: string): string => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;

/** 図鑑のカードから、作戦の好きな日・時間に入れる（合意リストになくても入れる。組み直しても残る） */
export function PlanAdd({
  ride,
  plan,
  onAdd,
  onGoPlan,
}: {
  ride: Ride;
  plan: Plan;
  onAdd: (to: { date: string; slot: Slot; method: Method }) => void;
  onGoPlan: (date: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState<string | null>(null);
  if (plan.days.length === 0) return <p className="plan-add-note">🗺 作戦を作ると、ここから作戦に入れられます</p>;
  const day = plan.days.find((d) => d.items.some((i) => i.rideId === ride.id));
  const item = day?.items.find((i) => i.rideId === ride.id);
  return (
    <div className="plan-add">
      {done ? (
        <p className="plan-add-done">
          ✓ {done}に入れました
          <button className="mini" onClick={() => day && onGoPlan(day.date)}>
            作戦で見る →
          </button>
        </p>
      ) : day && item && !open ? (
        <p className="plan-add-where">
          🗺 作戦: {md(day.date)} {SLOT_LABEL[item.slot]}
          {item.forced && "（手で追加）"}
          <button className="mini" onClick={() => onGoPlan(day.date)}>
            見る
          </button>
          <button className="mini" onClick={() => setOpen(true)}>
            変える
          </button>
        </p>
      ) : !open ? (
        <button className="plan-add-btn" onClick={() => setOpen(true)}>
          🗺 作戦に入れる
        </button>
      ) : null}
      {open && (
        <div className="plan-add-box">
          <p className="plan-add-help">
            入れる日・時間・乗り方を選んでください。合意リストにないものや、片方が「乗らない」と答えたものも入れられます。手で入れたものは「作戦を組み直す」でも消えません。
          </p>
          <ItemEditor
            ride={ride}
            days={plan.days}
            current={day && item ? { date: day.date, slot: item.slot, method: item.method } : null}
            onMove={(to) => {
              onAdd(to);
              setOpen(false);
              setDone(`${md(to.date)} ${SLOT_LABEL[to.slot]}`);
            }}
          />
          <button className="mini" onClick={() => setOpen(false)}>
            やめる
          </button>
        </div>
      )}
    </div>
  );
}
