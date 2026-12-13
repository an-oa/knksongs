import { isImeComposingKeyEvent } from "./ime-key-event.mjs";

/**
 * フォーカスを移す Tab の操作かを判定する。Shift+Tab も含む。
 * Playwright 同梱の Linux 版 WebKit は、OS から押した Shift+Tab の key を "Unidentified" にして届け、code は "Tab" にする。
 * key だけで判定すると、この Shift+Tab では、サイドバーの中を回す処理などが働かず、フォーカスがページの外へ出る。
 * key が分かるときは key に従い、キーの配置を変えて Tab の位置に別のキーを割り当てた場合は Tab として扱わない。
 * かな漢字変換の途中の Tab は、予測の候補を選ぶなど変換の側で扱う操作なので、Tab として扱わない。
 * Ctrl を押しながらの Tab は、ブラウザのタブの切り替えなどに使い、Chromium・Firefox・WebKit のどれも、ページの中のフォーカスを
 * 動かさないので、Tab として扱わない。この WebKit は、Ctrl+Shift+Tab も key を "Unidentified" にして届ける。
 * Alt（Mac の Option）を押しながらの Tab は、Safari などで、リンクも含めてフォーカスを動かす操作なので、Tab として扱う。
 * @param event キー入力のイベント
 * @returns フォーカスを移す Tab の操作なら true
 */
export function isTabKeyEvent(event: Pick<KeyboardEvent, "key" | "code" | "isComposing" | "keyCode" | "ctrlKey">): boolean {
    if (isImeComposingKeyEvent(event) || event.ctrlKey) return false;
    return event.key === "Tab" || (event.key === "Unidentified" && event.code === "Tab");
}
