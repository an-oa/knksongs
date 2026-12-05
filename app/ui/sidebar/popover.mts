type SidebarPopoverControllerInput = {
    sidebar: HTMLElement | null;
    sidebarSheet: Element | null | undefined;
    mainContent: Element | null | undefined;
    openButton: HTMLElement | null;
    hideDelayMs?: number;
};

/**
 * サイドバーの native Popover API と fallback 表示状態を管理する。
 */
export function createSidebarPopoverController(input: SidebarPopoverControllerInput) {
    const {
        sidebar,
        sidebarSheet,
        mainContent,
        openButton,
        hideDelayMs = 350
    } = input;
    let hidePopoverTimer: ReturnType<typeof setTimeout> | 0 = 0;

    /**
     * サイドバーで native Popover API を利用できるか判定する。
     * @returns {boolean}
     */
    function canUsePopover(): boolean {
        return Boolean(
            sidebar &&
            typeof sidebar.showPopover === "function" &&
            typeof sidebar.hidePopover === "function"
        );
    }

    /**
     * 予約済みの Popover 非表示処理を取り消す。
     */
    function clearPendingHide(): void {
        if (!hidePopoverTimer) return;
        clearTimeout(hidePopoverTimer);
        hidePopoverTimer = 0;
    }

    /**
     * サイドバーを top layer へ昇格する。
     * @returns {boolean}
     */
    function show(): boolean {
        clearPendingHide();
        if (!sidebar || !canUsePopover()) return false;
        try {
            if (typeof sidebar.matches === "function" && sidebar.matches(":popover-open")) {
                return true;
            }
            sidebar.showPopover();
            return true;
        } catch {
            return false;
        }
    }

    /**
     * サイドバーを top layer から外す。
     */
    function hidePopover(): void {
        if (!sidebar || !canUsePopover()) return;
        try {
            if (typeof sidebar.matches === "function" && !sidebar.matches(":popover-open")) return;
            sidebar.hidePopover();
        } catch {
            // showPopover/hidePopover can throw when the browser has already changed state.
        }
    }

    /**
     * 閉じた後のトランジション完了を待って Popover を非表示にする。
     */
    function scheduleHideAfterClose(): void {
        if (!sidebar || !canUsePopover()) return;
        clearPendingHide();
        if (!(sidebarSheet instanceof HTMLElement)) {
            hidePopover();
            return;
        }
        const hideIfClosed = (): void => {
            hidePopoverTimer = 0;
            if (sidebar.classList.contains("active")) return;
            hidePopover();
        };
        const removeTransitionListener = (): void => {
            if (typeof sidebarSheet.removeEventListener === "function") {
                sidebarSheet.removeEventListener("transitionend", onTransitionEnd);
            }
        };
        const onTransitionEnd = (event: TransitionEvent): void => {
            if (event.target !== sidebarSheet || event.propertyName !== "transform") return;
            removeTransitionListener();
            clearPendingHide();
            hideIfClosed();
        };
        if (typeof sidebarSheet.addEventListener === "function") {
            sidebarSheet.addEventListener("transitionend", onTransitionEnd);
        }
        hidePopoverTimer = setTimeout(() => {
            removeTransitionListener();
            hideIfClosed();
        }, hideDelayMs);
    }

    /**
     * 背面の main コンテンツをフォーカス・支援技術対象外にする。
     * @param {boolean} isInert
     */
    function setMainContentInert(isInert: boolean): void {
        if (!(mainContent instanceof HTMLElement)) return;
        if (isInert) {
            mainContent.setAttribute("inert", "");
            return;
        }
        mainContent.removeAttribute("inert");
    }

    /**
     * サイドバーと開閉ボタンのARIA状態を同期する。
     * 閉じたサイドバーは、閉じる動きのために描いたまま画面の外に残るので、inert を付けて Tab で中へ入れないようにする。
     * 開くときは、中へフォーカスを移す前に外す。
     * @param isExpanded サイドバーが開いていれば true
     */
    function syncExpandedState(isExpanded: boolean): void {
        if (sidebar) {
            sidebar.setAttribute("aria-hidden", isExpanded ? "false" : "true");
            if (isExpanded) sidebar.removeAttribute("inert");
            else sidebar.setAttribute("inert", "");
        }
        if (openButton) openButton.setAttribute("aria-expanded", isExpanded ? "true" : "false");
    }

    return {
        show,
        scheduleHideAfterClose,
        clearPendingHide,
        setMainContentInert,
        syncExpandedState
    };
}
