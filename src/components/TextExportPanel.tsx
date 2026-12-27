import { useState, type ReactNode } from "react";

interface Props {
  /** ページ内リンク用の id */
  id: string;
  /** 折りたたみの見出し */
  title: string;
  /** 共有するときの件名・保存するファイル名の頭 */
  name: string;
  children: ReactNode;
  /** 押したときに文字を作る（最新の内容で書き出すため） */
  getText: () => string;
}

/** 文字だけにして書き出す（コピー・メモなどに共有・ファイルに保存）。作戦の控えと合意リストの書き出しで共通 */
export function TextExportPanel({ id, title, name, children, getText }: Props) {
  const [msg, setMsg] = useState<string | null>(null);
  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(getText());
      setMsg("📋 コピーしました。メモアプリやチャットに貼り付けてください");
    } catch {
      setMsg("コピーできませんでした。「ファイルに保存」を使ってください");
    }
  };
  const share = async (): Promise<void> => {
    try {
      await navigator.share({ title: name, text: getText() });
    } catch {
      // 共有を閉じただけのときは何もしない
    }
  };
  const download = (): void => {
    const url = URL.createObjectURL(new Blob([getText()], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `${name}_${new Date().toISOString().slice(0, 10)}.txt`;
    a.click();
    URL.revokeObjectURL(url);
    setMsg("💾 ファイルに保存しました（「ファイル」アプリなどで開けます）");
  };
  return (
    <details className="plan-day text-panel" id={id}>
      <summary>
        <strong>{title}</strong>
      </summary>
      <p className="note">{children}</p>
      <div className="text-actions">
        <button className="mini" onClick={() => void copy()}>
          コピー
        </button>
        {typeof navigator !== "undefined" && "share" in navigator && (
          <button className="mini" onClick={() => void share()}>
            メモなどに共有
          </button>
        )}
        <button className="mini" onClick={download}>
          ファイルに保存
        </button>
      </div>
      {msg && <p className="snap-msg">{msg}</p>}
    </details>
  );
}
