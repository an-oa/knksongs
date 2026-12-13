import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createSidebarController } from "../app/ui/sidebar/ui.mts";
import { getFakeElement, installFakeAnimationFrames, installFakeDom, invokeListener } from "./test-helpers.mts";

/**
 * サイドバーUIテスト用の最小状態を作る。
 */
function createSidebarUiState() {
    const sidebar = document.createElement("div");
    sidebar.setAttribute("id", "sidebar");
    const mainContent = document.createElement("main");
    mainContent.className = "main-content";
    const sidebarHeader = document.createElement("div");
    sidebarHeader.className = "sidebar-header";
    const sidebarScrollArea = document.createElement("div");
    sidebarScrollArea.className = "sidebar-scroll-area";
    const settingsSidebarPanel = document.createElement("div");
    const bookmarkSidebarPanel = document.createElement("div");
    const openSidebarBtn = document.createElement("button");
    const closeSidebarBtn = document.createElement("button");
    const overlay = document.createElement("div");
    const openSettingsPanelBtn = document.createElement("button");
    const closeSettingsPanelBtn = document.createElement("button");
    const closeSettingsSidebarBtn = document.createElement("button");
    const openBookmarkPanelBtn = document.createElement("button");
    const closeBookmarkPanelBtn = document.createElement("button");
    const closeBookmarkSidebarBtn = document.createElement("button");
    // index.html と同じく、絞り込みの末尾に、Tab で着いたことを知るための番兵を置く。
    const sidebarFocusGuard = document.createElement("span");
    sidebarFocusGuard.setAttribute("tabindex", "0");
    sidebarFocusGuard.setAttribute("aria-hidden", "true");
    // index.html と同じく、設定とブックマークのパネルの先頭と末尾にも番兵を置く。
    const createPanelGuards = () => {
        const [start, end] = (["start", "end"] as const).map((kind) => {
            const guard = document.createElement("span");
            guard.setAttribute("data-focus-guard", kind);
            guard.setAttribute("tabindex", "0");
            guard.setAttribute("aria-hidden", "true");
            return guard;
        });
        return { start, end };
    };
    const settingsPanelGuards = createPanelGuards();
    const bookmarkPanelGuards = createPanelGuards();

    openSidebarBtn.setAttribute("id", "open-sidebar");
    closeSidebarBtn.setAttribute("id", "close-sidebar");
    overlay.setAttribute("id", "sidebar-overlay");

    settingsSidebarPanel.hidden = true;
    bookmarkSidebarPanel.hidden = true;

    sidebarHeader.append(closeSidebarBtn);
    sidebarScrollArea.append(openBookmarkPanelBtn, openSettingsPanelBtn, sidebarFocusGuard);
    settingsSidebarPanel.append(settingsPanelGuards.start, closeSettingsPanelBtn, closeSettingsSidebarBtn, settingsPanelGuards.end);
    bookmarkSidebarPanel.append(bookmarkPanelGuards.start, closeBookmarkPanelBtn, closeBookmarkSidebarBtn, bookmarkPanelGuards.end);
    sidebar.append(sidebarHeader, sidebarScrollArea, settingsSidebarPanel, bookmarkSidebarPanel);
    document.body.append(mainContent, sidebar, openSidebarBtn, overlay);

    return {
        ui: {
            el: {
                sidebar,
                sidebarSheet: null,
                sidebarHeader,
                sidebarScrollArea,
                sidebarOverlay: overlay,
                mainContent,
                openSidebarBtn,
                closeSidebarBtn,
                sidebarFocusGuard,
                settingsSidebarPanel,
                bookmarkSidebarPanel,
                openSettingsPanelBtn,
                closeSettingsPanelBtn,
                closeSettingsSidebarBtn,
                openBookmarkPanelBtn,
                closeBookmarkPanelBtn,
                closeBookmarkSidebarBtn
            },
            settingsPanel: {
                returnFocusEl: null
            }
        },
        openSidebarBtn,
        closeSidebarBtn,
        sidebarFocusGuard,
        settingsPanelGuards,
        bookmarkPanelGuards,
        overlay,
        mainContent
    };
}

/** ブラウザが Tab や Shift+Tab で番兵へフォーカスを移したときと同じく、フォーカスを移して focus を知らせる。 */
function browserMovesFocusTo(guard: HTMLElement): void {
    guard.focus();
    invokeListener(guard, "focus", {});
}

type BookmarkUiMockOverrides = Partial<Parameters<typeof createSidebarController>[0]["bookmarkUiController"]>;

/** ブックマーク操作の既定モックと、モーダルを開く呼び出し記録を作る。 */
function createBookmarkUiMock(overrides: BookmarkUiMockOverrides = {}) {
    const openBookmarkCalls: Parameters<NonNullable<BookmarkUiMockOverrides["openBookmarkModal"]>>[] = [];
    const controller = {
        closeBookmarkModal() {},
        finishPendingPanelLeave() {},
        openBookmarkBrowser() {},
        setupBookmarkHandlers() {},
        openBookmarkModal(...args: Parameters<NonNullable<BookmarkUiMockOverrides["openBookmarkModal"]>>) {
            openBookmarkCalls.push(args);
        },
        ...overrides
    };
    return { controller, openBookmarkCalls };
}

/** サイドバーコントローラーへ渡すブックマーク UI とコールバックを作る。 */
function createSidebarDependencies(state: {
    bookmarkUiController?: ReturnType<typeof createBookmarkUiMock>["controller"];
    onOpenChange?: Parameters<typeof createSidebarController>[0]["callbacks"]["onOpenChange"];
} = {}): Omit<Parameters<typeof createSidebarController>[0], "ui"> {
    return {
        bookmarkUiController: state.bookmarkUiController ?? createBookmarkUiMock().controller,
        callbacks: { onOpenChange: state.onOpenChange }
    };
}

