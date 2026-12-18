import test from "node:test";
import assert from "node:assert/strict";
import {
    pickRecommendedSongs,
    pickRecommendedSongsWithCache
} from "../app/lib/search-recommendation.mts";
import { normalizeForSearch } from "../app/lib/search-normalization.mts";
import { createSearchSongFixtureFactory } from "./fixtures/search-song.mts";

const makeRow = createSearchSongFixtureFactory();

test("pickRecommendedSongs: prefers 歌みた rows over 配信 and ショート for the same song", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "ショート" }),
        makeRow({ archiveId: "a3", title: "群青", artist: "A", format: "歌みた" })
    ];

    const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 2 });

    assert.equal(picked.length, 1);
    assert.equal(picked[0].format, "歌みた");
});

test("pickRecommendedSongs: counts collab stream rows but shows only rows without a stream role", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信", streamRole: "ゲスト" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "配信", streamRole: "ホスト" }),
        makeRow({ archiveId: "a3", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "b1", title: "青空", artist: "B", format: "配信", streamRole: "ゲスト" }),
        makeRow({ archiveId: "b2", title: "青空", artist: "B", format: "配信", streamRole: "ホスト" }),
        makeRow({ archiveId: "b3", title: "青空", artist: "B", format: "配信", streamRole: "ホスト" })
    ];

    const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

    assert.deepEqual(picked.map((row) => row.archiveId), ["a3"]);
});

test("pickRecommendedSongs: shows オリ曲 rows in any stream role and 歌みた rows unless guest", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "覚醒", artist: "A", format: "オリ曲", streamRole: "ホスト" }),
        makeRow({ archiveId: "b1", title: "収穫", artist: "B", format: "オリ曲", streamRole: "ゲスト" }),
        makeRow({ archiveId: "c1", title: "花火", artist: "C", format: "歌みた", streamRole: "ホスト" }),
        makeRow({ archiveId: "c2", title: "花火", artist: "C", format: "配信" }),
        makeRow({ archiveId: "c3", title: "花火", artist: "C", format: "配信" }),
        makeRow({ archiveId: "d1", title: "夕焼け", artist: "D", format: "歌みた", streamRole: "ゲスト" }),
        makeRow({ archiveId: "d2", title: "夕焼け", artist: "D", format: "配信" }),
        makeRow({ archiveId: "d3", title: "夕焼け", artist: "D", format: "配信" })
    ];
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });
        const archiveIds = picked.map((row) => row.archiveId).sort();

        assert.deepEqual(archiveIds, ["a1", "b1", "c1", "d2"]);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: adds a song sung once as 歌みた if it has a row to show", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "歌みた" }),
        makeRow({ archiveId: "b1", title: "青空", artist: "B", format: "歌みた", streamRole: "ゲスト" }),
        makeRow({ archiveId: "c1", title: "夕焼け", artist: "C", format: "歌みた", streamRole: "ゲスト" }),
        makeRow({ archiveId: "c2", title: "夕焼け", artist: "C", format: "配信" })
    ];

    const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });
    const archiveIds = picked.map((row) => row.archiveId).sort();

    assert.deepEqual(archiveIds, ["a1", "c2"]);
});

