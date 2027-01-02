import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./support/input-event-log.mts";
import { installNetworkMocks } from "./support/network-mocks.mts";
import { routeSolidColorThumbnails, waitForMockYoutube } from "./support/mock-youtube.mts";
import {
    PLAY_MARK_AREA,
    closeSidebar,
    createBookmarkFromSong,
    enablePlaybackSettings,
    filterBySongTitle,
    getBookmarkItem,
    getSongCard,
    openBookmarkPanel,
    openSidebar,
    showsOnlyThumbnailImage,
    waitForInitialLoad,
    waitForThumbnailImage,
    type ThumbnailArea
} from "./support/ui-helpers.mts";

/**
 * 今の画面を axe で検査し、違反した規則と要素を返す。
 * 規則は絞らず、WCAG の達成基準と best-practice の両方を見る。
 * axe が判定できなかった項目 (incomplete) は違反に数えない。疑似要素の背景に重なる文字のコントラストなどが当たる。
 * @param page 検査するページ
 * @returns 違反した規則の id と、対象の要素のセレクター
 */
async function findAccessibilityViolations(page: Page) {
    const results = await new AxeBuilder({ page }).analyze();
    return results.violations.map((violation) => ({
        rule: violation.id,
        elements: violation.nodes.map((node) => node.target.join(" "))
    }));
}

/**
 * 今の画面に axe の違反がないことを確かめる。
 * @param page 検査するページ
 * @param screen 失敗したときに出す画面の名前
 */
async function expectNoAccessibilityViolations(page: Page, screen: string) {
    await test.step(`axe: ${screen}`, async () => {
        expect(await findAccessibilityViolations(page), `accessibility violations on: ${screen}`).toEqual([]);
    });
}

test.beforeEach(async ({ page }) => {
    await installNetworkMocks(page);
});

