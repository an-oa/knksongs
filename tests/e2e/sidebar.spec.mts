import { expect, type Page } from "@playwright/test";
import { test } from "./support/input-event-log.mts";
import { installNetworkMocks } from "./support/network-mocks.mts";
import { routeSongsJsonFixture } from "./support/songs-network.mts";
import { createScrollableResultSongs } from "./support/song-fixtures.mts";
import { clickSidebarBackdrop, expectSidebarPopoverClosed, expectSidebarPopoverOpen, getControlLabel, listSidebarTabStops, openBookmarkPanel, openSidebar, openSettingsPanel, pressTabRecordingFocus, waitForInitialLoad, waitForSidebarToSettle } from "./support/ui-helpers.mts";

/**
 * 日付の絞り込みを検証するため、2024/02/10・03/05・03/20 の 3 曲を用意する。
 */
function createDatedSongs() {
    const dates = [20240210, 20240305, 20240320];
    return createScrollableResultSongs(3).map((song, index) => ({
        ...song,
        dateKey: dates[index],
        date: ["2024/02/10", "2024/03/05", "2024/03/20"][index]
    }));
}

/**
 * 保存済みの検索条件から日付範囲を読む。
 */
async function readSavedDateRange(page: Page) {
    return page.evaluate(() => {
        const saved = localStorage.getItem("searchStateV1");
        if (!saved) return null;
        const { dateFrom, dateTo } = JSON.parse(saved);
        return { dateFrom, dateTo };
    });
}

test.beforeEach(async ({ page }) => {
    await installNetworkMocks(page);
    await page.goto("/");
    await page.evaluate(() => {
        localStorage.clear();
    });
    await page.reload();
    await waitForInitialLoad(page);
});

test("theme toggle syncs native color scheme", async ({ page }) => {
    await page.evaluate(() => {
        localStorage.setItem("theme", "light");
    });
    await page.reload();
    await waitForInitialLoad(page);
    await openSettingsPanel(page);

    const themeToggle = page.locator("#theme-toggle");
    const themeSwitch = getControlLabel(page, "#theme-toggle");

    await expect(themeToggle).not.toBeChecked();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");

    await themeSwitch.click();

    await expect(themeToggle).toBeChecked();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "dark");
    await expect
        .poll(() => page.evaluate(() => localStorage.getItem("theme")))
        .toBe("dark");

    await themeSwitch.click();

    await expect(themeToggle).not.toBeChecked();
    await expect(page.locator("html")).toHaveCSS("color-scheme", "light");
    await expect
        .poll(() => page.evaluate(() => localStorage.getItem("theme")))
        .toBe("light");
});

test("date month change searches and stores the corrected selection", async ({ page }) => {
    await page.evaluate(() => localStorage.clear());
    await routeSongsJsonFixture(page, createDatedSongs());
    await page.reload();
    await waitForInitialLoad(page);
    await openSidebar(page);
    await page.locator("#dateFromYear").selectOption("2024");
    await page.locator("#dateFromMonth").selectOption("02");
    await page.locator("#dateFromDay").selectOption("10");
    await page.locator("#dateFromMonth").selectOption("03");

    await expect(page.locator("#dateFromDay")).toHaveValue("");
    await expect(page.locator("#resultList .song-card")).toHaveCount(2);
    await expect(page.locator("#resultList")).toContainText("Scroll Song 02");
    await expect(page.locator("#resultList")).toContainText("Scroll Song 03");
    expect(await page.evaluate(() => {
        const saved = localStorage.getItem("searchStateV1");
        return saved ? JSON.parse(saved).dateFrom : null;
    })).toBe("2024-03");
});

