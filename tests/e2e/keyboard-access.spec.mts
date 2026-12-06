import { expect, type Locator, type Page } from "@playwright/test";
import { test } from "./support/input-event-log.mts";
import { installNetworkMocks } from "./support/network-mocks.mts";
import { waitForMockYoutube } from "./support/mock-youtube.mts";
import { createScrollableResultSongs } from "./support/song-fixtures.mts";
import { routeSongsJsonFixture } from "./support/songs-network.mts";
import {
    closeSidebar,
    enablePlaybackSettings,
    ensureToggleEnabled,
    filterBySongTitle,
    getSongCard,
    openBookmarkPanel,
    openSettingsPanel,
    openSidebar,
    pressTabUntilFocused,
    waitForInitialLoad
} from "./support/ui-helpers.mts";

test.beforeEach(async ({ page }) => {
    await installNetworkMocks(page);
    await page.goto("/");
    await page.evaluate(() => {
        localStorage.clear();
    });
    await page.reload();
    await waitForInitialLoad(page);
});

test("a thumbnail can be played and closed with the keyboard without losing focus", async ({ page }) => {
    await enablePlaybackSettings(page);
    await closeSidebar(page);
    await filterBySongTitle(page, "Manual Song");
    const card = getSongCard(page, "Manual Song");
    await expect(card).toBeVisible();

    // サムネイルは、どの曲を再生するかを名前に持つボタンとして、Tab で届く。
    const playButton = card.getByRole("button", { name: "「Manual Song」を再生" });
    await expect(playButton.locator("img")).toHaveAttribute("alt", "");
    await page.locator("#searchBox").focus();
    await pressTabUntilFocused(page, playButton);

    await page.keyboard.press("Enter");
    await waitForMockYoutube(page);
    await expect(card.locator(".thumb iframe")).toHaveCount(1);
    // 再生ボタンは動画と入れ替わって消えるので、フォーカスを閉じるボタンへ引き継ぐ。
    const closeButton = card.getByRole("button", { name: "サムネイルに戻す" });
    await expect(closeButton).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(card.locator(".thumb iframe")).toHaveCount(0);
    await expect(card.getByRole("button", { name: "「Manual Song」を再生" })).toBeFocused();

    // Space でも再生できる。
    await page.keyboard.press("Space");
    await expect(card.locator(".thumb iframe")).toHaveCount(1);
});

test("after a video is closed with the keyboard, showing more results keeps focus on the play button", async ({ page }) => {
    // 続きを表示できるよう、最初に出す件数より多い曲を用意する。
    await routeSongsJsonFixture(page, createScrollableResultSongs(120));
    await page.reload();
    await waitForInitialLoad(page);
    await enablePlaybackSettings(page);
    await closeSidebar(page);
    await filterBySongTitle(page, "Scroll Song");
    const cards = page.locator("#resultList > .song-card");
    const card = getSongCard(page, "Scroll Song 01");
    const playButton = card.getByRole("button", { name: "「Scroll Song 01」を再生" });
    await page.locator("#searchBox").focus();
    await pressTabUntilFocused(page, playButton);

    await page.keyboard.press("Enter");
    await waitForMockYoutube(page);
    await expect(card.locator(".thumb iframe")).toHaveCount(1);
    await page.keyboard.press("Enter");
    await expect(card.locator(".thumb iframe")).toHaveCount(0);
    await expect(playButton).toBeFocused();

    // PageDown で末尾へ進み、続きの曲を表示させる。表示済みのカードにも曲情報を反映し直す。
    const shownCount = await cards.count();
    await expect.poll(async () => {
        await page.keyboard.press("PageDown");
        return cards.count();
    }).toBeGreaterThan(shownCount);

    // 再生ボタンを作り直すと、フォーカスがページへ落ち、次の Tab が同じ再生ボタンへ戻ってしまう。
    await expect(playButton).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(card.locator("a.title-link")).toBeFocused();

    // 使い続けた再生ボタンから、もう一度再生できる。
    await playButton.focus();
    await page.keyboard.press("Enter");
    await expect(card.locator(".thumb iframe")).toHaveCount(1);
});

test("the play button is named in the page language", async ({ page }) => {
    await enablePlaybackSettings(page);
    await closeSidebar(page);
    await filterBySongTitle(page, "Manual Song");
    const card = getSongCard(page, "Manual Song");
    await expect(card.locator(".thumb-play-btn")).toHaveAttribute("aria-label", "「Manual Song」を再生");

    await page.locator("#site-language-btn").click();
    await expect(page.locator("html")).toHaveAttribute("lang", "en");
    await expect(card.locator(".thumb-play-btn")).toHaveAttribute("aria-label", "Play “Manual Song”");
});

