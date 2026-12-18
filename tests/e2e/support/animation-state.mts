import type { BrowserContext, Page, TestInfo } from "@playwright/test";
import { rm, writeFile } from "node:fs/promises";

/** アニメーション 1 つの状態。時刻は ms。 */
type AnimationRecord = {
    /** CSSTransition・CSSAnimation・Animation（element.animate() で作ったもの）のどれか。 */
    kind: string;
    /** 遷移ならプロパティ名、CSS アニメーションなら animation-name、それ以外は id。 */
    name: string;
    target: string;
    playState: AnimationPlayState;
    pending: boolean;
    startTime: number | string | null;
    currentTime: number | string | null;
    /** 効果の進み具合（0〜1）。効果の期間の外なら null。 */
    progress: number | null;
    endTime: number | string | null;
};

/** 結果のカード 1 枚の枠と影。 */
type CardFrameRecord = {
    element: string;
    outlineColor: string;
    boxShadow: string;
};

/** ある時点のページの状態。 */
export type AnimationSnapshot = {
    url: string;
    visibilityState: DocumentVisibilityState;
    hasFocus: boolean;
    /**
     * document.timeline の時刻。描画の更新が止まっていると、performanceNow が進んでも変わらない。
     * Firefox では、動いているアニメーションがないと、実時間より少ししか進まないことがある。
     */
    timelineTime: number | string | null;
    performanceNow: number;
    animations: AnimationRecord[];
    /** CSS の :hover に一致する要素。ポインタを捕捉している間に一致する要素は、ブラウザや操作の段階で変わる。 */
    hovered: string[];
    /** 結果のカードごとの枠と影。遷移の有無やモーション低減の設定によらず読む。 */
    cards: CardFrameRecord[];
};

/** 読めなかった記録の代わりに残す理由。 */
type ReadError = { error: string };

/** 失敗したテストの後で、1 つのページから読んだ状態。 */
type AnimationStateReport = {
    url: string;
    first: AnimationSnapshot | ReadError;
    /** first の後の requestAnimationFrame に渡された時刻。1 秒待っても呼ばれなければ null。 */
    frameTime: number | null | ReadError;
    /** first から約 0.5 秒後の状態。 */
    second: AnimationSnapshot | ReadError;
};

/** 1 回の読み取りを待つ上限。ページ側のタイマーが止まっていても、ここで打ち切る。 */
const READ_TIMEOUT_MS = 2_000;

/** 失敗後に 2 回読む間隔。遷移の多くは 0.15〜0.4 秒なので、描画が進んでいれば、2 回目までに終わる。 */
const SNAPSHOT_INTERVAL_MS = 500;

/**
 * ページのアニメーションの状態と、結果のカードの枠と影を読む。page の中で動く関数。
 * アニメーションを先に、カードの値を後で読む。どちらもスタイルの計算を促すことがあるので、
 * 読む前の状態をそのまま写したものとは限らない。
 */
function takeAnimationSnapshot(): AnimationSnapshot {
    /** 要素を、タグ名・class・曲のキーと、id を持つ直近の祖先で表す。 */
    const describe = (target: Element | null): string => {
        if (!target) return "none";
        const className = target.getAttribute("class");
        const songKey = target.getAttribute("data-song-key");
        const owner = target.closest("[id]");
        return `${target.nodeName.toLowerCase()}${className ? `.${className.split(/\s+/).join(".")}` : ""}`
            + `${songKey ? `[${songKey}]` : ""} in #${owner?.id ?? "-"}`;
    };
    /** アニメーションの時刻を、JSON に書ける数値か文字列にする。 */
    const serializeTime = (value: CSSNumberish | null | undefined): number | string | null => {
        if (value === null || value === undefined) return null;
        return typeof value === "number" ? value : String(value);
    };

    const timelineTime = serializeTime(document.timeline.currentTime);
    const performanceNow = performance.now();
    const animations = document.getAnimations().map((animation): AnimationRecord => {
        const effect = animation.effect;
        const keyframeEffect = effect instanceof KeyframeEffect ? effect : null;
        const timing = effect?.getComputedTiming();
        const name = "transitionProperty" in animation ? String(animation.transitionProperty)
            : "animationName" in animation ? String(animation.animationName)
                : animation.id;
        return {
            kind: animation.constructor.name,
            name,
            target: `${describe(keyframeEffect?.target ?? null)}${keyframeEffect?.pseudoElement ?? ""}`,
            playState: animation.playState,
            pending: animation.pending,
            startTime: serializeTime(animation.startTime),
            currentTime: serializeTime(animation.currentTime),
            progress: timing?.progress ?? null,
            endTime: serializeTime(timing?.endTime)
        };
    });
    const hovered = Array.from(document.querySelectorAll(":hover"), describe);
    const cards = Array.from(document.querySelectorAll("#resultList > .song-card"), (card): CardFrameRecord => {
        const style = getComputedStyle(card);
        return { element: describe(card), outlineColor: style.outlineColor, boxShadow: style.boxShadow };
    });
    return {
        url: location.href,
        visibilityState: document.visibilityState,
        hasFocus: document.hasFocus(),
        timelineTime,
        performanceNow,
        animations,
        hovered,
        cards
    };
}

