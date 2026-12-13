import { expect, type Locator, type Page } from "@playwright/test";

/**
 * 初期データ読み込み完了まで待機する。
 */
export async function waitForInitialLoad(page: Page) {
    await expect(page.locator("#searchBox")).toBeEnabled();
    await expect(page.locator("#resultCount")).not.toHaveText("接続中...");
}

/**
 * 指定フォームコントロールを囲む label を返す。
 */
export function getControlLabel(page: Page, selector: string) {
    return page.locator(selector).locator("xpath=ancestor::label[1]");
}

/**
 * 指定フォームコントロールの label をクリックする。
 */
export async function clickControlLabel(page: Page, selector: string) {
    const controlLabel = getControlLabel(page, selector);
    await expect(controlLabel).toBeVisible();
    await controlLabel.click();
}

/**
 * 検索サイドバーを開く。
 */
export async function openSidebar(page: Page) {
    await page.locator("#open-sidebar").click();
    await expect(page.locator("#sidebar")).toHaveAttribute("aria-hidden", "false");
    await expect(page.locator("#open-sidebar")).toHaveAttribute("aria-expanded", "true");
}

/**
 * 開いたサイドバーで Tab が止まるはずの要素を、文書の順に id で返す。
 * 番兵（サイドバーの末尾と、設定などのパネルの先頭と末尾）は、着いたらすぐ端の要素へ移すので含めない。
 * @param options.skipLinks リンクを Tab で飛ばす設定のブラウザで確かめるときは true
 */
export async function listSidebarTabStops(page: Page, options: { skipLinks: boolean }) {
    return page.locator("#sidebar").evaluate((sidebar, skipLinks) => {
        const candidates = sidebar.querySelectorAll<HTMLElement>("a[href], button, input, select, textarea, [tabindex]");
        return Array.from(candidates).filter((element) => {
            if (element.classList.contains("sidebar-focus-guard") || element.tabIndex < 0) return false;
            if (skipLinks && element instanceof HTMLAnchorElement) return false;
            if (element.matches(":disabled") || element.closest("[inert], [hidden]")) return false;
            return element.checkVisibility({ visibilityProperty: true });
        }).map((element) => `#${element.id}`);
    }, options.skipLinks);
}

/**
 * Tab (key に Shift+Tab を渡せば Shift+Tab) を指定の回数だけ押し、押すたびにフォーカスがある要素を id で返す。
 */
export async function pressTabRecordingFocus(page: Page, count: number, key: "Tab" | "Shift+Tab" = "Tab") {
    const visited: string[] = [];
    for (let i = 0; i < count; i++) {
        await page.keyboard.press(key);
        visited.push(await page.evaluate(() => `#${document.activeElement?.id ?? ""}`));
    }
    return visited;
}

/**
 * サイドバーの設定パネルを開く。
 */
export async function openSettingsPanel(page: Page) {
    await openSidebar(page);
    await page.locator("#open-settings-panel").click();
    await expect(page.locator("#settings-sidebar-panel")).toBeVisible();
}

/**
 * 検索サイドバーを閉じて結果一覧へ戻る。
 */
export async function closeSidebar(page: Page) {
    await page.locator("#close-sidebar").click();
    await expect(page.locator("#sidebar")).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator("#open-sidebar")).toHaveAttribute("aria-expanded", "false");
}

/**
 * サイドバーが開いていれば閉じる。開いている間はヘッダーの検索窓が inert になる。
 */
export async function closeSidebarIfOpen(page: Page) {
    if (await page.locator("#sidebar").getAttribute("aria-hidden") === "false") {
        await closeSidebar(page);
    }
}

/**
 * サイドバー popover の backdrop 領域をクリックする。
 */
export async function clickSidebarBackdrop(page: Page) {
    await page.mouse.click(20, 100);
}

/**
 * サイドバー popover が開き、背面が inert になっていることを確認する。
 */
export async function expectSidebarPopoverOpen(page: Page) {
    const sidebar = page.locator("#sidebar");
    await expect(sidebar).toHaveAttribute("aria-hidden", "false");
    await expect(page.locator("#open-sidebar")).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".main-content")).toHaveAttribute("inert", "");
    await expect
        .poll(() => sidebar.evaluate((element) => element.matches(":popover-open")))
        .toBe(true);
}

