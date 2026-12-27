/** アプリ名のロゴ（英字の小見出し＋「ぞうたん／Disney Tour」の2段組み） */
export function TitleLockup({ center = false }: { center?: boolean }) {
  return (
    <div className={center ? "title-lockup center" : "title-lockup"}>
      <span className="eyebrow">Walt Disney World 2027</span>
      <h1 aria-label="ぞうたん Disney Tour">
        <span className="t1">ぞうたん</span>
        <span className="t2 latin">Disney Tour</span>
      </h1>
    </div>
  );
}