test("the page is divided into banner, search, main, and footer landmarks", async ({ page }) => {
    await page.goto("/");
    await waitForInitialLoad(page);

    // header と footer は main の外に置き、ページ全体のランドマークとして読み上げ環境から移動できるようにする。
    const banner = page.getByRole("banner");
    const main = page.getByRole("main");
    const footer = page.getByRole("contentinfo");
    await expect(banner).toHaveCount(1);
    await expect(main).toHaveCount(1);
    await expect(footer).toHaveCount(1);
    await expect(banner.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(main.getByRole("heading", { level: 2, name: "検索結果" })).toHaveCount(1);
    await expect(main.locator("#resultList")).toHaveCount(1);
    await expect(footer).toContainText("本サイトは非公式のファンメイドです。");

    // 検索窓は search のランドマークに入れる。
    const search = page.getByRole("search");
    await expect(search).toHaveCount(1);
    await expect(search.getByRole("textbox", { name: "曲名・アーティスト名・読みで検索" })).toHaveCount(1);
    await expect(banner.getByRole("search")).toHaveCount(1);
});

test("the footer links to the contact form in a new tab", async ({ page }) => {
    await page.goto("/");
    await waitForInitialLoad(page);

    // 案内文の中の「お問い合わせフォーム」だけをリンクにする。
    const footer = page.getByRole("contentinfo");
    await expect(footer).toContainText("修正・削除のご依頼などは、お問い合わせフォームからご連絡ください。");
    const contactLink = footer.getByRole("link", { name: "お問い合わせフォーム", exact: true });
    await expect(contactLink).toHaveAttribute("href", "https://forms.gle/FxxYbv999Ej665Ut7");
    await expect(contactLink).toHaveAttribute("target", "_blank");
});

test("the footer links to the privacy section and the source code in new tabs", async ({ page }) => {
    await page.goto("/");
    await waitForInitialLoad(page);

    const footer = page.getByRole("contentinfo");
    await expect(footer).toContainText("検索条件やブックマークはブラウザに保存されます。運営者への送信や、独自のアクセス解析は行いません。");
    const privacyHeading = "プライバシーと保存データ";
    const privacyLink = footer.getByRole("link", { name: privacyHeading, exact: true });
    await expect(privacyLink).toHaveAttribute("target", "_blank");
    await expect(privacyLink).toHaveAttribute("rel", "noopener noreferrer");
    const privacyUrl = new URL(await privacyLink.getAttribute("href") ?? "");
    expect(privacyUrl.origin + privacyUrl.pathname).toBe("https://github.com/an-oa/knksongs");
    expect(decodeURIComponent(privacyUrl.hash.slice(1))).toBe(privacyHeading);
    // README の見出しを変えると、リンクが節ではなくページの先頭を開くようになる。
    const readme = await readFile(new URL("../../README.md", import.meta.url), "utf8");
    expect(readme.split(/\r?\n/)).toContain(`## ${privacyHeading}`);

    const sourceCodeLink = footer.getByRole("link", { name: "ソースコード（GitHub）", exact: true });
    await expect(sourceCodeLink).toHaveAttribute("href", "https://github.com/an-oa/knksongs");
    await expect(sourceCodeLink).toHaveAttribute("target", "_blank");
    await expect(sourceCodeLink).toHaveAttribute("rel", "noopener noreferrer");

    // 狭い画面でも、リンクの枠が複数に分かれない。
    await page.setViewportSize({ width: 375, height: 667 });
    for (const link of [privacyLink, sourceCodeLink]) {
        expect(await link.evaluate((element) => element.getClientRects().length)).toBe(1);
    }
});

/**
 * 検索結果を 0 件にして、フッターまでの並びを短くする。
 * 曲の読み込みが終わったときと検索したときはページが先頭へ戻るので、両方が終わるまで待つ。
 * @param page 操作するページ
 */
async function showNoResults(page: Page) {
    await waitForInitialLoad(page);
    await filterBySongTitle(page, "Manual Song");
    await expect(getSongCard(page, "Manual Song")).toBeVisible();
    await filterBySongTitle(page, "no-such-song-for-the-footer-check");
    await expect(page.locator(".result-empty-state")).toBeVisible();
}

test("keyboard focus on a footer link cut off at the bottom of the screen brings the whole link into view", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 400 });
    await page.goto("/");
    await showNoResults(page);

    const footer = page.getByRole("contentinfo");
    const contactLink = footer.getByRole("link", { name: "お問い合わせフォーム", exact: true });
    const privacyLink = footer.getByRole("link", { name: "プライバシーと保存データ", exact: true });
    // リンクの下端が画面の下端から何 px はみ出しているか。
    const readOverflow = () => privacyLink.evaluate((link) => link.getBoundingClientRect().bottom - window.innerHeight);
    // リンクの下半分だけが画面の外に出る位置へスクロールする。
    const scrollToHalfHidden = async () => {
        await privacyLink.evaluate((link) => {
            const rect = link.getBoundingClientRect();
            window.scrollBy(0, rect.bottom - window.innerHeight - rect.height / 2);
        });
        const overflow = await readOverflow();
        expect(overflow).toBeGreaterThan(5);
        expect(overflow).toBeLessThan((await privacyLink.boundingBox())?.height ?? 0);
    };

    await contactLink.focus();
    await scrollToHalfHidden();
    await page.keyboard.press("Tab");
    await expect(privacyLink).toBeFocused();
    // リンクの外側に描く 3px のフォーカス枠まで画面に入る。
    await expect.poll(readOverflow).toBeLessThanOrEqual(-3);

    // 余白をクリックした後の Tab のように、移動元の要素がないときも同じ。
    await privacyLink.evaluate((link) => link.blur());
    await scrollToHalfHidden();
    await privacyLink.evaluate((link) => link.focus({ preventScroll: true }));
    await expect.poll(readOverflow).toBeLessThanOrEqual(-3);

    // リンクから離れた位置を読んでいる間に別のタブから戻ったときは、フォーカスが戻っても動かさない。
    await privacyLink.evaluate((link) => link.blur());
    await page.evaluate(() => window.scrollTo(0, 0));
    expect(await readOverflow()).toBeGreaterThan(50);
    await privacyLink.evaluate((link) => link.focus({ preventScroll: true }));
    await expect(privacyLink).toBeFocused();
    // 起きないことを確かめるので、スクロールが反映される 2 フレームを待つ。
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
});

