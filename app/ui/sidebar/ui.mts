import { isImeComposingKeyEvent } from "../../lib/ime-key-event.mjs";
import { isTabKeyEvent } from "../../lib/tab-key-event.mjs";
import { createSidebarPopoverController } from "./popover.mjs";
import { afterNextFrame, createSidebarSubpanelController, SIDEBAR_PART_LEAVING_CLASS } from "./subpanel.mjs";
import type { AppUiState } from "../../state.types.mjs";

type SidebarBookmarkUiController = {
    closeBookmarkModal: (options?: { restoreFocus?: boolean }) => void;
    finishPendingPanelLeave: () => void;
    openBookmarkBrowser: (options?: { returnFocusEl?: HTMLElement | null }) => void;
    setupBookmarkHandlers: () => void;
    openBookmarkModal: (
        songKey: string,
        options?: { returnFocusEl?: HTMLElement | null; closeSidebarOnExit?: boolean }
    ) => void;
};

type SidebarControllerInput = {
    ui: Pick<AppUiState, "el" | "settingsPanel">;
    bookmarkUiController: SidebarBookmarkUiController;
    callbacks: {
        onOpenChange?: (open: boolean) => void;
    };
};

/**
 * サイドバー関連の UI 操作をまとめるコントローラーを作成する。
 */