/**
 * サイドバーが開き終わるまで待つ。開く途中は画面の外から動いてくるので、測った位置がずれ、ポインタが画面の外を指す。
 * @param page 操作するページ
 */
export async function waitForSidebarToSettle(page: Page) {
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
        return animation.playState === "running" && target instanceof Element && Boolean(target.closest("#sidebar"));
    }).length), { message: "the sidebar finishes opening" }).toBe(0);
}

/**
 * サイドバー popover が閉じ、背面の inert が解除されていることを確認する。
 */
export async function expectSidebarPopoverClosed(page: Page) {
    const sidebar = page.locator("#sidebar");
    await expect(sidebar).toHaveAttribute("aria-hidden", "true");
    await expect(page.locator("#open-sidebar")).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".main-content")).not.toHaveAttribute("inert", "");
    await expect
        .poll(() => sidebar.evaluate((element) => element.matches(":popover-open")))
        .toBe(false);
}

/**
 * 指定の設定トグルを必要時だけ ON にする。
 */
export async function ensureToggleEnabled(page: Page, selector: string) {
    const toggle = page.locator(selector);
    const switchLabel = getControlLabel(page, selector);
    await expect(switchLabel).toBeVisible();
    if (await toggle.isChecked()) return;
    await switchLabel.click();
}

/**
 * 再生設定を有効化する。
 */
export async function enablePlaybackSettings(page: Page, options?: { continuousPlayback?: boolean }) {
    const settings = options || {};
    await openSettingsPanel(page);
    await ensureToggleEnabled(page, "#thumbnail-toggle");
    if (settings.continuousPlayback) {
        await page.evaluate(() => {
            if (!window.knkPlaybackSettings) throw new Error("Playback settings API is unavailable");
            window.knkPlaybackSettings.setExperimentalPlaybackSettings(true);
        });
        await expect(page.locator("#experimental-playback-settings")).toBeVisible();
        await ensureToggleEnabled(page, "#continuous-playback-toggle");
    }
    await page.locator("#close-settings-panel").click();
    await expect(page.locator("#open-settings-panel")).toBeVisible();
}

/**
 * サイドバーを閉じた状態で、ヘッダーの検索窓から曲タイトルで結果を絞り込む。
 */
export async function filterBySongTitle(page: Page, query: string) {
    await closeSidebarIfOpen(page);
    await page.locator("#searchBox").fill(query);
    await expect(page.locator("#searchBox")).toHaveValue(query);
}

/**
 * 利用者と同じく検索窓を押して検索語を入力し、フォーカスを残したまま結果が出るまで待つ。
 * テスト都合でフォーカスを外さず、入力からそのまま次の操作へ進む流れを確かめるときに使う。
 * @param page 操作するページ
 * @param query 入力する検索語
 * @param pressSearchBox 検索窓を押す操作。省略するとクリックする。タッチ画面ではタップを渡す
 */
export async function typeSearchQueryKeepingFocus(
    page: Page,
    query: string,
    pressSearchBox: (searchBox: Locator) => Promise<void> = (searchBox) => searchBox.click()
) {
    const searchBox = page.locator("#searchBox");
    await pressSearchBox(searchBox);
    await page.keyboard.type(query);
    await expect(page.locator(".song-card")).not.toHaveCount(0);
    await expect(searchBox).toBeFocused();
}

/**
 * タイトルを含む結果カードを返す。
 */
export function getSongCard(page: Page, title: string) {
    return page.locator(".song-card").filter({ hasText: title });
}

/**
 * 指定した曲カードからブックマークを作成する。
 */
export async function createBookmarkFromSong(page: Page, { bookmarkName, songTitle }: { bookmarkName: string; songTitle: string }) {
    await closeSidebarIfOpen(page);
    await page.locator("#searchBox").fill(songTitle);
    await expect(page.locator("#searchBox")).toHaveValue(songTitle);

    const songCard = getSongCard(page, songTitle);
    await expect(songCard).toBeVisible();

    await songCard.locator(".add-to-bookmark-btn").click();
    await expect(page.locator("#bookmark-sidebar-panel")).toBeVisible();
    await page.locator("#bookmark-panel-new-name").fill(bookmarkName);
    await page.locator("#bookmark-panel-create-btn").click();
}

