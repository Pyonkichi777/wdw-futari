/** アプリ名のロゴ（英字の小見出し＋日本語の2段組み） */
export function TitleLockup({ center = false }: { center?: boolean }) {
  return (
    <div className={center ? "title-lockup center" : "title-lockup"}>
      <span className="eyebrow">Zoutan Disney Tour</span>
      <h1 aria-label="ぞうたんディズニーツアー">
        <span className="t1">ぞうたん</span>
        <span className="t2">ディズニーツアー</span>
      </h1>
    </div>
  );
}