/**
 * 再表示されたヘッダーの下の線と、リンクの外側に描くフォーカス枠が重ならないことを確かめる。
 * @param page 操作するページ
 * @param link フォーカスしているリンク
 */
async function expectFocusFrameBelowHeader(page: Page, link: Locator) {
    // 上方向のスクロールで戻ってくるヘッダーが、出終わってから比べる。
    const header = page.locator(".header");
    await expect(header).not.toHaveClass(/is-auto-hidden/);
    await expect.poll(async () => (await header.boundingBox())?.y).toBe(0);
    const headerBottom = await header.evaluate((element) => (
        element.getBoundingClientRect().bottom + Number.parseFloat(getComputedStyle(element, "::after").height)
    ));
    const frameTop = await link.evaluate((element) => (
        element.getBoundingClientRect().top - Number.parseFloat(getComputedStyle(element).outlineWidth)
    ));
    expect(frameTop).toBeGreaterThanOrEqual(headerBottom);
}

// 文字を拡大した低い画面。ブラウザごとにスクロールの止まる位置が違い、ヘッダーに隠れやすい条件も違うので、組み合わせを分けて確かめる。
for (const { height, fontSize } of [
    { height: 240, fontSize: 16.5 },
    { height: 240, fontSize: 22 },
    { height: 300, fontSize: 22 }
]) {
    test(`Shift+Tab back to a footer link does not leave it behind the header (${height}px high, ${fontSize}px text)`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height });
        await page.goto("/?lang=en");
        await showNoResults(page);
        const footer = page.getByRole("contentinfo");
        await footer.evaluate((element, size) => { element.style.fontSize = `${size}px`; }, fontSize);

        const contactLink = footer.getByRole("link", { name: "contact form", exact: true });
        await contactLink.focus();
        await page.keyboard.press("Tab");
        await page.keyboard.press("Tab");
        await expect(footer.getByRole("link", { name: "Source code (GitHub)", exact: true })).toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Shift+Tab");
        await expect(contactLink).toBeFocused();

        await expectFocusFrameBelowHeader(page, contactLink);
    });
}

// 問い合わせリンクの折り返しを止めないと、英語の幅 375px と日本語の幅 320px では、前の文に続いて 2 行に分かれる。
// 日本語の幅 480px では、余白を縮めると、戻ったリンクがヘッダーに完全に隠れる。
for (const { lang, width, fontSize, contactName, privacyName } of [
    { lang: "en", width: 320, fontSize: 22, contactName: "contact form", privacyName: "Privacy and stored data (in Japanese)" },
    { lang: "en", width: 375, fontSize: 22, contactName: "contact form", privacyName: "Privacy and stored data (in Japanese)" },
    { lang: "ja", width: 320, fontSize: 22, contactName: "お問い合わせフォーム", privacyName: "プライバシーと保存データ" },
    { lang: "ja", width: 480, fontSize: 16.5, contactName: "お問い合わせフォーム", privacyName: "プライバシーと保存データ" }
]) {
    test(`on a screen barely taller than the header, footer links fit and the contact link stays below the header (${lang}, ${width}px wide, ${fontSize}px text)`, async ({ page }) => {
        await page.setViewportSize({ width, height: 150 });
        await page.goto(`/?lang=${lang}`);
        await showNoResults(page);
        const footer = page.getByRole("contentinfo");
        await footer.evaluate((element, size) => { element.style.fontSize = `${size}px`; }, fontSize);

        const contactLink = footer.getByRole("link", { name: contactName, exact: true });
        const privacyLink = footer.getByRole("link", { name: privacyName, exact: true });
        // リンクの外側に描く 3px のフォーカス枠まで、画面の下端に収まる。
        const expectFrameAboveScreenBottom = (link: Locator) => expect.poll(() => (
            link.evaluate((element) => element.getBoundingClientRect().bottom - window.innerHeight)
        )).toBeLessThanOrEqual(-3);

        await page.locator("#resultClearAll").focus();
        await page.keyboard.press("Tab");
        await expect(contactLink).toBeFocused();
        await expectFrameAboveScreenBottom(contactLink);
        // 上の余白をヘッダーの高さのまま縮めないと、2 行に折り返したリンクの下側が画面の外に出る。
        await page.keyboard.press("Tab");
        await expect(privacyLink).toBeFocused();
        await expectFrameAboveScreenBottom(privacyLink);

        await page.keyboard.press("Tab");
        await page.keyboard.press("Shift+Tab");
        await page.keyboard.press("Shift+Tab");
        await expect(contactLink).toBeFocused();
        // 1 行のリンクまで 2 行分として余白を縮めると、ヘッダーに重なる。
        await expectFocusFrameBelowHeader(page, contactLink);
        await expectFrameAboveScreenBottom(contactLink);
    });
}

