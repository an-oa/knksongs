import test from "node:test";
import assert from "node:assert/strict";
import { createSidebarController } from "../app/ui/sidebar/ui.mts";
import { getFakeElement, installFakeDom, invokeListener } from "./test-helpers.mts";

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

    openSidebarBtn.setAttribute("id", "open-sidebar");
    closeSidebarBtn.setAttribute("id", "close-sidebar");
    overlay.setAttribute("id", "sidebar-overlay");

    settingsSidebarPanel.hidden = true;
    bookmarkSidebarPanel.hidden = true;

    sidebarHeader.append(closeSidebarBtn);
    sidebarScrollArea.append(openBookmarkPanelBtn, openSettingsPanelBtn, sidebarFocusGuard);
    settingsSidebarPanel.append(closeSettingsPanelBtn, closeSettingsSidebarBtn);
    bookmarkSidebarPanel.append(closeBookmarkPanelBtn, closeBookmarkSidebarBtn);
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
        overlay,
        mainContent
    };
}

type BookmarkUiMockOverrides = Partial<Parameters<typeof createSidebarController>[0]["bookmarkUiController"]>;

/** ブックマーク操作の既定モックと、モーダルを開く呼び出し記録を作る。 */
function createBookmarkUiMock(overrides: BookmarkUiMockOverrides = {}) {
    const openBookmarkCalls: Parameters<NonNullable<BookmarkUiMockOverrides["openBookmarkModal"]>>[] = [];
    const controller = {
        closeBookmarkModal() {},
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
        assert.equal(ui.el.sidebarHeader.nextSibling, ui.el.sidebarScrollArea);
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

// Chromium と Linux の Orca では、キャレットのある部分を外すと、ブラウザが選択範囲をサイドバーの枠へ移し、
// Orca が「設定」の行でフォーカスモードに切り替わる。外す部分にある選択範囲だけを消す (ui/sidebar/subpanel)。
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
        const { ui, openSidebarBtn, closeSidebarBtn, sidebarFocusGuard } = createSidebarUiState();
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

        // 設定のパネルを開いている間は、番兵を操作できない。先頭で Shift+Tab を押すと、パネルの最後の要素へ移す。
        invokeListener(ui.el.openSettingsPanelBtn, "click", {});
        assert.equal(document.activeElement, ui.el.closeSettingsPanelBtn);
        tab(true);
        assert.equal(prevented, 2);
        assert.equal(document.activeElement, ui.el.closeSettingsSidebarBtn, "the end guard is not used behind a panel");
    } finally {
        restoreDom();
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