test("date clear button clears only its own side and searches again", async ({ page }) => {
    await routeSongsJsonFixture(page, createDatedSongs());
    await page.reload();
    await waitForInitialLoad(page);
    await openSidebar(page);
    await page.locator("#dateFromYear").selectOption("2024");
    await page.locator("#dateFromMonth").selectOption("03");
    await page.locator("#dateToYear").selectOption("2024");
    await page.locator("#dateToMonth").selectOption("03");
    await page.locator("#dateToDay").selectOption("05");
    await expect(page.locator("#resultList .song-card")).toHaveCount(1);
    await expect(page.locator("#resultList")).toContainText("Scroll Song 02");
    await expect.poll(() => readSavedDateRange(page)).toEqual({ dateFrom: "2024-03", dateTo: "2024-03-05" });

    await page.locator("#clearDateFromBtn").click();

    await expect(page.locator("#dateFromYear")).toHaveValue("");
    await expect(page.locator("#dateFromMonth")).toHaveValue("");
    await expect(page.locator("#dateToDay")).toHaveValue("05");
    await expect(page.locator("#resultList .song-card")).toHaveCount(2);
    await expect(page.locator("#resultList")).toContainText("Scroll Song 01");
    await expect(page.locator("#resultList")).toContainText("Scroll Song 02");
    await expect.poll(() => readSavedDateRange(page)).toEqual({ dateFrom: "", dateTo: "2024-03-05" });
});

test("storage failures allow initial results and setting changes", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await page.addInitScript(() => {
        Storage.prototype.getItem = () => { throw new Error("read denied"); };
        Storage.prototype.setItem = () => { throw new Error("write denied"); };
        Storage.prototype.removeItem = () => { throw new Error("remove denied"); };
    });
    await page.reload();
    await waitForInitialLoad(page);
    await page.locator("#searchBox").fill("Artist");
    await expect(page.locator("#resultList .song-card")).toHaveCount(6);
    await openSidebar(page);
    await expect(page.locator("#dateFromYear option[value='2024']")).toHaveCount(1);
    await page.locator("#open-settings-panel").click();
    await getControlLabel(page, "#theme-toggle").click();
    const checked = await page.locator("#theme-toggle").isChecked();
    await expect(page.locator("html")).toHaveCSS("color-scheme", checked ? "dark" : "light");
    await getControlLabel(page, "#thumbnail-toggle").click();
    await expect(page.locator("#thumbnail-toggle")).toBeChecked();
    await expect(page.locator("#playback-settings-group")).toBeVisible();
    await expect(page.locator("#resultList .thumb img")).toHaveCount(6);
    expect(errors).toEqual([]);
});

test("sidebar native popover backdrop click closes and restores focus", async ({ page }) => {
    const openButton = page.locator("#open-sidebar");

    await openButton.focus();
    await expect(openButton).toBeFocused();

    await openSidebar(page);
    await expectSidebarPopoverOpen(page);

    await clickSidebarBackdrop(page);

    await expectSidebarPopoverClosed(page);
    await expect(openButton).toBeFocused();
});

test("Tab skips the closed sidebar, before and after it is opened", async ({ page }) => {
    // 閉じたサイドバーは、閉じる動きのために描いたまま画面の外に残る。
    // Tab で入れると、見えない絞り込みを変えたり、問い合わせフォームを別タブで開いたりしてしまう。
    const searchBox = page.locator("#searchBox");
    const isFocusInSidebar = () => page.evaluate(() => Boolean(document.activeElement?.closest("#sidebar")));

    // 最初の画面で Tab を押すと、サイドバーより後ろにある検索欄へ進む。
    await page.keyboard.press("Tab");
    await expect(searchBox).toBeFocused();

    await openSidebar(page);
    await page.keyboard.press("Escape");
    await expectSidebarPopoverClosed(page);

    // サイドバーは文書の中で検索欄より前にあるので、検索欄から戻る方向に Tab を押しても入らない。
    await searchBox.focus();
    await page.keyboard.press("Shift+Tab");
    expect(await isFocusInSidebar()).toBe(false);
});

