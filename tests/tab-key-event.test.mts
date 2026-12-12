import test from "node:test";
import assert from "node:assert/strict";
import { isTabKeyEvent } from "../app/lib/tab-key-event.mts";

test("tab key event: Tab is recognized by its key, or by its code when the key is unidentified", () => {
    assert.equal(isTabKeyEvent({ key: "Tab", code: "Tab", isComposing: false, keyCode: 9, ctrlKey: false }), true);
    // Playwright 同梱の Linux 版 WebKit は、OS から押した Shift+Tab の key を "Unidentified" にして届ける。
    assert.equal(isTabKeyEvent({ key: "Unidentified", code: "Tab", isComposing: false, keyCode: 9, ctrlKey: false }), true);
    // key が分かるときは key に従う。Tab の位置に別のキーを割り当てた配置では、Tab として扱わない。
    assert.equal(isTabKeyEvent({ key: "Escape", code: "Tab", isComposing: false, keyCode: 27, ctrlKey: false }), false);
    assert.equal(isTabKeyEvent({ key: "Unidentified", code: "KeyA", isComposing: false, keyCode: 0, ctrlKey: false }), false);
});

test("tab key event: Tab during a kana-kanji conversion is not a Tab move", () => {
    assert.equal(isTabKeyEvent({ key: "Tab", code: "Tab", isComposing: true, keyCode: 229, ctrlKey: false }), false);
    // Safari は isComposing を付けず、キーコード 229 だけを付けることがある。
    assert.equal(isTabKeyEvent({ key: "Tab", code: "Tab", isComposing: false, keyCode: 229, ctrlKey: false }), false);
    assert.equal(isTabKeyEvent({ key: "Process", code: "Tab", isComposing: true, keyCode: 229, ctrlKey: false }), false);
});

test("tab key event: Tab with Ctrl switches browser tabs and is not a Tab move", () => {
    assert.equal(isTabKeyEvent({ key: "Tab", code: "Tab", isComposing: false, keyCode: 9, ctrlKey: true }), false);
    // Linux 版 WebKit は、Ctrl+Shift+Tab も key を "Unidentified" にして届ける。
    assert.equal(isTabKeyEvent({ key: "Unidentified", code: "Tab", isComposing: false, keyCode: 9, ctrlKey: true }), false);
});