/**
 * 次の requestAnimationFrame を待ち、コールバックに渡された時刻を返す。page の中で動く関数。
 * 1 秒待っても呼ばれなければ null を返す。
 */
function waitForAnimationFrame(): Promise<number | null> {
    return new Promise((resolve) => {
        requestAnimationFrame((time) => resolve(time));
        setTimeout(() => resolve(null), 1000);
    });
}

/**
 * ページのアニメーションの状態と、結果のカードの枠と影を、1 回読む。
 * 失敗後の記録のほか、スペックの待ちの中で、読んだ状態を覚えておくときにも使う。
 * @param page 読むページ
 */
export async function readAnimationSnapshot(page: Page): Promise<AnimationSnapshot> {
    return page.evaluate(takeAnimationSnapshot);
}

/**
 * promise が指定した時間内に決まらなければ、失敗にする。
 * @param promise 待つ promise
 * @param ms 待つ時間
 */
async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out after ${ms}ms`)), ms);
    });
    try {
        return await Promise.race([promise, timeout]);
    } finally {
        clearTimeout(timer);
    }
}

/**
 * 1 回の読み取りを、時間の上限つきで行う。読めなかったときは、例外を投げずに理由を返す。
 * @param read 読み取り
 */
async function readOrError<T>(read: () => Promise<T>): Promise<T | ReadError> {
    try {
        return await withTimeout(read(), READ_TIMEOUT_MS);
    } catch (error) {
        return { error: String(error) };
    }
}

/**
 * ページの状態を、約 0.5 秒空けて 2 回読む。
 * 2 回の間に、動いているアニメーションの currentTime と document.timeline の時刻が進むか、
 * requestAnimationFrame が呼ばれるかで、描画の更新が止まっていないかを確かめる。
 * 1 回ずつ別に読むので、途中でページのタイマーが止まっていても、それまでに読めたものは残る。
 * @param page 読むページ
 */
async function readAnimationState(page: Page): Promise<AnimationStateReport> {
    const startedAt = performance.now();
    const first = await readOrError(() => readAnimationSnapshot(page));
    const frameTime = await readOrError(() => page.evaluate(waitForAnimationFrame));
    const remaining = SNAPSHOT_INTERVAL_MS - (performance.now() - startedAt);
    if (remaining > 0) await new Promise((resolve) => setTimeout(resolve, remaining));
    const second = await readOrError(() => readAnimationSnapshot(page));
    return { url: page.url(), first, frameTime, second };
}

/**
 * 調べるための記録を、JSON のファイルとして attachment に残す。
 * 残せなかったときは、例外を投げずに警告を出すだけにする。
 * @param testInfo 記録を残すテストの情報
 * @param name attachment の名前。ファイル名にも使う
 * @param data 残す内容
 */
export async function attachDiagnosticJson(testInfo: TestInfo, name: string, data: unknown): Promise<void> {
    try {
        // outputPath はテストの出力先も作るので、作れなかったときも警告にとどめるよう try の中で呼ぶ。
        const path = testInfo.outputPath(`${name}.json`);
        // trace を展開しなくても読めるよう、ファイルとして残す。
        await writeFile(path, `${JSON.stringify(data, null, 2)}\n`);
        await testInfo.attach(name, { path, contentType: "application/json" });
        // attach は attachments/ へ写すので、元のファイルは消して、同じ内容を 2 つ残さない。消せなくても、記録は残っている。
        await rm(path, { force: true }).catch(() => undefined);
    } catch (error) {
        console.warn(`Could not attach ${name}: ${String(error)}`);
    }
}

/**
 * 結果が期待と異なったテストの後で、開いている各ページのアニメーションの状態を読み、JSON の attachment として残す。
 * Playwright は失敗時のスクリーンショットをテスト関数の直後に撮るので、ここで読むのは、撮影より後の状態になる。
 * 後のページの記録が遅れないよう、各ページを同時に読む。
 * @param context テストのブラウザコンテキスト
 * @param testInfo 結果が期待と異なったテストの情報
 */
export async function attachAnimationStateOnFailure(context: BrowserContext, testInfo: TestInfo): Promise<void> {
    await Promise.all(context.pages().map(async (page, index) => {
        const report = await readAnimationState(page);
        await attachDiagnosticJson(testInfo, `animation-state-${index + 1}`, report);
    }));
}