test("the result count is announced as a status when the results change", async ({ page }) => {
    const resultCount = page.getByRole("status").filter({ hasText: /おすすめ|件がヒット/ });
    await expect(resultCount).toHaveText("おすすめを表示中");
    await filterBySongTitle(page, "Manual Song");
    await expect(resultCount).toHaveText("1 件がヒット");
});

// 短い画面では、サイドバーやダイアログの中身が収まらず、スクロールする。
// Firefox は、スクロールする箱そのものも Tab で止まる場所にする。中の項目へ直接進むようにして、矢印キーでのスクロールは保つ。

/** 箱の中身が収まらずにスクロールすることを確かめる。収まっていると、この後の確認の前提が成り立たない。 */
async function expectOverflowing(box: Locator) {
    expect(await box.evaluate((element) => element.scrollHeight > element.clientHeight), "the box scrolls").toBe(true);
}

/**
 * 項目か箱そのものにフォーカスを置いたまま、キーで箱がスクロールすることを確かめる。
 * @param control フォーカスを置く要素。箱の中の項目か、箱そのもの
 * @param key スクロールに使うキー
 */
async function expectKeyScrolls(page: Page, box: Locator, control: Locator, key = "ArrowDown") {
    await control.focus();
    await box.evaluate((element) => {
        element.scrollTop = 0;
    });
    await page.keyboard.press(key);
    await expect.poll(() => box.evaluate((element) => element.scrollTop), { message: `${key} scrolls the box` })
        .toBeGreaterThan(0);
    await expect(control).toBeFocused();
}

/**
 * サイドバーが開き終わるまで待つ。開く途中は画面の外から動いてくるので、測った位置がずれ、ポインタが画面の外を指す。
 * @param page 操作するページ
 */
async function waitForSidebarToSettle(page: Page) {
    await expect.poll(() => page.evaluate(() => document.getAnimations().filter((animation) => {
        const target = animation.effect instanceof KeyframeEffect ? animation.effect.target : null;
        return animation.playState === "running" && target instanceof Element && Boolean(target.closest("#sidebar"));
    }).length), { message: "the sidebar finishes opening" }).toBe(0);
}

/**
 * 描画が 1 回終わるまで待つ。ResizeObserver は、描画のたびに、前に知らせた大きさとの違いを知らせる。
 * 大きさを続けて変えると、間に描画がないまま元の大きさへ戻り、変化が知らされないことがあるので、変えるたびに待つ。
 */
async function waitForRendering(page: Page) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

/**
 * 指定した件数のブックマークを持つ、インポート用のファイルを作る。
 * @param count ブックマークの件数
 */
