/** 旅の出発（日本出発 2027-04-28。サンフランシスコ経由でフロリダ上陸は4/30）までのカウントダウン */
const DEPART = Date.UTC(2027, 3, 27, 15); // 2027-04-28 00:00 日本時間

export function daysUntilDeparture(now: number = Date.now()): number {
  return Math.ceil((DEPART - now) / 86_400_000);
}

export function Countdown() {
  const days = daysUntilDeparture();
  if (days > 0) {
    return (
      <p className="countdown">
        出発まで あと<strong>{days}</strong>日
      </p>
    );
  }
  return <p className="countdown">いってらっしゃい！ 楽しい旅を ✨</p>;
}