test("sidebar: opening settings panel makes background inert and focuses back button", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        let closedBookmarkModal = 0;
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({
                bookmarkUiController: createBookmarkUiMock({
                    closeBookmarkModal() {
                        closedBookmarkModal += 1;
                    }
                }).controller
            })
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        assert.equal(ui.el.settingsSidebarPanel.hidden, false);
        assert.equal(ui.el.settingsSidebarPanel.getAttribute("aria-hidden"), "false");
        assert.equal(ui.el.sidebarHeader.hasAttribute("inert"), true);
        assert.equal(ui.el.sidebarScrollArea.hasAttribute("inert"), true);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        assert.equal(closedBookmarkModal, 2);
    } finally {
        restoreDom();
    }
});

test("sidebar: escape closes settings panel, removes inert, and restores focus", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        let prevented = false;
        invokeListener(restoreDom.document, "keydown", {
            key: "Escape",
            preventDefault() {
                prevented = true;
            }
        });

        assert.equal(prevented, true);
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
        assert.equal(ui.el.settingsSidebarPanel.getAttribute("aria-hidden"), "true");
        assert.equal(ui.el.sidebarHeader.hasAttribute("inert"), false);
        assert.equal(ui.el.sidebarScrollArea.hasAttribute("inert"), false);
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);
    } finally {
        restoreDom();
    }
});

// Chromium と Linux の Orca で、開き直したパネルを ↓ で読み進められなくなるのを避けるため、
// 閉じているパネルと、パネルを開いている間の絞り込みの部分は、DOM から外しておく (ui/sidebar/subpanel)。
test("sidebar: the closed panel and the filters behind an open panel are taken out and put back in place", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        ui.el.sidebarScrollArea.scrollTop = 120;
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        assert.equal(ui.el.settingsSidebarPanel.isConnected, true);
        assert.equal(ui.el.sidebarScrollArea.isConnected, false);
        assert.equal(ui.el.sidebarHeader.isConnected, true, "the header names the sidebar");

        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});

        assert.equal(ui.el.settingsSidebarPanel.isConnected, false);
        assert.equal(ui.el.sidebarScrollArea.parentElement, ui.el.sidebar);
        assert.equal(ui.el.sidebarHeader.nextElementSibling, ui.el.sidebarScrollArea);
        assert.equal(ui.el.sidebarScrollArea.scrollTop, 120);
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);

        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        assert.equal(ui.el.settingsSidebarPanel.parentElement, ui.el.sidebar);
        assert.equal(ui.el.settingsSidebarPanel.hidden, false);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
    } finally {
        restoreDom();
    }
});

// Linux の Orca が移り先を読み、マウスで移ったときも読む位置を見失わないよう、離れる側の部分は、
// フォーカスを移した後、描画を 2 回待ってから外す。見出しはすぐ背面にする (ui/sidebar/subpanel)。
test("sidebar: the part being left is taken out two frames after focus moves", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        assert.equal(ui.el.sidebarHeader.getAttribute("inert"), "", "the header goes behind at once");
        assert.equal(ui.el.sidebarScrollArea.isConnected, true);
        assert.equal(ui.el.sidebarScrollArea.getAttribute("inert"), null);
        frames.advanceFrame();
        assert.equal(ui.el.sidebarScrollArea.isConnected, true);
        frames.advanceFrame();
        assert.equal(ui.el.sidebarScrollArea.isConnected, false);

        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});

        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);
        assert.equal(ui.el.sidebarScrollArea.getAttribute("inert"), null);
        assert.equal(ui.el.sidebarHeader.getAttribute("inert"), null);
        assert.equal(ui.el.settingsSidebarPanel.isConnected, true);
        assert.equal(ui.el.settingsSidebarPanel.classList.contains("sidebar-part-leaving"), true);
        frames.advanceFrame();
        frames.advanceFrame();
        assert.equal(ui.el.settingsSidebarPanel.isConnected, false);
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
        assert.equal(ui.el.settingsSidebarPanel.classList.contains("sidebar-part-leaving"), false);
        assert.equal(frames.pendingCount, 0);
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

// マウスで移ったのに Linux の Orca が気づかないと、Orca は外れた部分の後ろから読み進めようとする。外れた部分がシートの
// 最後の要素だと、読む位置を見失い、↓↑ で何も読まなくなる。移り先は、離れる側の部分の直後に置く (ui/sidebar/subpanel)。
test("sidebar: the part moved to is placed right after the part being left", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        // 戻った後に開き直したときも、パネルは絞り込みの部分の直後に入る。
        for (let round = 0; round < 2; round += 1) {
            invokeListener(ui.el.openSettingsPanelBtn, "click", {});
            assert.equal(ui.el.sidebarScrollArea.nextElementSibling, ui.el.settingsSidebarPanel);
            frames.advanceFrame();
            frames.advanceFrame();

            invokeListener(ui.el.closeSettingsPanelBtn, "click", {});
            assert.equal(ui.el.settingsSidebarPanel.nextElementSibling, ui.el.sidebarScrollArea);
            frames.advanceFrame();
            frames.advanceFrame();
            assert.equal(ui.el.settingsSidebarPanel.isConnected, false);
            assert.equal(ui.el.sidebarHeader.nextElementSibling, ui.el.sidebarScrollArea);
        }
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

// 外すのと戻すのを同じ処理で行うと、Chromium は中のオブジェクトを作り直さないので、外す前に戻すときは、外すのを取りやめる。
test("sidebar: going back before the part is taken out keeps it in place", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});

        assert.equal(ui.el.sidebarScrollArea.isConnected, true);
        assert.equal(frames.pendingCount, 1, "only the panel waits to be taken out");

        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        assert.equal(ui.el.settingsSidebarPanel.classList.contains("sidebar-part-leaving"), false);
        frames.advanceFrame();
        frames.advanceFrame();
        assert.equal(ui.el.settingsSidebarPanel.isConnected, true);
        assert.equal(ui.el.settingsSidebarPanel.hidden, false);
        assert.equal(ui.el.sidebarScrollArea.isConnected, false);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

