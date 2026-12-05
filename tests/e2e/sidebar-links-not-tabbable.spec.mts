import { expect } from "@playwright/test";
import { test } from "./support/input-event-log.mts";
import { installNetworkMocks } from "./support/network-mocks.mts";
import { openSidebar, waitForInitialLoad } from "./support/ui-helpers.mts";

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

    // 開いた直後のフォーカスは、先頭の閉じるボタンにある。そこから Tab だけで「設定」の行まで進める。
    const closeButton = page.locator("#close-sidebar");
    const settingsRow = page.locator("#open-settings-panel");
    await expect(closeButton).toBeFocused();
    const visited: string[] = [];
    // サイドバーの部品の数より多く押しても着かなければ、下の toBeFocused で失敗する。
    for (let i = 0; i < 40 && !(await settingsRow.evaluate((element) => element === document.activeElement)); i++) {
        await page.keyboard.press("Tab");
        visited.push(await page.evaluate(() => document.activeElement?.id ?? ""));
    }
    await expect(settingsRow).toBeFocused();
    expect(visited, "the browser skips the contact link with this setting").not.toContain("sidebar-contact-link");

    // サイドバーの最後の要素は問い合わせのリンクなので、この設定では「設定」の行の次へ進む先がない。
    // そこで止まらず、先頭の閉じるボタンへ戻る。
    await page.keyboard.press("Tab");
    await expect(closeButton).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(page.locator("#clearBtn")).toBeFocused();
});
