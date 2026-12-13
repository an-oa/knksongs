/**
 * サイドバーの中で、絞り込みの上に重ねて開く設定とブックマークのパネルを扱う。
 *
 * パネルの表示、背面を操作できなくすること、閉じたときのフォーカスの戻し先を受け持つ。
 * 閉じているパネルと、パネルを開いている間の背面の絞り込みの部分は、DOM から外しておく（理由は detachElement）。
 * 行き来では、移り先を離れる側の部分の直後に入れて、先にフォーカスを移し、離れる側の部分は描画を 2 回待ってから外す
 * （理由は docs/DESIGN.md のサイドバーの節）。描画を 2 回待つ予約は、絞り込みの末尾の番兵でも使う。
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

/** パネルとの行き来で、DOM から外す側の部分。 */
type LeavingPart = "background" | "panel";

/** 次の描画の後に予約している、外す処理。 */
type PendingLeave = { kind: LeavingPart; run: () => void; cancel: () => void };

/**
 * 離れる側の部分に、外すまでの間付ける class。読み上げソフトに残したまま、操作できない部分として扱う。
 * inert や aria-hidden を付けると、読み上げソフトにはその時点で外れたように見えるので、代わりにこの class で示す。
 * サイドバーの Tab の折り返しで、操作できる要素からこの中の要素を除く（ui/sidebar/ui の isOperable）。
 */
export const SIDEBAR_PART_LEAVING_CLASS = "sidebar-part-leaving";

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
    // 選択範囲（読み上げソフトのキャレット）が中にあるまま外すと、ブラウザは選択範囲を、外した要素の親（サイドバーの枠）へ移す。
    // Linux の Orca は、そのキャレットの移動に合わせて、読む位置を枠の末尾へ移す。パネルの中を ↓ で読んでから Esc で戻ると、
    // 行を読んだ後の ↓ では何も読まず、↑ では見出しの方へ戻ってしまう（Firefox と Chromium で確認）。外す前に選択範囲を消しておく。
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
 * @param after 指定したときは、目印の位置ではなく、この要素の直後へ戻す。この要素がページにないときは、目印の位置へ戻す
 * @returns 要素と中の箱のスクロールの位置を、外す前に戻す関数。隠している要素はスクロールできないので、表示してから呼ぶ
 */
function reattachElement(element: Element, after?: Element | null): () => void {
    const detached = detachedElements.get(element);
    if (!detached) return () => {};
    detachedElements.delete(element);
    if (after?.isConnected) {
        detached.marker.remove();
        after.after(element);
    } else {
        detached.marker.replaceWith(element);
    }
    return () => {
        detached.scrollPositions.forEach(({ box, scrollTop }) => {
            box.scrollTop = scrollTop;
        });
    };
}

/**
 * 次の描画が終わった後に関数を呼ぶよう予約する。描画を 2 回待ち、2 回目の描画の始めに呼ぶ。
 * フォーカスの移動と、離れる側の要素を読み上げソフトに渡す情報から外すのを、別の描画に分けて届けるために使う。
 * パネルとの行き来に加えて、絞り込みの末尾の番兵から離れたときにも使う（ui.mts）。
 * @param callback 呼ぶ関数
 * @returns 予約を取り消す関数
 */