function createBookmarkFile(count: number) {
    const bookmarks = Object.fromEntries(Array.from({ length: count }, (_, index) => [
        `p_${index + 1}`,
        { name: `Imported ${index + 1}`, songs: [`ref-${index + 1}`], createdAt: index + 1 }
    ]));
    return { name: "many.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({ version: 3, bookmarks })) };
}

test.describe("scrolling boxes on a short phone screen", () => {
    // iPhone SE で Safari のツールバーが出ているときの表示領域。
    test.use({ viewport: { width: 375, height: 549 } });

    test("Tab goes from the close button straight into the filters, and arrow keys still scroll them", async ({ page }) => {
        await openSidebar(page);
        const scrollArea = page.locator("#sidebar .sidebar-scroll-area");
        await expectOverflowing(scrollArea);

        await expect(page.locator("#close-sidebar")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator("#clearBtn")).toBeFocused();
        await expectKeyScrolls(page, scrollArea, page.locator("#clearBtn"));
    });

    test("after scrolling the filters with the wheel and clicking blank space, Tab goes on from the clicked place", async ({ page, browserName }) => {
        await openSidebar(page);
        await waitForSidebarToSettle(page);
        const scrollArea = page.locator("#sidebar .sidebar-scroll-area");
        await expectOverflowing(scrollArea);
        const readScrollTop = () => scrollArea.evaluate((element) => element.scrollTop);
        const area = await scrollArea.boundingBox();
        if (!area) throw new Error("the filters are not shown");
        await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
        await page.mouse.wheel(0, 1000);
        await expect.poll(() => scrollArea.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop),
            { message: "the wheel scrolls the filters to the end" }).toBeLessThan(1);
        const scrolledTop = await readScrollTop();

        // 問い合わせのリンクと同じ行の、右側の余白を押す。押した位置から進むので、Tab で絞り込みの先頭の「条件をクリア」へ戻らず、
        // スクロールの位置も変わらない。Shift+Tab では、絞り込みの部分の外へ出ない。
        const clickBlankBesideContactLink = async () => {
            const row = await page.locator(".sidebar-contact").boundingBox();
            if (!row) throw new Error("the contact row is not shown");
            await page.mouse.click(row.x + row.width - 8, row.y + row.height / 2);
            await expect(scrollArea).not.toBeFocused();
        };
        await clickBlankBesideContactLink();
        await page.keyboard.press("Tab");
        // Chromium と WebKit は同じ行のリンクへ進む。Firefox はリンクの後ろから進み、サイドバーの末尾を越えて
        // 見出しの「閉じる」へ戻る。どちらも tabindex を付ける前と同じ。
        await expect(page.locator(browserName === "firefox" ? "#close-sidebar" : "#sidebar-contact-link")).toBeFocused();
        expect(await readScrollTop()).toBe(scrolledTop);

        await clickBlankBesideContactLink();
        await page.keyboard.press("Shift+Tab");
        expect(await scrollArea.evaluate((element) => element.contains(document.activeElement) && element !== document.activeElement),
            "Shift+Tab stays inside the filters").toBe(true);
        expect(await readScrollTop()).toBe(scrolledTop);
    });

    test("after clicking blank space in the filters, Shift+Tab does not stop on the filters box", async ({ page }) => {
        await openSidebar(page);
        await waitForSidebarToSettle(page);
        const scrollArea = page.locator("#sidebar .sidebar-scroll-area");
        await expectOverflowing(scrollArea);

        // 「条件をクリア」の行の左側の余白を押してから、Shift+Tab を押す。押した位置の前にあるのは絞り込みの部分そのものと、
        // 見出しの「閉じる」なので、Firefox が箱を Tab で止まる場所にしていると、箱に止まる。
        // 押したときに外した tabindex は、Tab を押したときに付け直すので、箱には止まらず「閉じる」へ移る。
        const row = await page.locator(".sidebar-actions").boundingBox();
        if (!row) throw new Error("the clear button row is not shown");
        await page.mouse.click(row.x + 8, row.y + row.height / 2);
        await expect(scrollArea).not.toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await expect(page.locator("#close-sidebar")).toBeFocused();
    });

    test("Tab goes straight into a long bookmark panel and its export list, and arrow keys still scroll them", async ({ page }) => {
        await openBookmarkPanel(page);
        for (let i = 1; i <= 12; i++) {
            await page.locator("#bookmark-panel-new-name").fill(`list ${i}`);
            await page.locator("#bookmark-panel-create-btn").click();
        }
        await expect(page.locator("#bookmark-list .bookmark-item")).toHaveCount(12);

        // パネルを開き直すと、フォーカスは先頭の戻るボタンにある。そこから Tab で、閉じるボタン、名前の入力欄と進む。
        await page.locator("#close-bookmark-panel").click();
        await page.locator("#open-bookmark-panel").click();
        const panelBody = page.locator("#bookmark-sidebar-panel .sidebar-subpanel-body");
        await expectOverflowing(panelBody);
        await expect(page.locator("#close-bookmark-panel")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator("#close-bookmark-sidebar")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator("#bookmark-panel-new-name")).toBeFocused();
        await expectKeyScrolls(page, panelBody, page.locator("#bookmark-panel-export-btn"));

        // 書き出しの画面では、「すべて選択」の次の Tab で、一覧の最初のチェックボックスへ進む。
        await page.locator("#bookmark-panel-export-btn").click();
        const list = page.locator("#bookmark-transfer-list");
        await expect(page.locator("#bookmark-transfer-select-all")).toBeFocused();
        await expectOverflowing(list);
        await page.keyboard.press("Tab");
        await expect(list.locator("input").first()).toBeFocused();
        await expectKeyScrolls(page, list, list.locator("input").first());
    });

    test("clicking blank space in a long bookmark panel or its export list leaves the box out of the Tab order", async ({ page }) => {
        await openBookmarkPanel(page);
        for (let i = 1; i <= 12; i++) {
            await page.locator("#bookmark-panel-new-name").fill(`list ${i}`);
            await page.locator("#bookmark-panel-create-btn").click();
        }
        await expect(page.locator("#bookmark-list .bookmark-item")).toHaveCount(12);
        await waitForSidebarToSettle(page);

        // ホイールで末尾までスクロールし、最後から 2 番目の行の高さで、項目のない余白を押す。箱にフォーカスが移らないので、
        // 次のキーはブラウザが押した位置から進める。そのキーで tabindex="-1" を付け直し、Firefox でも次から箱に止まらない。
        const clickBlankAndPressTab = async (box: Locator, items: Locator, side: "left" | "right") => {
            const area = await box.boundingBox();
            if (!area) throw new Error("the box is not shown");
            await page.mouse.move(area.x + area.width / 2, area.y + area.height / 2);
            await expect.poll(async () => {
                await page.mouse.wheel(0, 1000);
                return box.evaluate((element) => element.scrollHeight - element.clientHeight - element.scrollTop);
            }, { message: "the wheel scrolls the box to the end" }).toBeLessThan(1);
            const item = await items.nth((await items.count()) - 2).boundingBox();
            if (!item) throw new Error("the item is not shown");
            const x = side === "right" ? area.x + area.width - 12 : area.x + 4;
            const y = item.y + item.height / 2;
            expect(await box.evaluate((element, [px, py]) => element === document.elementFromPoint(px, py), [x, y]),
                "the point is blank space of the box").toBe(true);
            await page.mouse.click(x, y);
            await expect(box).not.toBeFocused();
            await page.keyboard.press("Tab");
            await expect(box).not.toBeFocused();
            await expect(box).toHaveAttribute("tabindex", "-1");
        };
        await clickBlankAndPressTab(page.locator("#bookmark-sidebar-panel .sidebar-subpanel-body"), page.locator("#bookmark-list .bookmark-item"), "right");

        await page.locator("#bookmark-panel-export-btn").click();
        const list = page.locator("#bookmark-transfer-list");
        await expect(page.locator("#bookmark-transfer-select-all")).toBeFocused();
        await clickBlankAndPressTab(list, list.locator("li"), "left");
    });

    test("Tab reaches an import list whose items are all locked, and PageDown scrolls it", async ({ page }) => {
        await openBookmarkPanel(page);
        await page.locator("#bookmark-panel-import-input").setInputFiles(createBookmarkFile(16));
        const dialog = page.getByRole("dialog", { name: "ブックマークのインポート" });
        const list = page.locator("#bookmark-transfer-list");
        const chooseMode = async (name: RegExp) => {
            await dialog.getByRole("button", { name: "取り込み方を選ぶ" }).click();
            await dialog.getByRole("menuitemradio", { name }).click();
        };

        // 全体を置換するときは、一覧のチェックボックスがすべて操作できなくなり、Tab で一覧の中へ入れない。
        // 一覧がスクロールするときは一覧そのものが Tab で止まり、フォーカスを置いたままスクロールできる。
        await chooseMode(/ブックマーク全体を置換/);
        await expect(list.locator("input:not([disabled])")).toHaveCount(0);
        await expectOverflowing(list);
        await dialog.getByRole("button", { name: "キャンセル" }).focus();
        await page.keyboard.press("Shift+Tab");
        await expect(list).toBeFocused();
        await expectKeyScrolls(page, list, list, "PageDown");

        // 選んで取り込む操作へ戻すと、一覧は Tab の順から外れ、「すべて選択」の次の Tab で最初のチェックボックスへ進む。
        await chooseMode(/選んだブックマークを取り込む/);
        await page.locator("#bookmark-transfer-select-all").focus();
        await page.keyboard.press("Tab");
        await expect(list.locator("input").first()).toBeFocused();
    });
});

