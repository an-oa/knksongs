import test from "node:test";
import assert from "node:assert/strict";
import { createSidebarController } from "../app/ui/sidebar/ui.mts";
import { installFakeDom, invokeListener } from "./test-helpers.mts";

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

    openSidebarBtn.setAttribute("id", "open-sidebar");
    closeSidebarBtn.setAttribute("id", "close-sidebar");
    overlay.setAttribute("id", "sidebar-overlay");

    settingsSidebarPanel.hidden = true;
    bookmarkSidebarPanel.hidden = true;

    sidebarHeader.append(closeSidebarBtn);
    sidebarScrollArea.append(openBookmarkPanelBtn, openSettingsPanelBtn);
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

test("sidebar: Tab that leaves focus in place wraps to the first element, unless it was cancelled or moved", async () => {
    const restoreDom = installFakeDom();
    try {
        const { ui, openSidebarBtn } = createSidebarUiState();
        const controller = createSidebarController({ ui, ...createSidebarDependencies() });
        controller.setupUIHandlers();
        invokeListener(openSidebarBtn, "click", {});
        /** ブラウザが Tab を処理し終えるまで待つ。 */
        const afterTab = () => new Promise((resolve) => setTimeout(resolve, 0));

        // リンクを Tab で飛ばす設定のブラウザでは、最後のリンクの手前で Tab を押しても、フォーカスが動かない。
        ui.el.openBookmarkPanelBtn.focus();
        invokeListener(restoreDom.document, "keydown", { key: "Tab", shiftKey: false, defaultPrevented: false, preventDefault() {} });
        await afterTab();
        assert.equal(document.activeElement, ui.el.closeSidebarBtn, "focus that did not move wraps to the first element");

        // ブラウザが次の要素へ動かしたときは、そのままにする。
        ui.el.openBookmarkPanelBtn.focus();
        invokeListener(restoreDom.document, "keydown", { key: "Tab", shiftKey: false, defaultPrevented: false, preventDefault() {} });
        ui.el.openSettingsPanelBtn.focus();
        await afterTab();
        assert.equal(document.activeElement, ui.el.openSettingsPanelBtn, "focus moved by the browser stays");

        // ほかの処理が Tab を取り消したときは、動かなくても戻さない。
        ui.el.openBookmarkPanelBtn.focus();
        invokeListener(restoreDom.document, "keydown", { key: "Tab", shiftKey: false, defaultPrevented: true, preventDefault() {} });
        await afterTab();
        assert.equal(document.activeElement, ui.el.openBookmarkPanelBtn, "a cancelled Tab is left alone");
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