test("sidebar: closing the sidebar while a part waits to be taken out settles the panel at once", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        invokeListener(closeSidebarBtn, "click", {});

        assert.equal(controller.isOpen(), false);
        assert.equal(ui.el.settingsSidebarPanel.isConnected, false);
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
        assert.equal(ui.el.sidebarScrollArea.isConnected, true);
        assert.equal(ui.el.sidebarScrollArea.getAttribute("inert"), null);
        assert.equal(ui.el.sidebarHeader.getAttribute("inert"), null);
        assert.equal(frames.pendingCount, 0);
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

// 外すのを待つ間も、離れる側の部分はページに残る。Tab の折り返しでは、その中の要素を操作できる要素に数えない。
test("sidebar: Tab wraps within the part moved to while the part being left waits to be taken out", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, settingsPanelGuards } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        let prevented = 0;
        const tab = (shiftKey: boolean) => invokeListener(restoreDom.document, "keydown", {
            key: "Tab",
            shiftKey,
            preventDefault() {
                prevented += 1;
            }
        });

        // パネルを開いた直後は、絞り込みの部分がまだページにある。先頭の戻るボタンで Shift+Tab を押すと、ブラウザが移す前に
        // 絞り込みの部分を外し、移り先はブラウザに任せる。ブラウザがパネルの先頭の番兵へ移したら、パネルの最後の要素へ回す。
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(ui.el.sidebarScrollArea.isConnected, true);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(frames.pendingCount, 0);
        assert.equal(ui.el.sidebarScrollArea.isConnected, false, "the filters waiting to be taken out are removed before the browser moves");
        assert.equal(ui.el.sidebarScrollArea.classList.contains("sidebar-part-leaving"), false);
        browserMovesFocusTo(settingsPanelGuards.start);
        assert.equal(document.activeElement, ui.el.closeSettingsSidebarBtn);
        tab(false);
        assert.equal(prevented, 0);
        browserMovesFocusTo(settingsPanelGuards.end);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);

        // パネルから戻った直後は、パネルがまだページにある。絞り込みの最後の要素で Tab を押すと、先頭へ戻す。
        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});
        assert.equal(ui.el.settingsSidebarPanel.isConnected, true);
        ui.el.openSettingsPanelBtn.focus();
        tab(false);
        assert.equal(prevented, 1);
        assert.equal(document.activeElement, closeSidebarBtn, "the panel waiting to be taken out is skipped");
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

// Esc を続けて押すと、1 回目でパネルから戻り、2 回目でサイドバーを閉じる。2 回目が、パネルを外す前に届いたときも同じ。
test("sidebar: Escape right after leaving a panel closes the sidebar while the panel waits to be taken out", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        frames.advanceFrame();
        frames.advanceFrame();
        const escape = () => invokeListener(restoreDom.document, "keydown", { key: "Escape", preventDefault() {} });

        escape();
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);
        assert.equal(ui.el.settingsSidebarPanel.isConnected, true, "the panel waits to be taken out");
        assert.equal(controller.isOpen(), true);

        escape();
        assert.equal(controller.isOpen(), false, "the second Escape closes the sidebar");
        assert.equal(ui.el.settingsSidebarPanel.isConnected, false);
        assert.equal(frames.pendingCount, 0);
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

// 外すのを待っている部分は、ブラウザの Tab の順に残っている。Tab を素早く続けて押すと、ブラウザがそこへフォーカスを移し、
// 外したときにフォーカスが body へ落ちる。Tab を押したときは、ブラウザがフォーカスを移す前に外す。
test("sidebar: Tab takes out the parts waiting to be taken out before the browser moves focus", () => {
    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        let finishedBookmarkPanel = 0;
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({
                bookmarkUiController: createBookmarkUiMock({
                    finishPendingPanelLeave() {
                        finishedBookmarkPanel += 1;
                    }
                }).controller
            })
        });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        const tab = () => invokeListener(restoreDom.document, "keydown", { key: "Tab", shiftKey: false, preventDefault() {} });

        // 開いた直後は、絞り込みの部分が外すのを待っている。
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(ui.el.sidebarScrollArea.isConnected, true);
        tab();
        assert.equal(ui.el.sidebarScrollArea.isConnected, false);
        assert.equal(frames.pendingCount, 0);

        // 戻った直後は、パネルが外すのを待っている。
        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);
        assert.equal(ui.el.settingsSidebarPanel.isConnected, true);
        tab();
        assert.equal(ui.el.settingsSidebarPanel.isConnected, false);
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
        assert.equal(frames.pendingCount, 0);
        assert.equal(finishedBookmarkPanel, 2, "the bookmark panel is settled on each Tab too");
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

test("sidebar: a panel keeps the scroll position of the box inside it after it is closed and opened again", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const panelBody = document.createElement("div");
        ui.el.settingsSidebarPanel.append(panelBody);
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        panelBody.scrollTop = 80;
        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});
        // ブラウザは、DOM から外した要素のスクロールの位置を失う。モックでも 0 にして、開き直したときに戻すかを見る。
        panelBody.scrollTop = 0;
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        assert.equal(panelBody.scrollTop, 80);
    } finally {
        restoreDom();
    }
});

// キャレットのある部分を外すと、ブラウザが選択範囲をサイドバーの枠へ移し、Linux の Orca は読む位置をそこへ移す。
// 外す部分にある選択範囲だけを消す (ui/sidebar/subpanel)。
test("sidebar: the selection is cleared only when it is in the part taken out of the page", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, mainContent } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });
        const { selection } = restoreDom.document;

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        selection.anchorNode = getFakeElement(mainContent);
        selection.focusNode = getFakeElement(mainContent);
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(selection.anchorNode, getFakeElement(mainContent), "a selection outside the filters is kept");

        selection.anchorNode = getFakeElement(ui.el.closeSettingsSidebarBtn);
        selection.focusNode = getFakeElement(ui.el.closeSettingsSidebarBtn);
        invokeListener(ui.el.closeSettingsPanelBtn, "click", {});
        assert.equal(selection.anchorNode, null);
        assert.equal(selection.focusNode, null);

        selection.anchorNode = getFakeElement(ui.el.openSettingsPanelBtn);
        selection.focusNode = getFakeElement(ui.el.openSettingsPanelBtn);
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(selection.anchorNode, null, "a selection in the filters is cleared when they are taken out");
    } finally {
        restoreDom();
    }
});