for (const { colorScheme, locale, songTitle } of [
    { colorScheme: "light", locale: "ja-JP", songTitle: "Manual Song" },
    { colorScheme: "dark", locale: "en-US", songTitle: "Manual Song" }
] as const) {
    test.describe(`${colorScheme} theme, ${locale}`, () => {
        test.use({ colorScheme, locale });

        test("axe finds no accessibility violations on the main screens", async ({ page }) => {
            // 画面ごとに axe を動かすので、既定の制限時間より長くかかる。
            test.slow();
            await page.goto("/");
            await waitForInitialLoad(page);
            if (colorScheme === "dark") await expect(page.locator("html")).toHaveClass(/dark-theme/);
            await expect(page.locator("html")).toHaveAttribute("lang", locale === "en-US" ? "en" : "ja");
            await expectNoAccessibilityViolations(page, "results");

            await filterBySongTitle(page, "no-such-song-for-the-accessibility-check");
            await expect(page.locator("#resultList .song-card")).toHaveCount(0);
            await expectNoAccessibilityViolations(page, "no results");
            await filterBySongTitle(page, "");

            await openSidebar(page);
            await expectNoAccessibilityViolations(page, "filters and settings");
            await page.locator("#open-settings-panel").click();
            await expect(page.locator("#settings-sidebar-panel")).toBeVisible();
            await expectNoAccessibilityViolations(page, "settings panel");
            await page.locator("#close-settings-panel").click();
            await closeSidebar(page);

            // サムネイルを出し、動画を再生している状態も検査する。
            await enablePlaybackSettings(page);
            await closeSidebar(page);
            await filterBySongTitle(page, songTitle);
            const card = getSongCard(page, songTitle);
            await expect(card.locator(".thumb-play-btn")).toBeVisible();
            await expectNoAccessibilityViolations(page, "results with thumbnails");
            await card.locator(".thumb-play-btn").click();
            await waitForMockYoutube(page);
            await expect(card.locator(".thumb iframe")).toHaveCount(1);
            await expectNoAccessibilityViolations(page, "playing a video");
            await card.locator(".thumb-close-btn").click();
            await expect(card.locator(".thumb iframe")).toHaveCount(0);

            // ブックマークの追加・管理・表示。
            await createBookmarkFromSong(page, { bookmarkName: "Morning", songTitle });
            await expect(page.locator(".bookmark-toast")).toBeVisible();
            await expectNoAccessibilityViolations(page, "toast after adding a song to a bookmark");
            await openBookmarkPanel(page);
            const bookmarkItem = getBookmarkItem(page, "Morning");
            await expect(bookmarkItem).toBeVisible();
            await expectNoAccessibilityViolations(page, "bookmark panel");

            // 名前の変更と削除のボタンは、ポインターを載せるかフォーカスしたときに押せるようになる。キーボードで開く。
            await bookmarkItem.locator(".bookmark-rename-btn").focus();
            await page.keyboard.press("Enter");
            await expect(page.locator("#bookmark-prompt-dialog")).toBeVisible();
            await expectNoAccessibilityViolations(page, "rename dialog");
            await page.keyboard.press("Escape");
            await expect(page.locator("#bookmark-prompt-dialog")).toBeHidden();

            await bookmarkItem.locator(".bookmark-delete-btn").focus();
            await page.keyboard.press("Enter");
            await expect(page.locator("#bookmark-prompt-dialog")).toBeVisible();
            await expectNoAccessibilityViolations(page, "delete confirmation dialog");
            await page.keyboard.press("Escape");
            await expect(page.locator("#bookmark-prompt-dialog")).toBeHidden();

            await page.locator("#bookmark-panel-export-btn").click();
            await expect(page.locator("#bookmark-transfer-dialog")).toBeVisible();
            await expectNoAccessibilityViolations(page, "export dialog");
            await page.keyboard.press("Escape");
            await expect(page.locator("#bookmark-transfer-dialog")).toBeHidden();

            // インポートのダイアログは、ファイルを選んだ後に開く。同じ名前のブックマークを含め、上書きの表示も出す。
            await page.locator("#bookmark-panel-import-input").setInputFiles({
                name: "bookmarks.json",
                mimeType: "application/json",
                buffer: Buffer.from(JSON.stringify({
                    version: 3,
                    bookmarks: {
                        b1: { name: "Morning", songs: [], createdAt: 1 },
                        b2: { name: "Evening", songs: [], createdAt: 2 }
                    }
                }))
            });
            await expect(page.locator("#bookmark-transfer-dialog")).toBeVisible();
            await expectNoAccessibilityViolations(page, "import dialog");
            await page.keyboard.press("Escape");
            await expect(page.locator("#bookmark-transfer-dialog")).toBeHidden();

            // ブックマークを選び、ブックマークパネルの閉じるボタンで結果一覧へ戻る。
            await bookmarkItem.locator(".bookmark-item-select").click();
            await page.locator("#close-bookmark-sidebar").click();
            await expect(page.locator("#sidebar")).toHaveAttribute("aria-hidden", "true");
            await expect(page.locator("#resultList .song-card .remove-from-bookmark-btn")).toHaveCount(1);
            await expectNoAccessibilityViolations(page, "bookmark view with reorder handles");
        });
    });
}