test("pickRecommendedSongs: adds a song sung once with harmony outside collabs if it has a row to show", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信", isRelay: true, isHarmony: true }),
        makeRow({ archiveId: "b1", title: "青空", artist: "B", format: "配信", streamRole: "ゲスト", isHarmony: true }),
        makeRow({ archiveId: "b2", title: "青空", artist: "B", format: "配信" }),
        makeRow({ archiveId: "c1", title: "夕焼け", artist: "C", format: "配信", streamRole: "ホスト", isHarmony: true }),
        makeRow({ archiveId: "c2", title: "夕焼け", artist: "C", format: "配信" }),
        makeRow({ archiveId: "d1", title: "花火", artist: "D", format: "切り抜き", isHarmony: true }),
        makeRow({ archiveId: "d2", title: "花火", artist: "D", format: "配信" }),
        makeRow({ archiveId: "e1", title: "星空", artist: "E", format: "収録", isHarmony: true }),
        makeRow({ archiveId: "e2", title: "星空", artist: "E", format: "配信" }),
        makeRow({ archiveId: "f1", title: "朝焼け", artist: "F", format: "収録", isHarmony: true }),
        makeRow({ archiveId: "g1", title: "流星", artist: "G", format: "ショート", isHarmony: true }),
        makeRow({ archiveId: "h1", title: "月光", artist: "H", format: "配信", streamRole: "ゲスト", isHarmony: true }),
        makeRow({ archiveId: "h2", title: "月光", artist: "H", format: "配信" }),
        makeRow({ archiveId: "h3", title: "月光", artist: "H", format: "配信" })
    ];
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });
        const archiveIds = picked.map((row) => row.archiveId).sort();

        assert.deepEqual(archiveIds, ["a1", "e2", "g1", "h2"]);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: does not prefer harmony rows or ショート rows when it shows a song added by harmony", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "配信", isHarmony: true }),
        makeRow({ archiveId: "b1", title: "青空", artist: "B", format: "ショート", isHarmony: true }),
        makeRow({ archiveId: "b2", title: "青空", artist: "B", format: "配信" })
    ];
    const originalRandom = Math.random;
    // 先頭の新しい行が選ばれる乱数にして、古いハモリの行やショートの行を選ぶ誤りを見分けられるようにする。
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });
        const archiveIds = picked.map((row) => row.archiveId).sort();

        assert.deepEqual(archiveIds, ["a1", "b2"]);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: counts harmony on a row merged into a later row of the same archive", () => {
    for (const retakeFirst of [false, true]) {
        const latestRow = makeRow({ archiveId: "a1", archiveOrder: 2, title: "群青", artist: "A", format: "配信" });
        const retakenRow = makeRow({
            archiveId: "a1",
            archiveOrder: 1,
            title: "群青",
            artist: "A",
            format: "配信",
            isHarmony: true
        });
        const rows = retakeFirst ? [retakenRow, latestRow] : [latestRow, retakenRow];

        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

        assert.equal(picked.length, 1, `retakeFirst=${retakeFirst}`);
        assert.equal(picked[0], latestRow, `retakeFirst=${retakeFirst}`);
        assert.equal(picked[0].isHarmony, false, `retakeFirst=${retakeFirst}`);
    }
});

test("pickRecommendedSongs: counts 収録 rows but not 切り抜き rows, and shows neither", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a3", title: "群青", artist: "A", format: "収録" }),
        makeRow({ archiveId: "b1", title: "青空", artist: "B", format: "配信" }),
        makeRow({ archiveId: "b2", title: "青空", artist: "B", format: "配信" }),
        makeRow({ archiveId: "b3", title: "青空", artist: "B", format: "切り抜き" }),
        makeRow({ archiveId: "c1", title: "夕焼け", artist: "C", format: "収録" }),
        makeRow({ archiveId: "c2", title: "夕焼け", artist: "C", format: "収録" }),
        makeRow({ archiveId: "c3", title: "夕焼け", artist: "C", format: "収録" })
    ];
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

        assert.deepEqual(picked.map((row) => row.archiveId), ["a1"]);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: does not show collab ショート rows", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "ショート", streamRole: "ホスト" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "ショート", streamRole: "ゲスト" }),
        makeRow({ archiveId: "a3", title: "群青", artist: "A", format: "ショート" }),
        makeRow({ archiveId: "b1", title: "青空", artist: "B", format: "ショート", streamRole: "ホスト" }),
        makeRow({ archiveId: "b2", title: "青空", artist: "B", format: "ショート", streamRole: "ゲスト" }),
        makeRow({ archiveId: "b3", title: "青空", artist: "B", format: "ショート", streamRole: "ホスト" })
    ];
    const originalRandom = Math.random;
    // 先頭のコラボの行が選ばれる乱数にして、コラボの行を表示する誤りを見分けられるようにする。
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

        assert.deepEqual(picked.map((row) => row.archiveId), ["a3"]);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: counts a guest 収録 row toward the performance count", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a3", title: "群青", artist: "A", format: "収録", streamRole: "ゲスト" })
    ];
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

        assert.deepEqual(picked.map((row) => row.archiveId), ["a1"]);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: counts guest rows in the same archive once", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a2", archiveOrder: 1, title: "群青", artist: "A", format: "配信", streamRole: "ゲスト" }),
        makeRow({ archiveId: "a2", archiveOrder: 2, title: "群青", artist: "A", format: "配信", streamRole: "ゲスト" })
    ];

    const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

    assert.deepEqual(picked, []);
});