test("a locked import list is a Tab stop only while it is too long for the screen", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await openBookmarkPanel(page);
    await page.locator("#bookmark-panel-import-input").setInputFiles(createBookmarkFile(6));
    const dialog = page.getByRole("dialog", { name: "ブックマークのインポート" });
    const list = page.locator("#bookmark-transfer-list");
    const cancel = dialog.getByRole("button", { name: "キャンセル" });
    await dialog.getByRole("button", { name: "取り込み方を選ぶ" }).click();
    await dialog.getByRole("menuitemradio", { name: /ブックマーク全体を置換/ }).click();
    await expect(list.locator("input:not([disabled])")).toHaveCount(0);

    // 一覧が収まっているときは、スクロールの必要がないので止まらない。
    expect(await list.evaluate((element) => element.scrollHeight > element.clientHeight), "the list fits").toBe(false);
    await cancel.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(list).not.toBeFocused();

    // 画面が低くなり、一覧がスクロールするようになると止まる。大きさが変わった直後に押しても止まる。
    await cancel.focus();
    await page.setViewportSize({ width: 375, height: 549 });
    await page.keyboard.press("Shift+Tab");
    await expect(list).toBeFocused();
    await expectOverflowing(list);

    // 画面が戻って収まると、また止まらない。
    await cancel.focus();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.keyboard.press("Shift+Tab");
    await expect(list).not.toBeFocused();

    // 一覧にフォーカスがあるまま画面が広がり、Tab で止まらなくなっても、同じ枠を描き続ける。
    await waitForRendering(page);
    await page.setViewportSize({ width: 375, height: 549 });
    await waitForRendering(page);
    await cancel.focus();
    await page.keyboard.press("Shift+Tab");
    await expect(list).toBeFocused();
    await expect(list).toHaveCSS("outline-style", "solid");
    await page.setViewportSize({ width: 1280, height: 800 });
    await waitForRendering(page);
    await expect(list).toHaveAttribute("tabindex", "-1");
    await expect(list).toBeFocused();
    await expect(list).toHaveCSS("outline-style", "solid");
    await expect(list).toHaveCSS("outline-width", "3px");
});