/**
 * 再生の印を囲む長方形の右上の隅で、三角の外側。印は中心から左右に 9.5px、上下に 11px の三角で、
 * この範囲は三角の斜めの辺から 3px 以上離れているので、縁取りを含めても三角なら塗られない。
 */
const PLAY_MARK_TOP_RIGHT_OUTSIDE: ThumbnailArea = { x: 7, y: -9, size: 4 };

for (const colorScheme of ["light", "dark"] as const) {
    test.describe(`forced colors with ${colorScheme} system colors`, () => {
        test.use({ forcedColors: "active", colorScheme });

        for (const thumbnailColor of ["#000", "#fff"]) {
            test(`the play mark stays a triangle that stands out on a ${thumbnailColor} thumbnail`, async ({ page }) => {
                await routeSolidColorThumbnails(page, thumbnailColor);
                await page.addInitScript(() => localStorage.setItem("showThumbnails", "true"));
                await page.goto("/");
                await waitForInitialLoad(page);
                await filterBySongTitle(page, "Manual Song");
                const thumb = getSongCard(page, "Manual Song").locator(".thumb");
                await waitForThumbnailImage(thumb);

                // 強制色モードでは枠線の色がシステムの色に置き換わる。置き換えたままだと、透明な上下の枠線も塗られて四角になり、
                // システムの色がサムネイルと同じ色だと、印が見えなくなる。
                // WebKit は色を置き換えないが、forced-colors の指定は効くので、縁取った三角が描かれることを確かめられる。
                expect(await showsOnlyThumbnailImage(page, thumb, PLAY_MARK_AREA), "the play mark stands out from the thumbnail").toBe(false);
                expect(
                    await showsOnlyThumbnailImage(page, thumb, PLAY_MARK_TOP_RIGHT_OUTSIDE),
                    "the corner outside the triangle is left unpainted"
                ).toBe(true);
            });
        }
    });
}