test("pickRecommendedSongs: picks 配信 and ショート rows only from the newest three", () => {
    for (const format of ["配信", "ショート"]) {
        const rows = [1, 2, 3, 4].map((index) => makeRow({
            archiveId: `a${index}`,
            title: "群青",
            artist: "A",
            format
        }));
        const originalRandom = Math.random;
        // 最後の候補を選ぶ乱数にして、4 件目が候補に入る誤りを見分けられるようにする。
        Math.random = () => 0.99999;
        try {
            const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

            assert.deepEqual(picked.map((row) => row.archiveId), ["a3"], format);
        } finally {
            Math.random = originalRandom;
        }
    }
});

test("pickRecommendedSongs: shows the newest 歌みた row of a song", () => {
    const rows = [
        makeRow({ archiveId: "a1", title: "群青", artist: "A", format: "歌みた" }),
        makeRow({ archiveId: "a2", title: "群青", artist: "A", format: "歌みた", streamRole: "ホスト" })
    ];

    const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 3 });

    assert.deepEqual(picked.map((row) => row.archiveId), ["a1"]);
});

test("pickRecommendedSongs: keeps the latest row within the same archive", () => {
    const rows = [
        makeRow({ archiveId: "a1", archiveOrder: 1, title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a1", archiveOrder: 2, title: "群青", artist: "A", format: "配信" }),
        makeRow({ archiveId: "a2", archiveOrder: 1, title: "群青", artist: "A", format: "配信" })
    ];
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 2 });

        assert.equal(picked.length, 1);
        assert.equal(picked[0].archiveId, "a1");
        assert.equal(picked[0].archiveOrder, 2);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongs: keeps the upper CSV row when archive order is duplicated", () => {
    const upperRow = makeRow({
        archiveId: "a1",
        archiveOrder: 2,
        songKey: "upper::2",
        title: "群青",
        artist: "A"
    });
    const rows = [
        upperRow,
        makeRow({
            archiveId: "a1",
            archiveOrder: 2,
            songKey: "lower::2",
            title: "群青",
            artist: "A"
        }),
        makeRow({ archiveId: "a2", archiveOrder: 1, title: "群青", artist: "A" })
    ];
    const originalRandom = Math.random;
    Math.random = () => 0;
    try {
        const picked = pickRecommendedSongs(rows, { count: 10, minPerformanceCount: 2 });

        assert.equal(picked[0], upperRow);
    } finally {
        Math.random = originalRandom;
    }
});

test("pickRecommendedSongsWithCache: fills an empty recommendation cache", () => {
    const restoredRows = [1, 2, 3].map((index) => makeRow({
        songKey: `b${index}::1`,
        archiveId: `b${index}`,
        title: "復帰曲",
        artist: "B"
    }));

    const result = pickRecommendedSongsWithCache(restoredRows, {
        count: 1,
        minPerformanceCount: 3,
        currentCache: { songs: [], requestedCount: 0 }
    });

    assert.equal(result.songs.length, 1);
    assert.equal(result.songs[0].titleNorm, normalizeForSearch("復帰曲"));
    assert.equal(result.cache.requestedCount, 1);
});
