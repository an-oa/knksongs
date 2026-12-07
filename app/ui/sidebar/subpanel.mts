/**
 * サイドバーの中で、絞り込みの上に重ねて開く設定とブックマークのパネルを扱う。
 *
 * パネルの表示、背面を操作できなくすること、閉じたときのフォーカスの戻し先を受け持つ。
 * 閉じているパネルと、パネルを開いている間の背面の絞り込みの部分は、DOM から外しておく（理由は detachElement）。
 * パネルの中身の描画と、外している要素への言語の文言の書き込みは、それぞれの呼び出し元と bootstrap が受け持つ。
 */

type SidebarSubpanelReturnFocusState = {
    returnFocusEl: HTMLElement | null;
};

type SidebarSubpanelControllerInput = {
    getPanel: () => HTMLElement | null | undefined;
    getSidebar: () => HTMLElement | null | undefined;
    getBackgroundElements: () => Array<Element | null | undefined>;
    getBackgroundToDetach: () => Element | null | undefined;
    getOpener: () => HTMLElement | null | undefined;
    state: SidebarSubpanelReturnFocusState;
};

type SidebarSubpanelOpenOptions = {
    returnFocusEl?: Element | null | undefined;
    focusEl?: HTMLElement | null | undefined;
};

type SidebarSubpanelCloseOptions = {
    restoreFocus?: boolean;
};

/** スクロールしている箱と、その位置。 */
type ScrollPosition = { box: Element; scrollTop: number };

/** DOM から外している要素ごとに、戻す位置の目印と、外す前のスクロールの位置を持つ。 */
const detachedElements = new WeakMap<Element, { marker: Comment; scrollPositions: ScrollPosition[] }>();

/**
 * 要素を、目印のコメントと入れ替えて DOM から外す。外しているときと、DOM にないときは何もしない。
 * 隠したり aria-hidden を付けたりしただけでは、Chromium は中のラベルや select の選択肢の一覧などを、同じアクセシビリティの
 * オブジェクトのまま残し、それを囲む要素だけを、出し直したときに作り直す。Linux の Orca は、残った要素の古い親を覚えたままになり、
 * ↓ で読み進めると、その要素から先へ進めなくなる。外しておくと、戻したときに中のオブジェクトがすべて作り直される。
 * @param element 外す要素
 */
function detachElement(element: Element): void {
    if (detachedElements.has(element) || !element.isConnected) return;
    const marker = document.createComment(element.id ? ` ${element.id} ` : "");
    // 外すと、要素と中の箱（パネルの中身など）のスクロールの位置は失われるので、外す前に覚えておく。
    const scrollPositions = [element, ...element.querySelectorAll("*")]
        .filter((box) => box.scrollTop > 0)
        .map((box) => ({ box, scrollTop: box.scrollTop }));
    // 選択範囲（読み上げソフトのキャレット）が中にあるまま外すと、ブラウザは選択範囲を外側の要素へ移す。
    // Chromium と Linux の Orca では、その移動で Orca の注目先がサイドバーの枠へ移る。続いてフォーカスを移した先が
    // ダイアログを開くボタン（「設定」の行など）だと、Orca はフォーカスモードに切り替わり、↓ で読み進められなくなる。
    // 外す前に選択範囲を消しておく。
    const selection = document.getSelection();
    if (selection && (element.contains(selection.anchorNode) || element.contains(selection.focusNode))) {
        selection.removeAllRanges();
    }
    element.replaceWith(marker);
    detachedElements.set(element, { marker, scrollPositions });
}

/**
 * DOM から外しておいた要素を、目印の位置へ戻す。外していないときは何もしない。
 * @param element 戻す要素
 * @returns 要素と中の箱のスクロールの位置を、外す前に戻す関数。隠している要素はスクロールできないので、表示してから呼ぶ
 */
function reattachElement(element: Element): () => void {
    const detached = detachedElements.get(element);
    if (!detached) return () => {};
    detachedElements.delete(element);
    detached.marker.replaceWith(element);
    return () => {
        detached.scrollPositions.forEach(({ box, scrollTop }) => {
            box.scrollTop = scrollTop;
        });
    };
}