export function afterNextFrame(callback: () => void): () => void {
    let frame = 0;
    const firstFrame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(callback);
    });
    // 1 回目の描画の前なら、まだ 2 回目を予約していないので、1 回目を取り消す。
    if (frame === 0) frame = firstFrame;
    return () => cancelAnimationFrame(frame);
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
    // 離れる側の部分を外す処理のうち、次の描画の後に予約しているもの。
    let pendingLeave: PendingLeave | null = null;
    /**
     * サブパネルを表示し、必要に応じて初期フォーカスを移す。
     * 背面の絞り込みの部分は、パネルで隠れている間、DOM から外す。
     * @param options フォーカスの戻し先と、開いた後にフォーカスを移す要素
     */
    function open(options?: SidebarSubpanelOpenOptions): void {
        state.returnFocusEl = options?.returnFocusEl instanceof HTMLElement
            ? options.returnFocusEl
            : null;
        // 閉じたパネルを外す前に開き直したときは、外すのを取りやめる。ほかに待っている処理は、ここで済ませる。
        if (!cancelPendingLeave("panel")) finishPendingLeave();
        const panel = getPanel();
        if (panel) {
            // 移り先のパネルは、離れる側の絞り込みの部分の直後に入れる（理由は close）。
            const restorePanelScroll = reattachElement(panel, getBackgroundToDetach());
            panel.hidden = false;
            panel.setAttribute("aria-hidden", "false");
            panel.classList.remove(SIDEBAR_PART_LEAVING_CLASS);
            restorePanelScroll();
        }
        if (options?.focusEl) {
            options.focusEl.focus();
        }
        // 見出しは今すぐ背面にする。絞り込みの部分を外すのは、フォーカスの移動を読み上げソフトへ届けた後にし、
        // そのときは外すことだけを行う。同じ処理で見出しも背面にすると、Chromium は絞り込みの部分が外れたことを知らせない。
        // パネルは背面に重ねて描くので、外すまでの間も背面は見えない。
        const backgroundToDetach = getBackgroundToDetach();
        setBackgroundInert(true, backgroundToDetach);
        backgroundToDetach?.classList.add(SIDEBAR_PART_LEAVING_CLASS);
        scheduleLeave("background", leaveBackground);
    }

    /** 背面の絞り込みの部分を DOM から外し、戻したときのために操作できない状態にしておく。 */
    function leaveBackground(): void {
        const backgroundToDetach = getBackgroundToDetach();
        if (!backgroundToDetach) return;
        detachElement(backgroundToDetach);
        setInert(backgroundToDetach, true);
        backgroundToDetach.classList.remove(SIDEBAR_PART_LEAVING_CLASS);
    }

    /**
     * 離れる側の部分を外す処理を、次の描画の後に予約する。前の予約が残っていれば、先に済ませる。
     * @param kind 外す部分
     * @param run 外す処理
     */
    function scheduleLeave(kind: LeavingPart, run: () => void): void {
        finishPendingLeave();
        const pending: PendingLeave = { kind, run, cancel: () => {} };
        pendingLeave = pending;
        pending.cancel = afterNextFrame(() => {
            // 予約したときと同じ処理を待っているときだけ行う。取り消しや前倒しの後に呼ばれても、何もしない。
            if (pendingLeave !== pending) return;
            pendingLeave = null;
            run();
        });
    }

    /**
     * 予約している、外す処理があれば、すぐに済ませる。
     * サイドバーで Tab を押したときにも、ブラウザがフォーカスを移す前に呼ぶ（ui/sidebar/ui）。
     */
    function finishPendingLeave(): void {
        if (!pendingLeave) return;
        const { run, cancel } = pendingLeave;
        pendingLeave = null;
        cancel();
        run();
    }

    /**
     * 予約している、外す処理が kind の部分のものなら取り消す。
     * @param kind 戻す部分
     * @returns 取り消したら true
     */
    function cancelPendingLeave(kind: LeavingPart): boolean {
        if (pendingLeave?.kind !== kind) return false;
        pendingLeave.cancel();
        pendingLeave = null;
        return true;
    }

    /**
     * サブパネルを隠して DOM から外し、背面を戻す。指定された場合は元の操作元へフォーカスを戻す。
     * @param options 元の操作元へフォーカスを戻すか
     */
    function close(options?: SidebarSubpanelCloseOptions): void {
        const shouldRestoreFocus = Boolean(options?.restoreFocus);
        const returnFocusEl = state.returnFocusEl;
        state.returnFocusEl = null;
        // 背面を外す前に閉じたときは、外すのを取りやめる。ほかに待っている処理は、ここで済ませる。
        if (!cancelPendingLeave("background")) finishPendingLeave();
        // 戻す前に背面の状態を解いておき、絞り込みの部分は、操作できる状態で 1 度に戻す。
        setBackgroundInert(false);
        const backgroundToDetach = getBackgroundToDetach();
        const panel = getPanel();
        if (backgroundToDetach) {
            backgroundToDetach.classList.remove(SIDEBAR_PART_LEAVING_CLASS);
            // フォーカスを戻すときは、絞り込みの部分を、離れる側のパネルの直後に入れる。↓ で読んだ直後のマウスでの移動を
            // Linux の Orca が受け取らないと、Orca は外れた部分の次の要素の先頭から読み進めようとする。外れた部分が
            // シートの最後の要素だと、読む位置を見失い、続く ↑↓ で何も読まなかった。パネルは重ねて描くので、見た目は変わらない。
            reattachElement(backgroundToDetach, shouldRestoreFocus ? panel : null)();
        }
        if (!shouldRestoreFocus) {
            if (panel) leavePanel(panel);
            return;
        }
        // フォーカスを戻すときは、パネルを外すのを、フォーカスの移動を読み上げソフトへ届けた後にする。
        // それまでの間は、パネルを透明にして、押せないようにしておく。
        if (panel) panel.classList.add(SIDEBAR_PART_LEAVING_CLASS);
        restoreFocus(returnFocusEl);
        if (panel) scheduleLeave("panel", () => leavePanel(panel));
    }

    /**
     * パネルを隠して DOM から外す。
     * @param panel 外すパネル
     */
    function leavePanel(panel: HTMLElement): void {
        blurPanelActiveElement(panel);
        // 隠すと中の箱のスクロールの位置を読めなくなるので、隠す前に外す。
        detachElement(panel);
        panel.hidden = true;
        panel.setAttribute("aria-hidden", "true");
        panel.classList.remove(SIDEBAR_PART_LEAVING_CLASS);
    }

    /**
     * サブパネル表示中のみ、背面のサイドバー要素をフォーカス対象外にする。
     * @param isInert フォーカス対象外にするか
     * @param except 対象から除く要素
     */
    function setBackgroundInert(isInert: boolean, except?: Element | null): void {
        getBackgroundElements().forEach((element) => {
            if (!element || element === except) return;
            setInert(element, isInert);
        });
    }

    /**
     * 要素を、操作も読み上げもできない状態にするか、戻す。
     * @param element 対象の要素
     * @param isInert 操作も読み上げもできない状態にするか
     */
    function setInert(element: Element, isInert: boolean): void {
        if (isInert) {
            element.setAttribute("inert", "");
            element.setAttribute("aria-hidden", "true");
            return;
        }
        element.removeAttribute("inert");
        element.removeAttribute("aria-hidden");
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
        close,
        finishPendingLeave
    };
}