test("sidebar: Escape that cancels a kana-kanji conversion closes neither the panel nor the sidebar", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        assert.equal(controller.isOpen(), true);

        // サイドバーの入力欄で変換を取り消す Esc。isComposing を付けるブラウザと、キーコード 229 だけを付けるブラウザがある。
        let prevented = false;
        const pressComposingEscape = () => {
            for (const composing of [{ isComposing: true }, { keyCode: 229 }]) {
                invokeListener(restoreDom.document, "keydown", {
                    key: "Escape",
                    ...composing,
                    preventDefault() {
                        prevented = true;
                    }
                });
            }
        };
        pressComposingEscape();
        assert.equal(controller.isOpen(), true);

        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        pressComposingEscape();
        assert.equal(ui.el.settingsSidebarPanel.hidden, false);
        assert.equal(prevented, false);

        // 変換が終わった後の Esc は、開いているパネルを閉じる。
        invokeListener(restoreDom.document, "keydown", { key: "Escape", preventDefault() {} });
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
        assert.equal(controller.isOpen(), true);
    } finally {
        restoreDom();
    }
});

test("sidebar: Escape is left to a modal dialog that is open over the sidebar", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});

        // 名前の変更やインポートのダイアログを、サイドバーの上にモーダルで開いている。
        const modalDialog = document.createElement("dialog");
        const querySelector = restoreDom.document.querySelector.bind(restoreDom.document);
        restoreDom.document.querySelector = ((selector: string) => (
            selector === "dialog:modal" ? modalDialog : querySelector(selector)
        )) as never;

        // フォーカスがダイアログの外にあると、Esc はダイアログではなく文書へ届く。
        // ここで扱うと、ダイアログを残したまま背面のパネルだけを閉じてしまう。
        let prevented = false;
        invokeListener(restoreDom.document, "keydown", { key: "Escape", preventDefault() { prevented = true; } });
        assert.equal(ui.el.settingsSidebarPanel.hidden, false);
        assert.equal(controller.isOpen(), true);
        assert.equal(prevented, false, "the browser must still deliver the close request to the dialog");

        // ダイアログが閉じた後の Esc は、これまでどおりパネルを閉じる。
        restoreDom.document.querySelector = querySelector as never;
        invokeListener(restoreDom.document, "keydown", { key: "Escape", preventDefault() {} });
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
    } finally {
        restoreDom();
    }
});

test("sidebar: openBookmarkModal opens sidebar first when closed and passes closeSidebarOnExit", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, closeSidebarBtn } = createSidebarUiState();
        const launcher = document.createElement("button");
        document.body.appendChild(launcher);
        launcher.focus();
        const { controller: bookmarkUiController, openBookmarkCalls } = createBookmarkUiMock();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({ bookmarkUiController })
        });

        controller.setupUIHandlers();
        controller.openBookmarkModal("song-42");

        assert.equal(ui.el.sidebar.classList.contains("active"), true);
        assert.equal(openBookmarkCalls.length, 1);
        const [songKey, options] = openBookmarkCalls[0];
        assert.equal(songKey, "song-42");
        assert.ok(options);
        assert.equal(options.returnFocusEl, launcher);
        assert.equal(options.closeSidebarOnExit, true);
        assert.equal(document.activeElement, closeSidebarBtn);
    } finally {
        restoreDom();
    }
});

test("sidebar: open button aria-expanded follows sidebar open state", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, overlay, mainContent } = createSidebarUiState();
        openSidebarBtn.setAttribute("aria-expanded", "false");
        const openChangeCalls: boolean[] = [];
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({
                onOpenChange(open) {
                    openChangeCalls.push(open);
                }
            })
        });

        // index.html と同じく、閉じたサイドバーには inert を付けておく。
        ui.el.sidebar.setAttribute("inert", "");
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});

        assert.equal(ui.el.sidebar.getAttribute("aria-hidden"), "false");
        assert.equal(ui.el.sidebar.hasAttribute("inert"), false);
        assert.equal(document.activeElement, ui.el.closeSidebarBtn, "inert is removed before focus moves into the sidebar");
        assert.equal(openSidebarBtn.getAttribute("aria-expanded"), "true");
        assert.equal(mainContent.hasAttribute("inert"), true);
        assert.deepEqual(openChangeCalls, [true]);

        invokeListener(overlay, "click", {});

        assert.equal(ui.el.sidebar.getAttribute("aria-hidden"), "true");
        assert.equal(ui.el.sidebar.hasAttribute("inert"), true, "the closed sidebar stays off-screen, so Tab must not enter it");
        assert.equal(openSidebarBtn.getAttribute("aria-expanded"), "false");
        assert.equal(mainContent.hasAttribute("inert"), false);
        assert.deepEqual(openChangeCalls, [true, false]);
    } finally {
        restoreDom();
    }
});