/**
 * 指定名のブックマーク項目を返す。
 */
export function getBookmarkItem(page: Page, bookmarkName: string) {
    return page.locator(".bookmark-item").filter({ hasText: bookmarkName });
}

/**
 * ブックマーク通知 toast の文言と popover 表示を確認する。
 */
export async function expectBookmarkToast(page: Page, message: string) {
    const toast = page.locator(".bookmark-toast");
    await expect(toast.locator(".bookmark-toast-message")).toHaveText(message);
    await expect
        .poll(() => toast.evaluate((element) => element.matches(":popover-open")))
        .toBe(true);
    return toast;
}

/**
 * ブックマーク管理パネルを開く。曲の追加後などでサイドバーが閉じていれば先に開く。
 */
export async function openBookmarkPanel(page: Page) {
    if (await page.locator("#sidebar").getAttribute("aria-hidden") !== "false") {
        await openSidebar(page);
    }
    await page.locator("#open-bookmark-panel").click();
    await expect(page.locator("#bookmark-sidebar-panel")).toBeVisible();
}

/**
 * 対象の要素にフォーカスが届くまで Tab キーを押し、キーボードだけで到達できることを確かめる。
 * @param page 操作するページ
 * @param target フォーカスを届かせたい要素
 * @param maxPresses 到達を諦めるまでに押す Tab の回数
 */
export async function pressTabUntilFocused(page: Page, target: Locator, maxPresses = 12) {
    for (let pressCount = 0; pressCount < maxPresses; pressCount += 1) {
        if (await target.evaluate((element) => element === document.activeElement)) return;
        await page.keyboard.press("Tab");
    }
    await expect(target).toBeFocused();
}

/**
 * サムネイルの画像を読み込み終えるまで待つ。印を撮って比べる前に、画像の描画を揃える。
 * @param thumb 待つサムネイルの枠
 */
export async function waitForThumbnailImage(thumb: Locator) {
    await expect(thumb).toBeVisible();
    await expect.poll(() => thumb.locator("img").evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);
}

/** サムネイルの中の正方形の範囲。中心の位置はサムネイルの中心からのずれで、どれも CSS ピクセルで表す。 */
export interface ThumbnailArea {
    x: number;
    y: number;
    size: number;
}

/** 再生の印を丸ごと含む範囲。印は 19×22px の三角で、強制色モードの縁取りを足しても収まる。 */
export const PLAY_MARK_AREA: ThumbnailArea = { x: 0, y: 0, size: 28 };

/** 印から離れていて、サムネイルの画像だけが写る範囲の、中心からの横のずれ。 */
const THUMBNAIL_IMAGE_ONLY_OFFSET_X = -60;

/**
 * サムネイルのうち、指定した範囲に画像しか写っていないかを調べる。
 * 1 色で塗ったサムネイルでは、同じ大きさで印から離れた範囲と同じ画像になれば、その範囲には何も描かれていない。
 * 画素を読まずに、印が描かれているか、印の形の外が塗られていないかを確かめるために使う。
 * @param page 撮るページ
 * @param thumb 調べるサムネイルの枠
 * @param area 調べる範囲
 * @returns 範囲に画像しか写っていなければ true
 */
export async function showsOnlyThumbnailImage(page: Page, thumb: Locator, area: ThumbnailArea) {
    const box = await thumb.boundingBox();
    if (!box) throw new Error("The thumbnail is not shown");
    const capture = (x: number, y: number) => page.screenshot({
        clip: {
            x: box.x + box.width / 2 + x - area.size / 2,
            y: box.y + box.height / 2 + y - area.size / 2,
            width: area.size,
            height: area.size
        }
    });
    const target = await capture(area.x, area.y);
    const imageOnly = await capture(THUMBNAIL_IMAGE_ONLY_OFFSET_X, 0);
    return target.equals(imageOnly);
}
