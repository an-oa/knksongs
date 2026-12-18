/**
 * E2E の失敗を調べるための記録を束ねた test を作る。スペックは、@playwright/test の test の代わりに、ここの test を使う。
 * - 入力イベントの event.target、サイドバーの開閉、結果のカードの遷移を、ページの console へ出す（この module の recordInputEvents）。
 * - 結果が期待と異なったテストの後で、アニメーションの状態を JSON の attachment に残す（animation-state.mts）。
 * 記録の読み方は docs/DEVELOPMENT.md の E2E の節にある。
 */
import { test as base } from "@playwright/test";
import { attachAnimationStateOnFailure } from "./animation-state.mts";

/**
 * 入力イベントの event.target と、サイドバーの開閉の進み具合と、結果のカードの遷移を、console へ記録する。
 * page の中で動く関数で、イベントの target を、Playwright の操作の成否とは別に残すために使う。
 * window のキャプチャ段階で記録するので、その要素のハンドラが動いたことは示さない。
 * 記録されたイベントでも、その後 Playwright に遮断されることがある。
 * 記録でタイミングを変えないよう、レイアウトや描画を確定させる処理（elementFromPoint、getBoundingClientRect、
 * getComputedStyle など）は呼ばない。
 * @param options logCardTransitions が true のときだけ、結果のカードの遷移を記録する
 */
function recordInputEvents(options: { logCardTransitions: boolean }): void {
    if (window !== window.top) return;

    /** 要素を、タグ名・class・曲のキーと、id を持つ直近の祖先で表す。 */
    const describe = (target: EventTarget | null): string => {
        if (!(target instanceof Element)) return String(target);
        const className = target.getAttribute("class");
        const songKey = target.getAttribute("data-song-key");
        const owner = target.closest("[id]");
        return `${target.nodeName.toLowerCase()}${className ? `.${className.split(/\s+/).join(".")}` : ""}`
            + `${songKey ? `[${songKey}]` : ""} in #${owner?.id ?? "-"}`;
    };

    /** 記録した時点の、サイドバーの開閉状態を表す。 */
    const describeSidebar = (): string => {
        const sidebar = document.getElementById("sidebar");
        if (!sidebar) return "sidebar=none";
        return `active=${sidebar.classList.contains("active")} popover=${sidebar.matches(":popover-open")}`;
    };

    const log = (event: Event, detail: string): void => {
        console.log(`[input] ${event.timeStamp.toFixed(1)} ${event.type} ${detail} ${describeSidebar()}`);
    };

    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click", "pointercancel"]) {
        window.addEventListener(type, (event) => {
            const { clientX, clientY, detail, isTrusted } = event as MouseEvent;
            log(event, `${describe(event.target)} xy=${Math.round(clientX)},${Math.round(clientY)} detail=${detail} trusted=${isTrusted}`);
        }, true);
    }
    // beforetoggle は showPopover() / hidePopover() の中で同期して届くので、呼び出しの時点が分かる。
    for (const type of ["beforetoggle", "toggle"]) {
        window.addEventListener(type, (event) => {
            if (!(event.target instanceof Element) || event.target.id !== "sidebar") return;
            const { oldState, newState } = event as ToggleEvent;
            log(event, `${oldState}->${newState}`);
        }, true);
    }
    // 結果のカードの遷移は、ホバーのほか、テーマの切り替えなどでも起きる。経過時間は秒で、行の先頭の時刻はミリ秒。
    // 同じカードの同じプロパティで、ホバーを付ける遷移と外す遷移が続けて起きるので、曲のキー・プロパティ・順序で照らし合わせる。
    for (const type of ["transitionrun", "transitionend", "transitioncancel"]) {
        window.addEventListener(type, (event) => {
            const { propertyName, elapsedTime } = event as TransitionEvent;
            if (!(event.target instanceof Element)) return;
            if (event.target.classList.contains("sidebar-sheet")) {
                if (propertyName === "transform") log(event, propertyName);
            } else if (options.logCardTransitions && event.target.classList.contains("song-card")) {
                log(event, `${propertyName} ${describe(event.target)} elapsed=${elapsedTime.toFixed(3)}s`);
            }
        }, true);
    }
}

/**
 * 失敗を調べるための記録を残す test。
 * - inputEventLog: 入力イベントの event.target とサイドバーの開閉を console へ出力する。
 *   出力は trace に残り、trace は失敗したテストだけで保存される。
 *   まれに `#open-sidebar` のクリックが成功と報告されたのにサイドバーが開かない失敗があり、trace だけでは、
 *   イベントの target を見分けられないために入れている。この原因が分かれば、入力イベントとサイドバーの記録は外してよい。
 * - logCardTransitions: `test.use({ logCardTransitions: true })` としたスペックでは、結果のカードの遷移も console へ出力する。
 *   カードが多いと行も多くなるので、既定では出さない。
 * - animationStateOnFailure: 結果が期待と異なったテストの後で、アニメーションの状態を JSON の attachment に残す。
 * カードの遷移とアニメーションの状態は、Firefox で、ドラッグ中に移動元のカードの影の値が戻りきらない失敗があり、
 * 描画の更新が止まったのか、遷移だけが進まなかったのか、遷移の後も値が残ったのかを見分けるために入れている。
 * この原因が分かれば、外してよい。
 */
export const test = base.extend<{ logCardTransitions: boolean; inputEventLog: void; animationStateOnFailure: void }>({
    logCardTransitions: [false, { option: true }],
    inputEventLog: [async ({ context, logCardTransitions }, use) => {
        await context.addInitScript(recordInputEvents, { logCardTransitions });
        await use();
    }, { auto: true }],
    animationStateOnFailure: [async ({ context }, use, testInfo) => {
        await use();
        if (testInfo.status === testInfo.expectedStatus || testInfo.status === "skipped") return;
        await attachAnimationStateOnFailure(context, testInfo);
    }, { auto: true }]
});