test("sidebar: Tab is left to the browser except at the ends, which go through the end guard", async () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard, settingsPanelGuards } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        let prevented = 0;
        const tab = (shiftKey: boolean) => invokeListener(restoreDom.document, "keydown", {
            key: "Tab",
            shiftKey,
            preventDefault() {
                prevented += 1;
            }
        });
        // ブラウザと同じく、番兵へフォーカスを移したら、その場で focus を知らせる。
        const focusGuardWithoutEvent = sidebarFocusGuard.focus.bind(sidebarFocusGuard);
        sidebarFocusGuard.focus = () => {
            focusGuardWithoutEvent();
            invokeListener(sidebarFocusGuard, "focus", {});
        };

        // 途中の要素での Tab は、ブラウザがフォーカスを動かす。動かすのがキー入力の後の処理になるブラウザもあるので、
        // その前にこちらからフォーカスを動かさない。
        ui.el.openBookmarkPanelBtn.focus();
        tab(false);
        await new Promise((resolve) => setTimeout(resolve, 0));
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, ui.el.openBookmarkPanelBtn, "focus is left for the browser to move");

        // 最後の要素を飛ばして番兵に着いたら、先頭へ戻す。
        sidebarFocusGuard.focus();
        assert.equal(document.activeElement, closeSidebarBtn, "reaching the end guard wraps to the first element");

        // 先頭で Shift+Tab を押すと、番兵へフォーカスを移し、キー入力は取り消さずにブラウザへ渡す。
        // 番兵から後ろ向きに進めるのはブラウザなので、ここでは番兵に置いたままにし、先頭へも戻さない。
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, sidebarFocusGuard, "Shift+Tab is left for the browser to continue from the end guard");

        // 最後の要素で Tab を押すと、ブラウザに任せずに先頭へ戻す。番兵は最後の要素として扱わない。
        ui.el.openSettingsPanelBtn.focus();
        tab(false);
        assert.equal(prevented, 1);
        assert.equal(document.activeElement, closeSidebarBtn, "the element before the end guard is the last one");

        // 設定のパネルを開いている間は、両端でもキー入力の時点では動かさず、ブラウザに任せる。
        // ブラウザがパネルの先頭や末尾の番兵へ移したら、パネルの反対の端へ回す。番兵は端の要素として扱わない。
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        tab(true);
        assert.equal(prevented, 1);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn, "Shift+Tab on the panel's first element is left to the browser");
        browserMovesFocusTo(settingsPanelGuards.start);
        assert.equal(document.activeElement, ui.el.closeSettingsSidebarBtn, "the panel's start guard wraps to its last element");
        tab(false);
        assert.equal(prevented, 1);
        assert.equal(document.activeElement, ui.el.closeSettingsSidebarBtn, "Tab on the panel's last element is left to the browser");
        browserMovesFocusTo(settingsPanelGuards.end);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn, "the panel's end guard wraps to its first element");
    } finally {
        restoreDom();
    }
});

// サイドバーの末尾の番兵も、中身のない要素なので、読み上げソフトに渡す情報から外す。外さないと、矢印キーで読み進めた読み上げソフトが
// 番兵へフォーカスを移し、先頭へ飛ぶ（Linux の Orca で確認）。ただし、フォーカスがある間だけは外さない。フォーカスのある要素に
// aria-hidden があると、Chromium はその要素の aria-hidden を、付け直してもページを開いている間ずっと無視する。
// 番兵にフォーカスが残るのは、ブラウザが動かさない修飾キー付きの Shift+Tab を先頭で押し、Tab のキーを離すまでの間。
// フォーカスが通り過ぎるだけのとき（Tab で着いてすぐ先頭へ移すとき、先頭での Shift+Tab でブラウザが番兵から進めたとき）は外さない。
// 残るときは次の描画の始めに外し、番兵から離れたときは、移り先へのフォーカスの知らせを先に届けるため、描画を 2 回待ってから付け直す。
test("sidebar: the end guard is hidden from assistive technology except while it has focus", async () => {
    const html = (await readFile(new URL("../public/index.html", import.meta.url), "utf8")).replace(/<!--[\s\S]*?-->/g, "");
    const tag = html.match(/<span\b[^>]*\sid="sidebar-focus-guard"[^>]*>/)?.[0] ?? "";
    assert.match(tag, /\stabindex="0"/);
    assert.match(tag, /\saria-hidden="true"/, "the guard is hidden from assistive technology");

    const restoreDom = installFakeDom();
    const frames = installFakeAnimationFrames();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        /** 描画を 1 回進める。予約がなければ何もしない。 */
        const advanceFrame = () => {
            if (frames.pendingCount > 0) frames.advanceFrame();
        };
        /** 描画を 2 回進める。 */
        const advanceTwoFrames = () => {
            advanceFrame();
            advanceFrame();
        };
        // ブラウザと同じく、番兵へフォーカスを移したら focus を、番兵から移したら blur を、その場で知らせる。
        const focusGuardWithoutEvent = sidebarFocusGuard.focus.bind(sidebarFocusGuard);
        sidebarFocusGuard.focus = () => {
            focusGuardWithoutEvent();
            invokeListener(sidebarFocusGuard, "focus", {});
        };
        const focusCloseWithoutEvent = closeSidebarBtn.focus.bind(closeSidebarBtn);
        closeSidebarBtn.focus = () => {
            const wasOnGuard = document.activeElement === sidebarFocusGuard;
            focusCloseWithoutEvent();
            if (wasOnGuard) invokeListener(sidebarFocusGuard, "blur", {});
        };

        // Tab で番兵に着いたときは、すぐ先頭へ移すので、外さない。
        sidebarFocusGuard.focus();
        assert.equal(document.activeElement, closeSidebarBtn);
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true", "a guard that Tab only passes through is not exposed");
        advanceTwoFrames();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true");

        // 先頭での Shift+Tab では、番兵へ移してブラウザに任せる。ブラウザが番兵から後ろへ進めたときは、外さない。
        invokeListener(restoreDom.document, "keydown", { key: "Tab", code: "Tab", shiftKey: true, preventDefault() {} });
        assert.equal(document.activeElement, sidebarFocusGuard);
        ui.el.openSettingsPanelBtn.focus();
        invokeListener(sidebarFocusGuard, "blur", {});
        for (let frame = 0; frame < 3; frame++) {
            assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true", `a guard that Shift+Tab only passes through is not exposed (frame ${frame})`);
            advanceFrame();
        }
        invokeListener(restoreDom.document, "keyup", { key: "Tab", code: "Tab", shiftKey: true });
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);
        closeSidebarBtn.focus();

        // ブラウザが動かさない修飾キー付きの Shift+Tab では、Tab のキーを離すまで番兵に残る。
        // 次の描画の始めに、まだ番兵にフォーカスがあれば外す。フォーカスのある番兵に aria-hidden が付いたまま描画させない。
        invokeListener(restoreDom.document, "keydown", { key: "Tab", code: "Tab", shiftKey: true, altKey: true, preventDefault() {} });
        assert.equal(document.activeElement, sidebarFocusGuard);
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true", "the guard is not exposed before the browser has had the chance to move on");
        advanceFrame();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), null, "a guard that keeps focus is exposed at the next frame");
        // 離れたときは、移り先へのフォーカスの知らせを先に届けるため、離れた直後や描画を 1 回待っただけでは付けない。
        invokeListener(restoreDom.document, "keyup", { key: "Tab", code: "Tab", shiftKey: true, altKey: true });
        assert.equal(document.activeElement, closeSidebarBtn);
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), null, "the guard is not hidden in the same task focus leaves it");
        advanceFrame();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), null, "the guard is not hidden after one frame");
        advanceFrame();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true", "the guard is hidden again two frames after focus leaves it");

        // 待つ間に番兵へ戻ったときは、合わせるときのフォーカスで決めるので、フォーカスのある番兵には付けない。
        invokeListener(restoreDom.document, "keydown", { key: "Tab", code: "Tab", shiftKey: true, altKey: true, preventDefault() {} });
        advanceFrame();
        invokeListener(restoreDom.document, "keyup", { key: "Tab", code: "Tab", shiftKey: true, altKey: true });
        assert.equal(document.activeElement, closeSidebarBtn);
        invokeListener(restoreDom.document, "keydown", { key: "Tab", code: "Tab", shiftKey: true, altKey: true, preventDefault() {} });
        assert.equal(document.activeElement, sidebarFocusGuard);
        advanceTwoFrames();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), null, "a guard that got focus back while waiting is not hidden");
        invokeListener(restoreDom.document, "keyup", { key: "Tab", code: "Tab", shiftKey: true, altKey: true });
        advanceTwoFrames();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true");

        // 番兵に残っている間に別のウィンドウやアドレスバーへ移ると、blur は届くが、番兵はフォーカスのある要素のまま残る。
        // このときは付けない。ウィンドウへ戻ると番兵に focus が届き、先頭へ移してから付け直す。
        invokeListener(restoreDom.document, "keydown", { key: "Tab", code: "Tab", shiftKey: true, altKey: true, preventDefault() {} });
        assert.equal(document.activeElement, sidebarFocusGuard);
        invokeListener(sidebarFocusGuard, "blur", {});
        advanceTwoFrames();
        assert.equal(document.activeElement, sidebarFocusGuard);
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), null, "a guard that keeps focus while the window is inactive is not hidden");
        invokeListener(restoreDom.window, "focus", {});
        invokeListener(sidebarFocusGuard, "focus", {});
        assert.equal(document.activeElement, closeSidebarBtn);
        advanceTwoFrames();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true", "the guard is hidden again after the window gets focus back");

        // Firefox の F6 でアドレスバーからページへ戻ると、フォーカスは番兵を通らずにページ全体へ戻り、番兵には何も届かない。
        // ウィンドウにフォーカスが戻ったときに合わせる。
        invokeListener(restoreDom.document, "keydown", { key: "Tab", code: "Tab", shiftKey: true, altKey: true, preventDefault() {} });
        assert.equal(document.activeElement, sidebarFocusGuard);
        invokeListener(sidebarFocusGuard, "blur", {});
        advanceTwoFrames();
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), null);
        restoreDom.document.activeElement = restoreDom.document.documentElement;
        invokeListener(restoreDom.window, "focus", {});
        assert.equal(sidebarFocusGuard.getAttribute("aria-hidden"), "true", "the guard is hidden again when focus comes back to the page without it");
    } finally {
        frames.cleanup();
        restoreDom();
    }
});