test("Tab and Shift+Tab from the first control go through every sidebar control and back to the first", async ({ page }) => {
    await openSidebar(page);

    // 開いた直後のフォーカスは、先頭の閉じるボタンにある。そこから Tab だけで、絞り込みの項目を順にすべて通り、先頭へ戻る。
    await expect(page.locator("#close-sidebar")).toBeFocused();
    const stops = await listSidebarTabStops(page, { skipLinks: false });
    expect(stops[0]).toBe("#close-sidebar");
    expect(stops).toContain("#sidebar-contact-link");
    const visited = await pressTabRecordingFocus(page, stops.length);
    expect(visited).toEqual([...stops.slice(1), stops[0]]);

    // Shift+Tab では、最後の問い合わせのリンクから逆の順にすべて通り、先頭へ戻る。
    const visitedBackward = await pressTabRecordingFocus(page, stops.length, "Shift+Tab");
    expect(visitedBackward).toEqual([...stops].reverse());
});

test("sidebar Tab navigation stays in the active panel after switching panels", async ({ page }) => {
    await openSidebar(page);
    const states = [
        { opener: null, first: "#close-sidebar", last: "#sidebar-contact-link" },
        { opener: "#open-settings-panel", first: "#close-settings-panel", last: "#theme-toggle" },
        { opener: "#open-bookmark-panel", first: "#close-bookmark-panel", last: "#bookmark-panel-export-btn" }
    ];
    for (const { opener, first, last } of states) {
        if (opener) await page.locator(opener).click();
        if (opener === "#open-settings-panel") {
            await page.locator("#thumbnail-toggle").uncheck();
            await expect(page.locator("#playback-settings-group")).toBeHidden();
        }
        await page.locator(first).focus();
        await expect(page.locator(first)).toBeFocused();
        await page.keyboard.press("Shift+Tab");
        await expect(page.locator(last)).toBeFocused();
        await page.keyboard.press("Tab");
        await expect(page.locator(first)).toBeFocused();
        if (opener) {
            await page.locator(first).click();
            await expect(page.locator(opener)).toBeFocused();
        }
    }
});

// 見出しの行の余白を押すと、どの要素にもフォーカスがなくなり、ブラウザは押した行から Shift+Tab の移り先を探す。
// 行は先頭のボタンを中に含むので、後ろ向きに探してもサイドバーの中に移り先がなく、Chromium と WebKit はフォーカスを
// ページの外へ出していた。先頭で Shift+Tab を押したときと同じく、最後の要素へ移す (ui/sidebar/ui)。
// 設定などのパネルでは、ブラウザが見出しの行の前にある先頭の番兵へ移し、番兵が最後の要素へ移す。
test("Shift+Tab after a click on blank space in a title row goes to the last control", async ({ page }) => {
    await openSidebar(page);
    await waitForSidebarToSettle(page);
    const titleRows = [
        { opener: null, between: ["#sidebar-title", "#close-sidebar"] },
        { opener: "#open-settings-panel", between: ["#close-settings-panel", "#close-settings-sidebar"] },
        { opener: "#open-bookmark-panel", between: ["#close-bookmark-panel", "#close-bookmark-sidebar"] }
    ];
    for (const { opener, between } of titleRows) {
        if (opener) {
            await page.locator(opener).click();
            // 背面の絞り込みの部分が外れてから、パネルの見出しの行を押す。
            await expect(page.locator(".sidebar-scroll-area")).toHaveCount(0);
        }
        const stops = await listSidebarTabStops(page, { skipLinks: false });
        const [left, right] = await Promise.all(between.map((selector) => page.locator(selector).boundingBox()));
        if (!left || !right) throw new Error(`${between.join(" and ")} have no box`);
        expect(right.x - (left.x + left.width), "there is blank space between the two").toBeGreaterThan(8);

        await page.mouse.click((left.x + left.width + right.x) / 2, right.y + right.height / 2);
        expect(await page.evaluate(() => document.activeElement === document.body), "the click leaves no element focused").toBe(true);
        await page.keyboard.press("Shift+Tab");

        await expect(page.locator(stops[stops.length - 1])).toBeFocused();
        expect(await page.evaluate(() => document.hasFocus()), "focus stays in the page").toBe(true);
        await page.keyboard.press("Tab");
        await expect(page.locator(stops[0])).toBeFocused();
        if (opener) {
            await page.locator(stops[0]).click();
            await expect(page.locator(opener)).toBeFocused();
        }
    }
});

