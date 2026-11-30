import { test as base } from "@playwright/test";

/**
 * 入力イベントの event.target と、サイドバーの開閉の進み具合を、console へ記録する。
 * page の中で動く関数で、イベントの target を、Playwright の操作の成否とは別に残すために使う。
 * window のキャプチャ段階で記録するので、その要素のハンドラが動いたことは示さない。
 * 記録されたイベントでも、その後 Playwright に遮断されることがある。
 * 記録でタイミングを変えないよう、レイアウトや描画を確定させる処理（elementFromPoint、getBoundingClientRect、
 * getComputedStyle など）は呼ばない。
 */
function recordInputEvents(): void {
    if (window !== window.top) return;

    /** 要素を、タグ名・class と、id を持つ直近の祖先で表す。 */
    const describe = (target: EventTarget | null): string => {
        if (!(target instanceof Element)) return String(target);
        const className = target.getAttribute("class");
        const owner = target.closest("[id]");
        return `${target.nodeName.toLowerCase()}${className ? `.${className.split(/\s+/).join(".")}` : ""} in #${owner?.id ?? "-"}`;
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
    for (const type of ["transitionrun", "transitionend", "transitioncancel"]) {
        window.addEventListener(type, (event) => {
            const { propertyName } = event as TransitionEvent;
            if (propertyName !== "transform" || !(event.target instanceof Element)) return;
            if (event.target.classList.contains("sidebar-sheet")) log(event, propertyName);
        }, true);
    }
}

/**
 * 入力イベントの event.target を記録する test。サイドバーを開閉するスペックで、@playwright/test の test の代わりに使う。
 * 記録は console への出力として trace に残り、trace は失敗したテストだけで保存される。
 * まれに `#open-sidebar` のクリックが成功と報告されたのにサイドバーが開かない失敗があり、trace だけでは、
 * イベントの target を見分けられないために入れている。原因が分かれば、外してよい。
 */
export const test = base.extend<{ inputEventLog: void }>({
    inputEventLog: [async ({ context }, use) => {
        await context.addInitScript(recordInputEvents);
        await use();
    }, { auto: true }]
});