// Playwright 同梱の Linux 版 WebKit は、OS から押した Shift+Tab の key を "Unidentified" にして届け、code は "Tab" にする。
// key だけで判定していたときは、先頭で押してもサイドバーの中を回らず、フォーカスがページの外へ出ていた。
test("sidebar: Shift+Tab whose key is Unidentified, as Linux WebKit sends it, is handled as Shift+Tab", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        let prevented = 0;
        const keydown = (event: {
            key: string;
            code: string;
            keyCode: number;
            shiftKey: boolean;
            isComposing?: boolean;
            ctrlKey?: boolean;
            altKey?: boolean;
        }) =>
            invokeListener(restoreDom.document, "keydown", {
                ...event,
                preventDefault() {
                    prevented += 1;
                }
            });
        const unidentifiedShiftTab = () => keydown({ key: "Unidentified", code: "Tab", keyCode: 9, shiftKey: true });

        // Ctrl+Shift+Tab も key が "Unidentified" で届くが、ブラウザはページの中のフォーカスを動かさないので、こちらも動かさない。
        assert.equal(document.activeElement, closeSidebarBtn);
        keydown({ key: "Unidentified", code: "Tab", keyCode: 9, shiftKey: true, ctrlKey: true });
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, closeSidebarBtn, "Ctrl+Shift+Tab is left to the browser");

        // Safari などで、Option を押しながらの Shift+Tab はフォーカスを動かす操作なので、先頭で押すと番兵へ移す。
        keydown({ key: "Tab", code: "Tab", keyCode: 9, shiftKey: true, altKey: true });
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, sidebarFocusGuard, "Option+Shift+Tab continues from the end guard");

        // 先頭で押すと、key が "Tab" のときと同じく、番兵へ移してブラウザに任せる。押した箱から外した tabindex も付け直す。
        closeSidebarBtn.focus();
        ui.el.sidebarScrollArea.tabIndex = 0;
        unidentifiedShiftTab();
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, sidebarFocusGuard, "Shift+Tab continues from the end guard");
        assert.equal(ui.el.sidebarScrollArea.tabIndex, -1, "the scroll box is taken out of the Tab order again");

        // かな漢字変換の途中の Tab は、変換の側で扱う操作なので、最後の要素で押しても先頭へ戻さない。
        ui.el.openSettingsPanelBtn.focus();
        keydown({ key: "Tab", code: "Tab", keyCode: 229, shiftKey: false, isComposing: true });
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn, "a Tab during a conversion is left to the conversion");

        // 設定のパネルの先頭で押すと、key が "Tab" のときと同じく、ブラウザに任せる（パネルの番兵で折り返す）。
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        unidentifiedShiftTab();
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
    } finally {
        restoreDom();
    }
});

