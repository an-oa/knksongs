import { expect } from "@playwright/test";
import { test } from "./support/input-event-log.mts";
import { installNetworkMocks } from "./support/network-mocks.mts";
import { listSidebarTabStops, openSidebar, pressTabRecordingFocus, waitForInitialLoad, waitForSidebarToSettle } from "./support/ui-helpers.mts";

// リンクを Tab で飛ばし、テキスト欄とフォームの部品だけに止まる設定の Firefox。
// ブラウザの起動時の設定なので、ファイル全体に指定する。ほかのブラウザでは使わない。
test.use({ launchOptions: { firefoxUserPrefs: { "accessibility.tabfocus": 3 } } });
test.skip(({ browserName }) => browserName !== "firefox", "accessibility.tabfocus is a Firefox setting");

test.beforeEach(async ({ page }) => {
    await installNetworkMocks(page);
    await page.goto("/");
    await waitForInitialLoad(page);
});

test("Tab from the first control goes around the sidebar when the browser skips the contact link", async ({ page }) => {
    await openSidebar(page);

    // 開いた直後のフォーカスは、先頭の閉じるボタンにある。そこから Tab だけで、リンク以外の項目を順にすべて通り、先頭へ戻る。
    // サイドバーの最後の要素は問い合わせのリンクなので、この設定では「設定」の行の次に末尾の番兵へ着き、そこから先頭へ戻る。
    // 設定が効かずにリンクにも止まると、通った要素がリンクの分だけずれて失敗する。
    await expect(page.locator("#close-sidebar")).toBeFocused();
    const stops = await listSidebarTabStops(page, { skipLinks: true });
    expect(stops[0]).toBe("#close-sidebar");
    expect(stops.at(-1)).toBe("#open-settings-panel");
    const visited = await pressTabRecordingFocus(page, stops.length);
    expect(visited).toEqual([...stops.slice(1), stops[0]]);

    // Shift+Tab では、飛ばされるリンクではなく「設定」の行から逆の順にすべて通り、先頭へ戻る。
    const visitedBackward = await pressTabRecordingFocus(page, stops.length, "Shift+Tab");
    expect(visitedBackward).toEqual([...stops].reverse());
});

test("Shift+Tab from the first control goes to the settings row, so Enter opens the settings panel", async ({ page }) => {
    const formUrl = "https://forms.gle/FxxYbv999Ej665Ut7";
    // 誤ってリンクが開いたときも、本物のフォームへ通信しない。
    await page.context().route(formUrl, (route) => route.fulfill({ contentType: "text/html", body: "<title>contact form</title>" }));
    await openSidebar(page);

    // 「設定」の行から Tab で先頭へ戻り、Shift+Tab で「設定」の行へ戻ってから Enter を押す。
    // リンクを飛ばす設定なので、見えないところでリンクにフォーカスを移して、問い合わせフォームを開かない。
    const settingsRow = page.locator("#open-settings-panel");
    await expect(page.locator("#close-sidebar")).toBeFocused();
    for (let i = 0; i < 40 && !(await settingsRow.evaluate((element) => element === document.activeElement)); i++) {
        await page.keyboard.press("Tab");
    }
    await expect(settingsRow).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#close-sidebar")).toBeFocused();
    await page.keyboard.press("Shift+Tab");
    await expect(settingsRow).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(page.locator("#settings-sidebar-panel")).toBeVisible();
    expect(page.context().pages(), "no tab is opened for the contact form").toHaveLength(1);
});

// 見出しの行の余白を押した後の Shift+Tab も、先頭で押したときと同じく、末尾の番兵からブラウザに進ませる。
// リンクを飛ばす設定では、飛ばされる問い合わせのリンクではなく、「設定」の行へ移る (ui/sidebar/ui)。
test("Shift+Tab after a click on blank space in the title row goes to the settings row", async ({ page }) => {
    await openSidebar(page);
    await waitForSidebarToSettle(page);
    const title = await page.locator("#sidebar-title").boundingBox();
    const close = await page.locator("#close-sidebar").boundingBox();
    if (!title || !close) throw new Error("the title row has no box");

    await page.mouse.click((title.x + title.width + close.x) / 2, close.y + close.height / 2);
    expect(await page.evaluate(() => document.activeElement === document.body), "the click leaves no element focused").toBe(true);
    await page.keyboard.press("Shift+Tab");

    await expect(page.locator("#open-settings-panel")).toBeFocused();
});

test.describe("short phone screen", () => {
    // iPhone SE で Safari のツールバーが出ているときの表示領域。絞り込みの末尾は、スクロールしないと見えない。
    test.use({ viewport: { width: 375, height: 549 } });

    test("wrapping to the first control and back keeps the sidebar scroll position", async ({ page }) => {
        await openSidebar(page);
        const scrollArea = page.locator("#sidebar .sidebar-scroll-area");
        const readScrollTop = () => scrollArea.evaluate((element) => element.scrollTop);

        // 開いた直後から Tab だけで「設定」の行まで進める。問い合わせのリンクは、まだ表示領域の外にある。
        const settingsRow = page.locator("#open-settings-panel");
        await expect(page.locator("#close-sidebar")).toBeFocused();
        for (let i = 0; i < 40 && !(await settingsRow.evaluate((element) => element === document.activeElement)); i++) {
            await page.keyboard.press("Tab");
        }
        await expect(settingsRow).toBeFocused();
        await expect(page.locator("#sidebar-contact-link")).not.toBeInViewport();
        const scrollTopAtSettings = await readScrollTop();

        // 次の Tab で先頭へ戻る。見えない末尾へスクロールして、「条件をクリア」を表示領域の外へ押し出さない。
        await page.keyboard.press("Tab");
        await expect(page.locator("#close-sidebar")).toBeFocused();
        expect(await readScrollTop()).toBe(scrollTopAtSettings);
        await expect(page.locator("#clearBtn")).toBeInViewport({ ratio: 1 });

        // Shift+Tab で「設定」の行へ戻る。飛ばされるリンクへ移って、末尾までスクロールすることもない。
        await page.keyboard.press("Shift+Tab");
        await expect(settingsRow).toBeFocused();
        expect(await readScrollTop()).toBe(scrollTopAtSettings);
        await expect(page.locator("#sidebar-contact-link")).not.toBeInViewport();
        await page.keyboard.press("Enter");
        await expect(page.locator("#settings-sidebar-panel")).toBeVisible();
    });
});