test("a locked import list is a Tab stop even before the browser reports its size", async ({ page }) => {
    // ダイアログの一覧と行の大きさの変化を知らせないようにして、知らせが届く前に Tab を押した状態を毎回作る。
    await page.addInitScript(() => {
        window.ResizeObserver = class extends window.ResizeObserver {
            observe(target: Element, options?: ResizeObserverOptions) {
                if (target.closest("#bookmark-transfer-dialog")) return;
                super.observe(target, options);
            }
        };
    });
    await page.reload();
    await waitForInitialLoad(page);
    await page.setViewportSize({ width: 375, height: 549 });
    await openBookmarkPanel(page);
    const input = page.locator("#bookmark-panel-import-input");
    const dialog = page.getByRole("dialog", { name: "ブックマークのインポート" });
    const list = page.locator("#bookmark-transfer-list");
    const cancel = dialog.getByRole("button", { name: "キャンセル" });
    await input.setInputFiles(createBookmarkFile(6));
    await dialog.getByRole("button", { name: "インポート", exact: true }).click();
    await expect(dialog).toBeHidden();

    // 同じ内容をもう一度取り込むと、一覧の項目はすべて選べない状態で開き、フォーカスはキャンセルにある。
    // 開いた直後の Shift+Tab で一覧に止まる。
    await input.setInputFiles(createBookmarkFile(6));
    await expect(cancel).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(list).toBeFocused();
    await expect(list.locator("input:not([disabled])")).toHaveCount(0);
    await expectOverflowing(list);

    // 画面が広がって収まった直後の Shift+Tab では、一覧に止まらない。
    await cancel.focus();
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.keyboard.press("Shift+Tab");
    await expect(list).not.toBeFocused();
});

test.describe("scrolling settings panel on a phone held sideways", () => {
    // iPhone SE を横に持ったときの画面の大きさ。サムネイル表示を ON にすると再生の設定も並び、設定のパネルの中身が収まらない。
    test.use({ viewport: { width: 667, height: 375 } });

    test("Tab goes straight into the settings, and arrow keys still scroll them", async ({ page }) => {
        await openSettingsPanel(page);
        await ensureToggleEnabled(page, "#thumbnail-toggle");
        await expect(page.locator("#playback-settings-group")).toBeVisible();

        // パネルを開き直すと、フォーカスは先頭の戻るボタンにある。そこから Tab で、閉じるボタン、最初の設定と進む。
        await page.locator("#close-settings-panel").click();
        await page.locator("#open-settings-panel").click();
        const panelBody = page.locator("#settings-sidebar-panel .sidebar-subpanel-body");
        await expectOverflowing(panelBody);
        await expect(page.locator("#close-settings-panel")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator("#close-settings-sidebar")).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator("#thumbnail-toggle")).toBeFocused();
        await expectKeyScrolls(page, panelBody, page.locator("#thumbnail-toggle"));
    });
});