// Alt や Super を押しながらの Shift+Tab は、ブラウザや OS によって、フォーカスを動かさないことがある。
// 先頭から番兵へ移した後にブラウザが動かさないと、見えない番兵に残り、次の Tab でページの外へ出ていた。
test("sidebar: focus left on the end guard by a Shift+Tab the browser does not move goes back to the first control on keyup", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        const keydown = () => invokeListener(restoreDom.document, "keydown", {
            key: "Tab",
            code: "Tab",
            shiftKey: true,
            altKey: true,
            preventDefault() {}
        });
        const keyup = () => invokeListener(restoreDom.document, "keyup", { key: "Tab", code: "Tab", shiftKey: true, altKey: true });

        // 先頭で押すと番兵へ移す。ブラウザが動かさないまま Tab を離したら、先頭へ戻す。
        assert.equal(document.activeElement, closeSidebarBtn);
        keydown();
        assert.equal(document.activeElement, sidebarFocusGuard);
        keyup();
        assert.equal(document.activeElement, closeSidebarBtn, "the focus left on the end guard goes back to the first control");

        // ブラウザが番兵から後ろ向きに動かしたときは、離しても動かさない。
        keydown();
        assert.equal(document.activeElement, sidebarFocusGuard);
        ui.el.openSettingsPanelBtn.focus();
        keyup();
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn, "the focus the browser moved is kept");

        // 見出しの行の余白を押した後も、同じく先頭へ戻す。
        invokeListener(ui.el.sidebar, "mousedown", { target: ui.el.sidebarHeader });
        ui.el.openSettingsPanelBtn.blur();
        keydown();
        assert.equal(document.activeElement, sidebarFocusGuard);
        keyup();
        assert.equal(document.activeElement, closeSidebarBtn);
    } finally {
        restoreDom();
    }
});

// Tab を押し続けたまま修飾キーを先に離すと、Tab を離す前に、繰り返しの Tab が Shift なしで届く。
test("sidebar: a repeated Tab without Shift while focus is still on the end guard goes to the first control", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        let prevented = 0;
        const keydown = (modifiers: { shiftKey: boolean; altKey: boolean }) => invokeListener(restoreDom.document, "keydown", {
            key: "Tab",
            code: "Tab",
            ...modifiers,
            preventDefault() {
                prevented += 1;
            }
        });

        assert.equal(document.activeElement, closeSidebarBtn);
        keydown({ shiftKey: true, altKey: true });
        assert.equal(document.activeElement, sidebarFocusGuard);
        assert.equal(prevented, 0);
        keydown({ shiftKey: false, altKey: false });
        assert.equal(document.activeElement, closeSidebarBtn, "the repeated Tab goes to the first control instead of past the end guard");
        assert.equal(prevented, 1, "the browser does not move the focus past the end guard");
    } finally {
        restoreDom();
    }
});

// 見出しの行の余白を押すと、どの要素にもフォーカスがなくなり、ブラウザは押した行から Shift+Tab の移り先を探す。
// 行は先頭のボタンを中に含むので、サイドバーの中に移り先がなく、Chromium と WebKit はフォーカスをページの外へ出していた。
test("sidebar: Shift+Tab after pressing blank space before the first control wraps as it does on the first control", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard, settingsPanelGuards } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        let prevented = 0;
        const tab = (shiftKey: boolean) => invokeListener(restoreDom.document, "keydown", {
            key: "Tab",
            shiftKey,
            preventDefault() {
                prevented += 1;
            }
        });
        // ブラウザと同じく、押した要素へのフォーカスでも、余白を押して外れたときでも、知らせを出す。
        const press = (target: Element, focusTarget: HTMLElement | null) => {
            invokeListener(ui.el.sidebar, "mousedown", { target });
            if (focusTarget) {
                focusTarget.focus();
                invokeListener(restoreDom.document, "focusin", { target: focusTarget });
            } else {
                (document.activeElement as HTMLElement | null)?.blur();
            }
        };

        // 見出しの行の余白を押してから Shift+Tab を押すと、先頭で押したときと同じく、番兵へ移してブラウザに任せる。
        press(ui.el.sidebarHeader, null);
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, sidebarFocusGuard, "Shift+Tab continues from the end guard");

        // 見出しの行の余白を押した後に本文をなぞっても、ブラウザは起点を移さない。なぞったときは pointerdown だけが届き、
        // mousedown は届かないので、見出しの行を押したときと同じく扱う。
        press(ui.el.sidebarHeader, null);
        for (const element of [ui.el.sidebarScrollArea, ui.el.sidebar]) {
            void getFakeElement(element).dispatchListeners("pointerdown", { target: ui.el.sidebarScrollArea });
        }
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, sidebarFocusGuard, "a swipe does not replace the pressed element");

        // 先頭の要素より後ろの余白を押したときは、ブラウザが押した位置の前の要素へ移すので、任せる。
        press(ui.el.sidebarScrollArea, null);
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, null, "focus is left for the browser to move");

        // 押した後に要素へフォーカスが移ったら、ブラウザはそこから探すので、押した位置は使わない。
        press(ui.el.sidebarHeader, null);
        ui.el.openBookmarkPanelBtn.focus();
        invokeListener(restoreDom.document, "focusin", { target: ui.el.openBookmarkPanelBtn });
        ui.el.openBookmarkPanelBtn.blur();
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, null, "the pressed element is forgotten once an element gets focus");

        // 先頭のボタンを押したのにフォーカスが移らないブラウザ（Safari など）でも、先頭で押したときと同じく扱う。
        press(closeSidebarBtn, null);
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, sidebarFocusGuard);

        // 設定のパネルの見出しの余白を押した後の Shift+Tab は、ブラウザに任せる。ブラウザが動かさないキー（Linux の Chromium での
        // Alt+Shift+Tab など）では、フォーカスのないまま残る。ブラウザが見出しの前の番兵へ移したら、パネルの最後の要素へ回す。
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        press(ui.el.settingsSidebarPanel, null);
        tab(true);
        assert.equal(prevented, 0);
        assert.equal(document.activeElement, null, "a Shift+Tab the browser does not move leaves focus where it was");
        browserMovesFocusTo(settingsPanelGuards.start);
        assert.equal(document.activeElement, ui.el.closeSettingsSidebarBtn);
    } finally {
        restoreDom();
    }
});