// キャレットのあるパネルを DOM から外すと、ブラウザが選択範囲をサイドバーの枠へ移し、Linux の Orca は読む位置をそこへ移して、
// 戻った行から続きを読めなくなる (ui/sidebar/subpanel)。パネルは戻った後の描画で外すので、消えるのを待って見る。
test("closing a panel clears the selection left in it", async ({ page }) => {
    await openSettingsPanel(page);
    // 開いた後、背面の絞り込みの部分が外れるまで待つ。外れる前にパネルの中へ選択範囲を置くと、WebKit は外したときに
    // 選択範囲をサイドバーの枠へ移すので、パネルに残った選択範囲を閉じたときに消すかを確かめられない。
    await expect(page.locator(".sidebar-scroll-area")).toHaveCount(0);
    await page.locator("#theme-toggle-label").evaluate((label) => {
        if (label.firstChild) document.getSelection()?.collapse(label.firstChild, 0);
    });
    expect(await page.evaluate(() => document.getSelection()?.rangeCount)).toBe(1);

    await page.keyboard.press("Escape");

    await expect(page.locator("#open-settings-panel")).toBeFocused();
    await expect.poll(() => page.evaluate(() => document.getSelection()?.rangeCount)).toBe(0);
});

// Linux の Orca がフォーカスの移り先を読み、↑↓ の直後にマウスで移ったときも読む位置を見失わないよう、
// 離れる側の部分は、フォーカスを移した後の描画で外す (ui/sidebar/subpanel)。
test("moving to and from a panel puts focus on its target before the part being left is taken out", async ({ page }) => {
    await openSidebar(page);
    // 移り先にフォーカスが来た時点で、離れる側の部分がまだページにあるかを記録する。
    // 開くときの移り先は戻るボタンで、離れるのは絞り込みの部分。戻るときの移り先は行で、離れるのはそのパネル。
    await page.evaluate(() => {
        const log: string[] = [];
        window.__knkPanelMoveLog = log;
        document.addEventListener("focusin", (event) => {
            if (!(event.target instanceof Element)) return;
            const match = /^(open|close)-(settings|bookmark)-panel$/.exec(event.target.id);
            if (!match) return;
            const [, kind, name] = match;
            const leaving = kind === "close" ? ".sidebar-scroll-area" : `#${name}-sidebar-panel`;
            log.push(`${event.target.id}: ${document.querySelector(leaving) !== null}`);
        });
    });
    const isGone = (selector: string) => page.evaluate((s) => document.querySelector(s) === null, selector);

    for (const name of ["settings", "bookmark"]) {
        await page.locator(`#open-${name}-panel`).focus();
        await page.keyboard.press("Enter");
        await expect(page.locator(`#close-${name}-panel`)).toBeFocused();
        await expect.poll(() => isGone(".sidebar-scroll-area")).toBe(true);
        if (name === "settings") await page.keyboard.press("Escape");
        else await page.locator(`#close-${name}-panel`).click();
        await expect(page.locator(`#open-${name}-panel`)).toBeFocused();
        await expect.poll(() => isGone(`#${name}-sidebar-panel`)).toBe(true);
    }

    expect(await page.evaluate(() => window.__knkPanelMoveLog)).toEqual([
        "open-settings-panel: false",
        "close-settings-panel: true",
        "open-settings-panel: true",
        "open-bookmark-panel: false",
        "close-bookmark-panel: true",
        "open-bookmark-panel: true"
    ]);
});

// パネルを開く行に aria-haspopup があると、Linux の Orca は、パネルから戻ってフォーカスが行へ移ったときにフォーカスモードへ切り替わり、
// ↑↓ で続きを読めなくなる。パネルはダイアログでもないので付けない (docs/DESIGN.md)。
// 行とパネルは、行き来した直後の短い間を除いて同時にページにないので、aria-controls も付けない。参照先がないことは axe のテストで見る。
test("the rows that open the panels do not declare a popup", async ({ page }) => {
    for (const name of ["settings", "bookmark"]) {
        await expect(page.locator(`#open-${name}-panel`)).not.toHaveAttribute("aria-haspopup");
    }
});