/**
 * サイドバー内サブパネルの表示、背面 inert、フォーカス復帰をまとめて扱う controller を作成する。
 * @param input パネルと背面の要素、フォーカスの戻し先を持つ状態
 */
export function createSidebarSubpanelController({
    getPanel,
    getSidebar,
    getBackgroundElements,
    getBackgroundToDetach,
    getOpener,
    state
}: SidebarSubpanelControllerInput) {
    /**
     * サブパネルを表示し、必要に応じて初期フォーカスを移す。
     * 背面の絞り込みの部分は、パネルで隠れている間、DOM から外す。
     * @param options フォーカスの戻し先と、開いた後にフォーカスを移す要素
     */
    function open(options?: SidebarSubpanelOpenOptions): void {
        state.returnFocusEl = options?.returnFocusEl instanceof HTMLElement
            ? options.returnFocusEl
            : null;
        setBackgroundInert(true);
        const backgroundToDetach = getBackgroundToDetach();
        if (backgroundToDetach) detachElement(backgroundToDetach);
        const panel = getPanel();
        if (panel) {
            const restorePanelScroll = reattachElement(panel);
            panel.hidden = false;
            panel.setAttribute("aria-hidden", "false");
            restorePanelScroll();
        }
        if (options?.focusEl) {
            options.focusEl.focus();
        }
    }

    /**
     * サブパネルを隠して DOM から外し、背面を戻す。指定された場合は元の操作元へフォーカスを戻す。
     * @param options 元の操作元へフォーカスを戻すか
     */
    function close(options?: SidebarSubpanelCloseOptions): void {
        const shouldRestoreFocus = Boolean(options?.restoreFocus);
        const returnFocusEl = state.returnFocusEl;
        state.returnFocusEl = null;
        const panel = getPanel();
        if (panel) {
            blurPanelActiveElement(panel);
            // 隠すと中の箱のスクロールの位置を読めなくなるので、隠す前に外す。
            detachElement(panel);
            panel.hidden = true;
            panel.setAttribute("aria-hidden", "true");
        }
        const backgroundToDetach = getBackgroundToDetach();
        if (backgroundToDetach) reattachElement(backgroundToDetach)();
        setBackgroundInert(false);
        if (!shouldRestoreFocus) return;
        restoreFocus(returnFocusEl);
    }

    /**
     * サブパネル表示中のみ、背面のサイドバー要素をフォーカス対象外にする。
     * @param {boolean} isInert
     */
    function setBackgroundInert(isInert: boolean): void {
        getBackgroundElements().forEach((element) => {
            if (!element) return;
            if (isInert) {
                element.setAttribute("inert", "");
                element.setAttribute("aria-hidden", "true");
                return;
            }
            element.removeAttribute("inert");
            element.removeAttribute("aria-hidden");
        });
    }

    /**
     * パネルを隠す前に、内部に残っているフォーカスを外す。
     * @param {HTMLElement} targetPanel
     */
    function blurPanelActiveElement(targetPanel: HTMLElement): void {
        const active = document.activeElement;
        if (!(active instanceof HTMLElement)) return;
        if (!targetPanel.contains(active)) return;
        if (typeof active.blur === "function") {
            active.blur();
        }
    }

    /**
     * 戻り先がサイドバー内に残っていれば戻し、無効な場合は opener へ戻す。
     * @param {HTMLElement | null} returnFocusEl
     */
    function restoreFocus(returnFocusEl: HTMLElement | null): void {
        const sidebar = getSidebar();
        if (
            returnFocusEl &&
            returnFocusEl.isConnected &&
            typeof returnFocusEl.focus === "function" &&
            sidebar &&
            sidebar.contains(returnFocusEl)
        ) {
            returnFocusEl.focus();
            return;
        }
        const opener = getOpener();
        if (opener && typeof opener.focus === "function") {
            opener.focus();
        }
    }

    return {
        open,
        close
    };
}