export function createSidebarController(input: SidebarControllerInput) {
    const { ui, bookmarkUiController, callbacks } = input;
    const settingsPanelUi = ui.settingsPanel;
    const settingsSubpanel = createSidebarSubpanelController({
        getPanel: () => ui.el.settingsSidebarPanel,
        getSidebar: () => ui.el.sidebar,
        getBackgroundElements: () => [ui.el.sidebarHeader, ui.el.sidebarScrollArea],
        // 見出しは、サイドバーの名前として参照しているので外さない。
        getBackgroundToDetach: () => ui.el.sidebarScrollArea,
        getOpener: () => ui.el.openSettingsPanelBtn,
        state: settingsPanelUi
    });
    const { onOpenChange } = callbacks;
    // DOM 要素は initUI で集めるため、Popover の制御は setupUIHandlers で作る。
    // 作る前と、必要な要素がないときは、サイドバーの開閉は何もしない。
    let popoverController: ReturnType<typeof createSidebarPopoverController> | null = null;
    let lastFocusedElement: HTMLElement | null = null;
    // 先頭での Shift+Tab のために、末尾の番兵へフォーカスを移している間だけ true にする。その間は、番兵から先頭へ戻さない。
    let isFocusingGuardBeforeShiftTab = false;
    // サイドバーの中で最後に押した要素。余白を押すと、どの要素にもフォーカスがなくなり、ブラウザは次の Tab の移り先を
    // 押した要素から探す。要素にフォーカスが移ったら、ブラウザはそこから探すので、null に戻す。
    let pressedElementBeforeFocus: Element | null = null;

    /**
     * 表示設定パネルを開く。
     * @param {{ returnFocusEl?: HTMLElement | null } | undefined} options
     */
    function openSettingsPanel(options?: { returnFocusEl?: HTMLElement | null }): void {
        settingsSubpanel.open({
            returnFocusEl: options?.returnFocusEl,
            focusEl: ui.el.closeSettingsPanelBtn
        });
    }

    /**
     * 表示設定パネルを閉じる。
     * @param {{ restoreFocus?: boolean } | undefined} options
     */
    function closeSettingsPanel(options?: { restoreFocus?: boolean }): void {
        settingsSubpanel.close(options);
    }

    /**
     * サイドバーが開いているかを返す。開閉状態は sidebar 要素の active クラスを正とする。
     * @returns 開いていれば true
     */
    function isOpen(): boolean {
        return ui.el.sidebar?.classList.contains("active") === true;
    }

    /**
     * サイドバーを開き、フォーカスとARIA状態を同期する。
     */
    function openSidebarMenu(): void {
        const sidebar = ui.el.sidebar;
        const overlay = ui.el.sidebarOverlay;
        if (!popoverController || !sidebar || !overlay || isOpen()) return;
        closeSettingsPanel({ restoreFocus: false });
        bookmarkUiController.closeBookmarkModal({ restoreFocus: false });
        popoverController.clearPendingHide();
        const usesPopover = popoverController.show();
        sidebar.classList.add("active");
        if (!usesPopover) overlay.classList.add("show");
        lastFocusedElement = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        popoverController.setMainContentInert(true);
        popoverController.syncExpandedState(true);
        focusSidebarFirst();
        onOpenChange?.(true);
    }

    /** サイドバーを閉じ、背景操作と開く前のフォーカスを復帰する。 */
    function closeSidebarMenu(): void {
        const sidebar = ui.el.sidebar;
        const overlay = ui.el.sidebarOverlay;
        if (!popoverController || !sidebar || !overlay || !isOpen()) return;
        closeSettingsPanel({ restoreFocus: false });
        bookmarkUiController.closeBookmarkModal({ restoreFocus: false });
        blurSidebarActiveElement(sidebar);
        sidebar.classList.remove("active");
        overlay.classList.remove("show");
        popoverController.scheduleHideAfterClose();
        popoverController.setMainContentInert(false);
        popoverController.syncExpandedState(false);
        onOpenChange?.(false);
        if (lastFocusedElement) {
            lastFocusedElement.focus();
            return;
        }
        ui.el.openSidebarBtn?.focus();
    }

    /**
     * 曲追加用のブックマークモーダルを開く。
     * サイドバーが閉じていれば先に開き、モーダルを閉じるときにサイドバーも閉じるよう伝える。
     * @param songKey 追加する曲の参照キー
     */
    function openBookmarkModal(songKey: string): void {
        if (!ui.el.sidebar) return;
        const returnFocusEl = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        const sidebarWasOpen = isOpen();
        if (!sidebarWasOpen) openSidebarMenu();
        bookmarkUiController.openBookmarkModal(songKey, {
            returnFocusEl,
            closeSidebarOnExit: !sidebarWasOpen
        });
    }

    /**
     * サイドバーの開閉と、設定パネル・ブックマークパネルの操作イベントを設定する。
     */
    function setupUIHandlers(): void {
        const sidebar = ui.el.sidebar;
        const openBtn = ui.el.openSidebarBtn;
        const closeBtn = ui.el.closeSidebarBtn;
        const overlay = ui.el.sidebarOverlay;

        if (!sidebar || !openBtn || !closeBtn || !overlay) return;
        popoverController = createSidebarPopoverController({
            sidebar,
            sidebarSheet: ui.el.sidebarSheet,
            mainContent: ui.el.mainContent,
            openButton: openBtn
        });

        openBtn.addEventListener("click", openSidebarMenu);
        closeBtn.addEventListener("click", closeSidebarMenu);
        // Tab でサイドバーの末尾の番兵に着いたら、先頭へ戻す。最後の要素は問い合わせのリンクなので、
        // リンクを Tab で飛ばす設定のブラウザ (Firefox の accessibility.tabfocus など) では、最後の要素での折り返しを通らない。
        // 番兵は tabindex を付けた要素なので、この設定でも Tab で止まる。ブラウザが実際にフォーカスを動かした後に働くので、
        // キー入力とフォーカスの移動の順序には左右されない。先頭での Shift+Tab のために移したときは、戻さない。
        // 番兵は中身のない要素なので、読み上げソフトに渡す情報から aria-hidden で外す（index.html）。ただし、フォーカスがある間だけは外さない。
        // 下の Tab のキーを離すまで番兵に残る場合に、フォーカスのある要素に aria-hidden があると、Chromium はその要素の aria-hidden を、
        // 付け直してもページを開いている間ずっと無視する。すると、矢印キーで読み進めた読み上げソフトが番兵へフォーカスを移し、先頭へ飛ぶ。
        const sidebarFocusGuard = ui.el.sidebarFocusGuard;
        /**
         * 番兵の aria-hidden を、いま番兵にフォーカスがあるかに合わせる。
         * 番兵に残っている間に別のウィンドウやアドレスバーへ移ると、blur は届くが、番兵はフォーカスのある要素のまま残る。
         * そこから Firefox の F6 などでページへ戻ると、番兵を通らずに戻るので、番兵には何も届かない。
         * そのため、番兵の focus と blur に加えて、ウィンドウにフォーカスが戻ったときにも合わせる。
         */
        function syncSidebarFocusGuardHidden(): void {
            if (!sidebarFocusGuard) return;
            if (document.activeElement === sidebarFocusGuard) sidebarFocusGuard.removeAttribute("aria-hidden");
            else sidebarFocusGuard.setAttribute("aria-hidden", "true");
        }
        // 番兵が読み上げソフトに渡るのは、フォーカスが番兵に残るときだけにする。Tab で着いたときは、すぐ先頭へ移すので外さない。
        // 先頭での Shift+Tab では、ブラウザはたいてい番兵から後ろへ進めるので、次の描画の始めに、まだ番兵にフォーカスがあるときだけ外す。
        // 通り過ぎるときにも外すと、離れてから付け直すまでの間、番兵が読み上げソフトに渡り、その間の ↓ で、
        // Linux の Orca（46.1）が消えかけの番兵へ読み進めることがあった（理由は docs/DESIGN.md のサイドバーの節）。
        // 描画を 2 回待ってから外すと、フォーカスのある番兵に aria-hidden が付いたまま描画され、Chromium は無視するようになった。
        sidebarFocusGuard?.addEventListener("focus", () => {
            if (isFocusingGuardBeforeShiftTab) requestAnimationFrame(syncSidebarFocusGuardHidden);
            else focusSidebarFirst();
        });
        // 番兵から離れたときは、パネルとの行き来で離れる側の部分を外すのと同じく、描画を 2 回待ってから合わせる。
        // Firefox で Alt+Shift+Tab を押して番兵に残った後、Alt だけを離し、Shift+Tab の自動の繰り返しで問い合わせのリンクへ移ったとき、
        // すぐに付けると、Linux の Orca（46.1）はリンクの名前を読まなかった（理由は docs/DESIGN.md のサイドバーの節）。
        // 合わせるときのフォーカスで決めるので、待つ間に番兵へ戻っても、フォーカスのある番兵には付けない。
        sidebarFocusGuard?.addEventListener("blur", () => {
            afterNextFrame(syncSidebarFocusGuardHidden);
        });
        window.addEventListener("focus", syncSidebarFocusGuardHidden);
        // 設定とブックマークのパネルでは、先頭と末尾に番兵を置き、ブラウザが Tab や Shift+Tab で番兵へフォーカスを移したときに、
        // パネルの反対の端へ回す。ブラウザが動かさないキー（Linux の Chromium での Alt+Shift+Tab など）では何も起きないので、
        // 見出しの行の余白を押した後も、フォーカスのない状態のまま残る。パネルにはリンクがないので、端の要素はページから決められる。
        for (const panel of [ui.el.settingsSidebarPanel, ui.el.bookmarkSidebarPanel]) {
            panel?.querySelectorAll<HTMLElement>("[data-focus-guard]").forEach((guard) => {
                guard.addEventListener("focus", () => {
                    const focusable = getFocusableInSidebar(panel);
                    const target = guard.getAttribute("data-focus-guard") === "start" ? focusable.at(-1) : focusable[0];
                    target?.focus();
                });
            });
        }
        // 先頭での Shift+Tab のために番兵へ移しても、そのキーでブラウザがフォーカスを動かさないと、見えない番兵に残る。
        // Alt や Super を押しながらの Tab は、ブラウザや OS によって、動かすものと動かさないものがある。
        // 番兵にほかの経路で着いたときは、上で先頭へ戻すので、Tab のキーを離したときに番兵に残っていれば、先頭へ戻す。
        document.addEventListener("keyup", (event) => {
            if ((event.code === "Tab" || event.key === "Tab") && document.activeElement === ui.el.sidebarFocusGuard) {
                focusSidebarFirst();
            }
        });
        // スクロールする箱には、Firefox で Tab が止まらないよう tabindex="-1" を付けている。付けたままだと、余白を押したときに
        // 箱がフォーカスを取り、ブラウザによっては次の Tab が、押した位置の近くではなく箱の先頭の項目へ進む。押したときは外して、
        // ブラウザに押した位置から進ませる。次に Tab を押したとき、ブラウザが移り先を決める前に付け直す。
        const scrollBoxes = Array.from(sidebar.querySelectorAll<HTMLElement>(".sidebar-scroll-area, .sidebar-subpanel-body"));
        scrollBoxes.forEach((box) => box.addEventListener("pointerdown", () => box.removeAttribute("tabindex")));
        // 見出しの行の余白を押した後の Shift+Tab を、先頭で押したときと同じく末尾へ回すために、押した要素を覚える（trapSidebarFocus）。
        // ブラウザが移り先を探す起点を移すのは mousedown を扱うときなので、pointerdown ではなく mousedown で覚える。
        // タッチでは、タップと決まったときに mousedown が届く。なぞってスクロールしたときは届かず、ブラウザも起点を移さない。
        sidebar.addEventListener("mousedown", (event) => {
            pressedElementBeforeFocus = event.target instanceof Element ? event.target : null;
        });
        document.addEventListener("focusin", () => {
            pressedElementBeforeFocus = null;
        });
        overlay.addEventListener("click", closeSidebarMenu);
        sidebar.addEventListener("click", (event) => {
            if (event.target === sidebar) closeSidebarMenu();
        });
        if (ui.el.openSettingsPanelBtn) {
            ui.el.openSettingsPanelBtn.addEventListener("click", () => {
                bookmarkUiController.closeBookmarkModal({ restoreFocus: false });
                openSettingsPanel({
                    returnFocusEl: ui.el.openSettingsPanelBtn
                });
            });
        }
        if (ui.el.closeSettingsPanelBtn) {
            ui.el.closeSettingsPanelBtn.addEventListener("click", () => {
                closeSettingsPanel({ restoreFocus: true });
            });
        }
        if (ui.el.closeSettingsSidebarBtn) {
            ui.el.closeSettingsSidebarBtn.addEventListener("click", closeSidebarMenu);
        }
        if (ui.el.openBookmarkPanelBtn) {
            ui.el.openBookmarkPanelBtn.addEventListener("click", () => {
                closeSettingsPanel({ restoreFocus: false });
                bookmarkUiController.openBookmarkBrowser({
                    returnFocusEl: ui.el.openBookmarkPanelBtn
                });
            });
        }
        if (ui.el.closeBookmarkPanelBtn) {
            ui.el.closeBookmarkPanelBtn.addEventListener("click", () => {
                bookmarkUiController.closeBookmarkModal({ restoreFocus: true });
            });
        }
        if (ui.el.closeBookmarkSidebarBtn) {
            ui.el.closeBookmarkSidebarBtn.addEventListener("click", closeSidebarMenu);
        }
        document.addEventListener("keydown", (event) => {
            // かな漢字変換を取り消す Esc は、入力の途中なので、パネルもサイドバーも閉じない。
            // モーダルのダイアログが開いている間の Esc は、そのダイアログを閉じる操作なので、ここでは扱わない。
            if (event.key === "Escape" && !isImeComposingKeyEvent(event) && !isModalDialogOpen()) {
                // 戻った直後に、外すのを待っているパネルは、もう閉じたものとして扱い、続く Esc でサイドバーを閉じる。
                if (ui.el.settingsSidebarPanel && isOperable(ui.el.settingsSidebarPanel)) {
                    event.preventDefault();
                    closeSettingsPanel({ restoreFocus: true });
                    return;
                }
                if (ui.el.bookmarkSidebarPanel && isOperable(ui.el.bookmarkSidebarPanel)) {
                    event.preventDefault();
                    bookmarkUiController.closeBookmarkModal({ restoreFocus: true });
                    return;
                }
                closeSidebarMenu();
            }
            if (isTabKeyEvent(event)) {
                // パネルから戻った直後、外すのを待っているパネルは、ブラウザの Tab の順にはまだ残っている。
                // 戻る操作と間を空けずに Tab が届くと、ブラウザがそこへフォーカスを移し、パネルを外したときに、フォーカスが body へ落ちた。
                // ブラウザがフォーカスを移す前に、待っている部分を外しておく（docs/DESIGN.md のサイドバーの節）。
                settingsSubpanel.finishPendingLeave();
                bookmarkUiController.finishPendingPanelLeave();
                scrollBoxes.forEach((box) => {
                    box.tabIndex = -1;
                });
                trapSidebarFocus(event, sidebar);
            }
        });

        bookmarkUiController.setupBookmarkHandlers();
    }

    /**
     * サイドバー内の現在フォーカス要素を外す。
     * @param {HTMLElement} sidebar
     */
    function blurSidebarActiveElement(sidebar: HTMLElement) {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return;
        if (!sidebar.contains(active)) return;
        if (typeof active.blur === "function") {
            active.blur();
        }
    }

    /**
     * サイドバー内でフォーカス可能な要素一覧を取得する。
     * @param {HTMLElement | null | undefined} sidebar
     * @returns {HTMLElement[]}
     */
    function getFocusableInSidebar(sidebar: HTMLElement | null | undefined): HTMLElement[] {
        if (!sidebar) return [];
        const focusable = sidebar.querySelectorAll([
            "a[href]",
            "button:not([disabled])",
            "input:not([disabled])",
            "select:not([disabled])",
            "textarea:not([disabled])",
            '[tabindex]:not([tabindex="-1"])'
        ].join(","));
        return Array.from(focusable).filter((element): element is HTMLElement => {
            // 番兵は、Tab で着いたことを知るためと、Shift+Tab を始めるための要素なので、折り返し先にしない。
            // サイドバーの末尾の番兵と、パネルの先頭と末尾の番兵（data-focus-guard）がある。
            if (!(element instanceof HTMLElement) || element === ui.el.sidebarFocusGuard) return false;
            if (element.hasAttribute("data-focus-guard")) return false;
            return isOperable(element);
        });
    }

    /**
     * サイドバーの中の要素が、いま操作できる状態かを返す。
     * inert や hidden の中にあるものと、表示されていないものは除く。パネルとの行き来で、外すのを待っている部分の中のものも除く。
     * @param element 確かめる要素
     * @returns 操作できれば true
     */
    function isOperable(element: HTMLElement): boolean {
        for (let ancestor: HTMLElement | null = element; ancestor; ancestor = ancestor.parentElement) {
            if (ancestor.hasAttribute("inert") || ancestor.hidden) return false;
            if (ancestor.classList.contains(SIDEBAR_PART_LEAVING_CLASS)) return false;
        }
        const style = window.getComputedStyle(element);
        return style.display !== "none" && style.visibility !== "hidden";
    }

    /**
     * サイドバー内の先頭フォーカス可能要素へフォーカスする。
     */
    function focusSidebarFirst(): void {
        const sidebar = ui.el.sidebar;
        const focusable = getFocusableInSidebar(sidebar);
        if (focusable.length > 0) {
            focusable[0].focus();
            return;
        }
        if (sidebar) {
            sidebar.setAttribute("tabindex", "-1");
            sidebar.focus();
        }
    }

    /**
     * モーダルのダイアログが開いているかを返す。
     * 開いている間の Esc は、そのダイアログを閉じる操作なので、ブラウザとダイアログに任せる。
     * フォーカスがダイアログの外にあると、Esc はダイアログではなく文書へ届く。そこでサイドバーが扱うと、
     * ダイアログを残したまま、背面のパネルだけを閉じてしまう。
     * @returns モーダルのダイアログが開いていれば true
     */
    function isModalDialogOpen(): boolean {
        return Boolean(document.querySelector("dialog:modal"));
    }

    /**
     * 開いているサイドバー内で Tab フォーカスを循環させる。
     * 設定などのパネルを開いている間は、パネルの番兵で折り返すので、ここでは扱わない。
     * 最後の要素をブラウザが Tab で飛ばすときは、ここでは折り返せない。そのときは、末尾の番兵に着いたところで先頭へ戻す。
     * 先頭での Shift+Tab は、末尾の番兵へフォーカスを移してから、ブラウザに後ろ向きへ進ませる。
     * 先頭の要素より前の余白を押した後の Shift+Tab も、先頭で押したときと同じく扱う。
     * 番兵にフォーカスが残っている間の Tab は、先頭へ回す。
     * @param event キー入力
     * @param sidebar サイドバーの要素
     */
    function trapSidebarFocus(event: KeyboardEvent, sidebar: HTMLElement | null): void {
        if (!sidebar || !sidebar.classList.contains("active")) return;
        // パネルを開いている間は、パネルの番兵で折り返すので、キー入力はブラウザに任せる。キー入力の時点で折り返すと、
        // ブラウザが動かさないキーでも、パネルの端の要素（ダークモードの切り替えなど）へ移してしまう。
        if ([ui.el.settingsSidebarPanel, ui.el.bookmarkSidebarPanel].some((panel) => panel && isOperable(panel))) return;
        const focusable = getFocusableInSidebar(sidebar);
        if (focusable.length === 0) return;
        const first = focusable[0];
        const last = focusable[focusable.length - 1];
        if (event.shiftKey && (document.activeElement === first || isPressedBeforeFirst(first, sidebar))) {
            // キー入力は取り消さずに、ブラウザに番兵から後ろ向きへ進ませる。どの要素を飛ばすかはブラウザが決めるので、
            // リンクを Tab で飛ばす設定では、最後のリンクではなく、その手前の「設定」へ移る。
            if (focusGuardBeforeShiftTab()) return;
            event.preventDefault();
            last.focus();
            return;
        }
        // 番兵に残ったまま Tab を押し続け、修飾キーを先に離すと、繰り返しの Tab が Shift なしで届く。
        // ブラウザに任せると番兵から先へ進み、ページの外へ出るので、最後の要素と同じく先頭へ回す。
        const active = document.activeElement;
        if (!event.shiftKey && (active === last || active === ui.el.sidebarFocusGuard)) {
            event.preventDefault();
            first.focus();
        }
    }

    /**
     * フォーカスのない間に、先頭の要素より前を押したかを返す。そのときブラウザは、Shift+Tab の移り先を押した要素から後ろ向きに探す。
     * 見出しの行の余白を押すと、押した行は先頭のボタンを中に含むので、後ろ向きに探してもサイドバーの中に移り先がない。
     * 背面は操作できないので、Chromium と WebKit は、フォーカスをページの外へ出す。
     * @param first サイドバーで操作できる先頭の要素
     * @param sidebar サイドバーの要素
     * @returns 押した要素が、先頭の要素より前にあるか、先頭の要素を含むか、先頭の要素の中にあれば true
     */
    function isPressedBeforeFirst(first: HTMLElement, sidebar: HTMLElement): boolean {
        const pressed = pressedElementBeforeFocus;
        // 要素にフォーカスがあれば、ブラウザはそこから探す。
        const active = document.activeElement;
        if (active && active !== document.body) return false;
        if (!pressed || !pressed.isConnected || !sidebar.contains(pressed)) return false;
        if (first.contains(pressed)) return true;
        return (pressed.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
    }

    /**
     * 先頭での Shift+Tab を、末尾の番兵から始めるために、番兵へフォーカスを移す。
     * 番兵に着いたときに先頭へ戻す処理は、ここでは働かせない。
     * 番兵がないなどで移せないときは、呼び出し元がキー入力の時点で最後の要素へ移す。
     * @returns 番兵へフォーカスを移せたら true
     */
    function focusGuardBeforeShiftTab(): boolean {
        const guard = ui.el.sidebarFocusGuard;
        if (!guard || !isOperable(guard)) return false;
        isFocusingGuardBeforeShiftTab = true;
        try {
            guard.focus();
        } finally {
            isFocusingGuardBeforeShiftTab = false;
        }
        return document.activeElement === guard;
    }

    return {
        setupUIHandlers,
        isOpen,
        openBookmarkModal,
        closeSidebarMenu
    };
}