test.describe("short phone screen", () => {
    // iPhone SE で Safari のツールバーが出ているときの表示領域。
    test.use({ viewport: { width: 375, height: 549 } });

    test("the contact link is reached by scrolling the sidebar down and opens the form in a new tab", async ({ page }) => {
        const formUrl = "https://forms.gle/FxxYbv999Ej665Ut7";
        // 新しいタブには page の通信の差し替えが効かないので、コンテキストで差し替え、本物のフォームへ通信しない。
        await page.context().route(formUrl, (route) => route.fulfill({ contentType: "text/html", body: "<title>contact form</title>" }));
        await openSidebar(page);

        // 短い画面では、絞り込み・ブックマーク・設定を先に見せ、問い合わせはその下へスクロールして見る。
        const contactLink = page.locator("#sidebar").getByRole("link", { name: "お問い合わせフォーム", exact: true });
        const scrollArea = page.locator("#sidebar .sidebar-scroll-area");
        // 開く途中のサイドバーは右へずれていて、リンクが表示領域の外にあると誤って判定しかねない。
        // 閉じるボタン全体が見えても動き終えたとは限らないので、滑り込み終えるまで待ってから位置を確かめる。
        await waitForSidebarToSettle(page);
        const settingsBottom = await page.locator("#open-settings-panel").evaluate((element) => element.getBoundingClientRect().bottom);
        const linkTop = await contactLink.evaluate((element) => element.getBoundingClientRect().top);
        expect(linkTop, "the contact link is below the settings row").toBeGreaterThanOrEqual(settingsBottom);
        await expect(contactLink).not.toBeInViewport();
        const scrollTopBefore = await scrollArea.evaluate((element) => element.scrollTop);

        // 指のスワイプはブラウザごとに再現の手段が違うので、ホイールでサイドバーのスクロール部分を動かして同じ状態を作る。
        await scrollArea.hover();
        await page.mouse.wheel(0, 400);
        await expect.poll(() => scrollArea.evaluate((element) => element.scrollTop), { message: "the sidebar scrolls" })
            .toBeGreaterThan(scrollTopBefore);
        await expect(contactLink).toBeInViewport({ ratio: 1 });

        const formPagePromise = page.context().waitForEvent("page");
        await contactLink.click();
        const formPage = await formPagePromise;
        await expect(formPage).toHaveURL(formUrl);
        await formPage.close();
    });

    test("the filters keep their scroll position after a panel is opened over them and closed", async ({ page }) => {
        await openSidebar(page);
        // 閉じるボタン全体が見えても、サイドバーが動き終えたとは限らない。動いている間に押して、Playwright が
        // 「設定」の行の位置が定まらないと判断すると、押し直す。2 回目にはその行を表示領域の下端に合わせてスクロールするので、
        // 絞り込みの位置が先頭へ戻る。開き終わるまで待つ。
        await waitForSidebarToSettle(page);
        const scrollArea = page.locator("#sidebar .sidebar-scroll-area");
        const openSettings = page.locator("#open-settings-panel");
        const scrollTop = await scrollArea.evaluate((element) => {
            element.scrollTop = element.scrollHeight;
            return element.scrollTop;
        });
        expect(scrollTop, "the filters are scrolled down").toBeGreaterThan(0);
        await expect(openSettings).toBeInViewport({ ratio: 1 });

        await openSettings.click();
        await expect(page.locator("#close-settings-panel")).toBeFocused();
        // Chromium と Linux の Orca で、開き直したパネルを ↓ で読み進められなくなるのを避けるため、
        // パネルを開いている間の絞り込みの部分と、閉じたパネルは、DOM から外している (ui/sidebar/subpanel)。
        await expect(scrollArea).toHaveCount(0);
        await page.locator("#close-settings-panel").click();

        await expect(openSettings).toBeFocused();
        await expect(page.locator("#settings-sidebar-panel")).toHaveCount(0);
        expect(await scrollArea.evaluate((element) => element.scrollTop)).toBe(scrollTop);
        await expect(openSettings).toBeInViewport({ ratio: 1 });
    });

    test("a long bookmark list keeps its scroll position after the panel is closed and opened again", async ({ page }) => {
        await openBookmarkPanel(page);
        for (let i = 1; i <= 12; i++) {
            await page.locator("#bookmark-panel-new-name").fill(`list ${i}`);
            await page.locator("#bookmark-panel-create-btn").click();
        }
        await expect(page.locator("#bookmark-list .bookmark-item")).toHaveCount(12);
        // パネルは DOM から外して閉じるので、中身の箱のスクロールの位置は、外す前に覚えて戻す (ui/sidebar/subpanel)。
        const panelBody = page.locator("#bookmark-sidebar-panel .sidebar-subpanel-body");
        const scrollTop = await panelBody.evaluate((element) => {
            element.scrollTop = element.scrollHeight;
            return element.scrollTop;
        });
        expect(scrollTop, "the bookmark list is scrolled down").toBeGreaterThan(0);

        await page.keyboard.press("Escape");
        await expect(page.locator("#open-bookmark-panel")).toBeFocused();
        await page.keyboard.press("Enter");

        await expect(page.locator("#close-bookmark-panel")).toBeFocused();
        expect(await panelBody.evaluate((element) => element.scrollTop)).toBe(scrollTop);
    });
});