// パネルの番兵は、中身のない要素なので、読み上げソフトに渡す情報から外す。外さないと、矢印キーで読み進めた読み上げソフトが
// 番兵へフォーカスを移し、パネルの反対の端へ飛ぶ（Linux の Orca で確認）。偽の DOM では確かめられないので、index.html を読む。
test("sidebar: each panel starts and ends with a focus guard hidden from assistive technology", async () => {
    const html = (await readFile(new URL("../public/index.html", import.meta.url), "utf8")).replace(/<!--[\s\S]*?-->/g, "");
    const settingsStart = html.indexOf('<div id="settings-sidebar-panel"');
    const bookmarkStart = html.indexOf('<div id="bookmark-sidebar-panel"');
    const bookmarkEnd = html.indexOf('<div class="main-content">');
    assert.ok(settingsStart >= 0 && settingsStart < bookmarkStart && bookmarkStart < bookmarkEnd);
    for (const panel of [html.slice(settingsStart, bookmarkStart), html.slice(bookmarkStart, bookmarkEnd)]) {
        const guards = [...panel.matchAll(/<span\b[^>]*\sdata-focus-guard="([a-z]+)"[^>]*>/g)];
        assert.deepEqual(guards.map(([, kind]) => kind), ["start", "end"]);
        for (const [tag] of guards) {
            assert.match(tag, /\stabindex="0"/);
            assert.match(tag, /\saria-hidden="true"/, "the guard is hidden from assistive technology");
        }
        // 先頭の番兵は見出しの行の前に、末尾の番兵は本文の後に置く。
        assert.ok(guards[0].index < panel.indexOf("sidebar-subpanel-header"));
        assert.ok(guards[1].index > panel.indexOf("sidebar-subpanel-body"));
    }
});

test("sidebar: native popover opens without fallback overlay and backdrop click closes", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn, overlay, mainContent } = createSidebarUiState();
        let showPopoverCount = 0;
        let hidePopoverCount = 0;
        ui.el.sidebar.showPopover = () => {
            showPopoverCount += 1;
        };
        ui.el.sidebar.hidePopover = () => {
            hidePopoverCount += 1;
        };
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies()
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});

        assert.equal(showPopoverCount, 1);
        assert.equal(overlay.classList.contains("show"), false);
        assert.equal(ui.el.sidebar.classList.contains("active"), true);
        assert.equal(mainContent.hasAttribute("inert"), true);

        invokeListener(ui.el.sidebar, "click", {
            target: ui.el.sidebar
        });

        assert.equal(hidePopoverCount, 1);
        assert.equal(ui.el.sidebar.classList.contains("active"), false);
        assert.equal(ui.el.sidebar.getAttribute("aria-hidden"), "true");
        assert.equal(openSidebarBtn.getAttribute("aria-expanded"), "false");
        assert.equal(mainContent.hasAttribute("inert"), false);
    } finally {
        restoreDom();
    }
});

test("sidebar: escape prioritizes settings panel over bookmark panel", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        let bookmarkCloseCount = 0;
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({
                bookmarkUiController: createBookmarkUiMock({
                    closeBookmarkModal() {
                        bookmarkCloseCount += 1;
                    }
                }).controller
            })
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        ui.el.settingsSidebarPanel.hidden = false;
        ui.el.bookmarkSidebarPanel.hidden = false;
        ui.el.openSettingsPanelBtn.focus();

        let prevented = false;
        invokeListener(restoreDom.document, "keydown", {
            key: "Escape",
            preventDefault() {
                prevented = true;
            }
        });

        assert.equal(prevented, true);
        assert.equal(ui.el.settingsSidebarPanel.hidden, true);
        assert.equal(ui.el.bookmarkSidebarPanel.hidden, false);
        assert.equal(bookmarkCloseCount, 1);
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn);
    } finally {
        restoreDom();
    }
});

test("sidebar: isOpen and closeSidebarMenu follow the open state and restore focus", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const openChangeCalls: boolean[] = [];
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({
                onOpenChange(open) {
                    openChangeCalls.push(open);
                }
            })
        });

        controller.setupUIHandlers();
        assert.equal(controller.isOpen(), false);
        openSidebarBtn.focus();
        invokeListener(openSidebarBtn, "click", {});
        assert.equal(controller.isOpen(), true);

        controller.closeSidebarMenu();
        controller.closeSidebarMenu();

        assert.equal(controller.isOpen(), false);
        assert.equal(ui.el.sidebar.classList.contains("active"), false);
        assert.deepEqual(openChangeCalls, [true, false]);
        assert.equal(document.activeElement, openSidebarBtn);
    } finally {
        restoreDom();
    }
});

test("sidebar: openBookmarkModal keeps an open sidebar open after the modal closes", () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const openChangeCalls: boolean[] = [];
        const { controller: bookmarkUiController, openBookmarkCalls } = createBookmarkUiMock();
        const controller = createSidebarController({
            ui,
            ...createSidebarDependencies({
                bookmarkUiController,
                onOpenChange(open) {
                    openChangeCalls.push(open);
                }
            })
        });

        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        controller.openBookmarkModal("song-7");

        assert.equal(controller.isOpen(), true);
        assert.deepEqual(openChangeCalls, [true]);
        assert.equal(openBookmarkCalls.length, 1);
        const [songKey, options] = openBookmarkCalls[0];
        assert.equal(songKey, "song-7");
        assert.equal(options?.closeSidebarOnExit, false);
    } finally {
        restoreDom();
    }
});