test.describe("touch", () => {
    test.use({ hasTouch: true });

    // パネルから戻った後、DOM から外すまでの間は、パネルを透明にして押せないようにする (ui/sidebar/subpanel)。
    // タッチ向けの表示では、ブックマークの名前変更・削除のボタンに pointer-events: auto を付けているので、そのボタンにも届かないことを見る。
    test("a touch right after leaving the bookmark panel does not reach the buttons in the panel waiting to be taken out", async ({ page }) => {
        await openBookmarkPanel(page);
        test.skip(
            !await page.evaluate(() => matchMedia("(hover: none), (pointer: coarse)").matches),
            "このブラウザでは、タッチを有効にしても、タッチ向けの表示にならない"
        );
        await page.locator("#bookmark-panel-new-name").fill("list 1");
        await page.locator("#bookmark-panel-create-btn").click();
        const renameButton = page.locator("#bookmark-list .bookmark-rename-btn").first();
        await expect(renameButton).toBeVisible();
        expect(await renameButton.evaluate((element) => getComputedStyle(element).pointerEvents)).toBe("auto");
        const box = await renameButton.boundingBox();
        if (!box) throw new Error("The rename button has no bounding box");
        const center = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

        // 描画の予約を止めて、パネルを外すのを待つ間を作る。
        await page.evaluate(() => {
            const held: FrameRequestCallback[] = [];
            const original = window.requestAnimationFrame.bind(window);
            window.requestAnimationFrame = (callback) => {
                held.push(callback);
                return held.length;
            };
            window.__knkReleaseFrames = () => {
                window.requestAnimationFrame = original;
                for (const callback of held.splice(0)) original(callback);
            };
        });
        await page.locator("#close-bookmark-panel").tap();
        await expect(page.locator("#open-bookmark-panel")).toBeFocused();
        await expect(page.locator("#bookmark-sidebar-panel")).toHaveClass(/sidebar-part-leaving/);

        const touched = await page.evaluate(({ x, y }) => {
            const element = document.elementFromPoint(x, y);
            return element?.closest("#bookmark-sidebar-panel") ? "the panel waiting to be taken out" : "something else";
        }, center);
        expect(touched).toBe("something else");

        await page.evaluate(() => window.__knkReleaseFrames?.());
        await expect(page.locator("#bookmark-sidebar-panel")).toHaveCount(0);
    });
});
