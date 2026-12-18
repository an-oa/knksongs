# 開発ガイド

鐘輝かう 歌サーチを開発するための手順です。
利用者向けの説明は [README.md](../README.md)、設計の詳細は [DESIGN.md](DESIGN.md) を参照してください。

## 目次

- [環境準備](#環境準備)
- [ローカルで動かす](#ローカルで動かす)
- [よく使うコマンド](#よく使うコマンド)
- [ディレクトリ構成とビルドの流れ](#ディレクトリ構成とビルドの流れ)
- [型検査とlint](#型検査とlint)
- [テスト](#テスト)
- [ブランド画像の生成](#ブランド画像の生成)
- [CI・デプロイ](#ciデプロイ)
- [関連ドキュメント](#関連ドキュメント)

---

## 環境準備

- Node.js は CI と同じ 24.24.0 を使用してください。
- 初回または `node_modules` がない環境では、検証コマンドの前に `npm install` を実行してください。
  - `npm run lint` は devDependencies の ESLint を使う前提です。`node_modules` がないと、
    環境側の古い ESLint が実行されることがあります。
- E2E テスト（Playwright）を初回実行する前に、次を準備してください。
  - `npx playwright install chromium webkit firefox`
  - Linux では、WebKit と Firefox が使うライブラリを `sudo npx playwright install-deps webkit firefox` で入れること
  - `python3` が PATH 上で利用できること
- Playwright は 1.66.0 に固定しています。
  - 版が変わると同梱のブラウザも変わり、E2E の結果が変わることがあります。
    例えば 1.64 に同梱の WebKit は、`<select>` があるだけで CSP（`style-src-attr`）の違反を記録し、
    CSP の E2E が WebKit で落ちました（1.66 では記録しません）。
    上げるときは、3 ブラウザの E2E の結果を、テストごとに変更前と比べてください。
  - 1.60.0 より前は、Node 24.16 でブラウザのインストールが展開の途中で止まります。
  - 版を上げたら、`npx playwright install chromium webkit firefox` でブラウザを入れ直してください。
    このとき、どの作業コピーからも参照されなくなった古い版のブラウザは削除されます。
    古い版のブランチで E2E を回すときは、そのブランチで同じコマンドを実行し直してください。

## ローカルで動かす

`app/**/*.mts` は TypeScript source なので、ブラウザで確認するには build が必要です。

```sh
npm run build
python3 -m http.server 8000 --directory _build
```

fresh checkout 後や `.mts` を変更した後は、毎回 `npm run build` を実行してください。
`npm run build:ts` 単体ではブラウザ用 bundle を更新しません。

### スマホで確認する

同じネットワークのスマホから開くときは、PC のネットワーク上のアドレス（例: `192.168.1.10`）で待ち受けます。
`python3 -m http.server` はブラウザにファイルを保存してよい期間を伝えないため、build し直しても、
スマホのブラウザが前のページを使い続けることがあります。
確認するときは、保存させない指定（`Cache-Control: no-store`）を付けて配信してください。

```sh
npm run build
python3 -c 'import functools, http.server
class NoStoreHandler(http.server.SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()
http.server.ThreadingHTTPServer(("192.168.1.10", 8000), functools.partial(NoStoreHandler, directory="_build")).serve_forever()'
```

- `192.168.1.10` は PC のアドレスに置き換えてください。Linux では `hostname -I` で確かめられます。
- 起動しても何も表示されませんが、Ctrl+C で止めるまで配信を続けます。
- 切り替える前にスマホのブラウザが保存したページは、残っていることがあります。
  最初の 1 回だけ、再読み込みするかプライベートタブで開いてください。

## よく使うコマンド

通常は「コマンド」列を使います。「事前build」はコマンド内で自動実行される処理です。
build 済みの生成物を再利用したい場合は、対象ソースの変更を反映した build が完了していることを確認してから「再利用用コマンド」を使ってください。

| コマンド | 用途 | 事前build | 再利用用コマンド |
| --- | --- | --- | --- |
| `npm run build:ts` | TypeScript を `_build/app` へ emit | なし | なし |
| `npm run build` | ブラウザ用の静的サイトを `_build` へ作成 | TypeScript emit | なし |
| `npm run build:pages-artifact` | 配布用の `_site` を作成 | `build` | なし |
| `npm run build:songs-json` | CSV から曲JSONを生成 | `build:ts` | `npm run build:songs-json:raw` |
| `npm run validate:songs-json` | 曲JSONを検証 | `build:ts` | `npm run validate:songs-json:raw` |
| `npm run typecheck` | 全領域の型検査 | なし | `npm run typecheck:raw`（同じ型検査） |
| `npm run check:ts-emit` | emit 結果の存在と source tree の確認 | TypeScript emit | `npm run check:ts-emit:raw` |
| `npm run lint` | ESLint | なし | `npm run lint:raw` |
| `npm run test:unit` | Node 単体テスト | `build:ts` | `npm run test:unit:raw` |
| `npm run test:e2e` | Playwright E2E | `build:pages-artifact`（内部で `build`） | なし |

変更内容ごとの確認手順は [AGENTS.md の Verification](../AGENTS.md#verification) にまとめています。

## ディレクトリ構成とビルドの流れ

| パス | 内容 |
| --- | --- |
| `public/` | `index.html`・`styles.css`・アイコン・OGP 画像と、英語で共有するときの OGP 用の `en/index.html`。build で site のルートへコピーする |
| `app/` | アプリの TypeScript source（`.mts`）。`.mjs` は置かない |
| `scripts/` | build・曲JSON生成・配布確認などの Node scripts（`.mts` を Node で直接実行） |
| `tests/` | Node 単体テスト。`tests/e2e/` は Playwright E2E |
| `types/` | 複数 module で共有するドメイン型の ambient 宣言 |
| `data/` | CSV から生成した `songs.json` / `songs-meta.json` |
| `design/brand/` | OGP 画像・アイコンの描画元 HTML と、その中で使う詳細版のゴーグル SVG |
| `docs/` | 開発ガイド・設計書・作業の進め方 |
| `_build/` | build 生成物（Git 管理外） |
| `_site/` | Pages 配布用 artifact（Git 管理外） |

```mermaid
flowchart LR
    A[app/**/*.mts] -- build:ts --> B[_build/app/**/*.mjs]
    B -- build（esbuild） --> C[_build/browser]
    B --> S[Node scripts・単体テスト]
    C -- build:pages-artifact --> D[_site]
    D --> E[GitHub Pages / E2E]
```

- `_build/app` は Node scripts とテスト用です。配布物には含めません。
- `npm run build` は `public/` の静的 asset と bundle を `_build` へ作り、`.ts` / `.mts` source は含めません。
  ブラウザ用 bundle は起動処理・UI・共有処理に分割し、`modulepreload` を HTML に生成します。
- CSS / JavaScript の URL は build 時に内容ハッシュで決まります。曲JSONだけの変更では URL は変わりません。
  明示的にバージョンを変える場合は `DEPLOY_CACHE_BUSTER` 環境変数か `npm run build -- --cache-buster <version>` を使います。
- `npm run check:ts-emit` は、`_build/app` に生成 `.mjs` があり、`app` に `.mjs` が残っていないことを確認します。
- `scripts/**/*.mts` は Node 標準の型除去機能で直接実行します（例: `node scripts/build-ts.mts`）。
  事前コンパイルや `tsx` は不要ですが、実行時には型検査されないため `npm run typecheck` を別途実行してください。
- 曲JSONの生成・検証 scripts は `#app/*` でアプリ module を読みます。`package.json` の `imports` により、
  型検査時は `app/*.mts`、実行時は `_build/app/*.mjs` へ解決されます。

## 型検査とlint

`npm run typecheck` は次の4領域をまとめて実行します。いずれも事前 build は不要で、生成物を更新しません。

| コマンド | 対象 | 設定 |
| --- | --- | --- |
| `npm run typecheck:app:raw` | アプリ | `tsconfig.json` |
| `npm run typecheck:scripts:raw` | Node scripts | `scripts/tsconfig.json` |
| `npm run typecheck:tests:raw` | Node 単体テストと共通helper | `tests/tsconfig.json` |
| `npm run typecheck:e2e:raw` | E2E と共通helper | `tests/e2e/tsconfig.json` |

- すべて `strict: true` です。scripts は Node が型を除去して実行できる構文に限定するため、
  `erasableSyntaxOnly`・`verbatimModuleSyntax` も有効にしています。
- ESLint は `app/`・`scripts/`・`tests/` の `.mts` に直接適用し、`_build` は対象外です。
- 型情報を使う `@typescript-eslint/no-floating-promises` も適用します。
  `await` も `catch` もしていない Promise を検出します。完了を待たない呼び出しには `void` を付けて意図を示し、
  失敗し得るものは `catch` で記録します。`tests/` では、完了を test runner が待つ `node:test` の `test()` だけを除外しています。

## テスト

| 種類 | 場所 | 実行方法 | 検証すること |
| --- | --- | --- | --- |
| 単体テスト | `tests/*.test.mts` | `tsx` 経由で `app/**/*.mts` を直接 import | ロジック、controller、DOM モックでの状態遷移 |
| scripts のテスト | `tests/*.test.mts`（一部） | scripts 経由で `_build/app` を読む | 曲JSON・build・配布成果物の整合性 |
| E2E | `tests/e2e/*.spec.mts` | Playwright（Chromium・WebKit・Firefox）で `_site` を検証 | 起動順序、保存状態、レイアウト、キーボード操作、再生、axe によるアクセシビリティの自動検査 |

- `npm run test:unit` は、scripts のテストが生成 module を読むため事前に `build:ts` を実行します。
  `tsx` は型検査をしないため、`npm run typecheck` も併せて実行してください。
- DOM モックの `click()` と `dispatchEvent()` は、ブラウザと同じく、非同期の listener の完了を待ちません。
  非同期の処理の完了を確かめるテストでは、`invokeAsyncListener()` か、結果が出るまで待つ適切な仕組みを使います。
  待たずに先へ進むと、「〜されていない」ことを確かめる assert が、処理の途中で通ってしまいます。
- `invokeListener()` は同期の listener 専用で、listener が Promise を返すとその場で失敗します。
  `invokeAsyncListener()` は、Promise を返した listener すべての完了を待てる Promise を返します。
- テストファイル名は対象 module に揃えています（例: `app/lib/search-query.mts` → `tests/search-query.test.mts`）。
  一覧は `ls tests/` で確認してください。
- E2E では `_site` を `python3 -m http.server 4173` でローカル配信し、曲データと YouTube Iframe API はモックに差し替えます。
- 配信するポート（既定は 4173）がすでに使われていると、E2E は開始時に失敗します。動いているサーバーは使い回しません。
  使い回すと、同じ機械の別の作業が配信している別の `_site` を相手にテストが動き、結果が当てにならなくなるためです。
  その場合は、`E2E_PORT=4174 npm run test:e2e` のように、空いているポートを指定します。
- E2E は Chromium・WebKit・Firefox で実行します。WebKit は Safari と同じエンジンですが、iOS の判定（`isIOSWebKit`）は真にならず、
  長押しの操作も再現できません。iOS Safari は実機または手動で確認してください。
- 一部の E2E は、ブラウザの違いで前提の状態を作れないため、そのブラウザでは skip します。理由は各テストの `test.skip` に書いています。
  - 指でなぞる操作、かな漢字変換の途中の状態、スタイルの再計算の回数は、Chromium の DevTools Protocol でしか扱えないので、Chromium でだけ動かします。
  - Linux の画面なしの WebKit と Firefox では、スクロールバーが幅を取りません。スクロールバーを扱うテストは、幅が 0 のときに skip します。
  - Firefox は、Tab でフォーカスをモーダルのダイアログの外へ出さず、Linux 版は文字入力欄の中の PageDown でページを送りません。
    これらを前提にするテストは、Firefox では skip します。
- 失敗したテストの trace を `test-results/` に残します。CI では artifact の `playwright-test-results` に入ります。
  `npx playwright show-trace <trace.zip>` で開きます。
- サイドバーや結果のカードを操作するスペックでは、`@playwright/test` の `test` の代わりに `tests/e2e/support/input-event-log.mts` の `test` を使います。
  押下・解放・クリックの `event.target` と、サイドバーの開閉の進み具合が、trace の Console に `[input]` で始まる行として残ります。
  成功と報告されたのに反応がない失敗を調べるための記録で、次の点に注意して読んでください。
  - 記録は、イベントが `window` のキャプチャ段階に届いた時点のものです。その要素のハンドラが動いたことは示しません。
    記録されたイベントでも、その後 Playwright に遮断されることがあり、対象の要素宛ての `click` が残っていても、ハンドラは動いていないことがあります。
    操作の前の検査で止まった試行では、イベントが出ないので、`[input]` の行も残りません。
    止めて再試行したかは、trace の Log の `intercepts pointer events` と `retrying click action` で確かめます。
    開く処理が動いたかは、後に続く行の `active` と、操作後の DOM で確かめます。
  - Playwright の `click()` が確かめるのは、操作の前と、対象のイベントを最初に観測した時点の、座標によるヒットテストです。
    `event.target` とは一致しないことがあり、その後のイベントの行き先は確かめません。イベントを 1 つも観測しなければ、成功とします。
- `test.use({ logCardTransitions: true })` としたスペックでは、結果のカードの遷移（枠と影）の始まり・終わり・取り消しも、
  `[input]` の行に、曲のキーと経過時間（秒）を添えて残ります。今は `tests/e2e/bookmark-reorder.spec.mts` で有効にしています。
  遷移は、ホバーのほか、テーマの切り替えなどでも起きます。同じカードの同じプロパティで、ホバーを付ける遷移と外す遷移が続けて起きるので、
  曲のキー・プロパティ名・行の順序と時刻を照らし合わせてください。
- 結果が期待と異なったテストでは、開いている各ページの状態を、attachment の `animation-state-<番号>` に JSON で残します。
  CI の artifact では、各テストの `attachments/animation-state-<番号>-<ハッシュ>.json` です。
  アニメーションの一覧、`:hover` に一致する要素、結果のカードの枠と影を、約 0.5 秒空けて 2 回読み、
  その間の `requestAnimationFrame` に渡された時刻（`frameTime`）も残します。
  記録の保存や添付に失敗しても、記録の処理は警告を出すだけで、テストの結果や元の失敗のエラーを変えません。
  テストの出力先を作れないときは、Playwright 自身が成果物を保存するときに、別のエラーを報告することがあります。
  次の点に注意して読んでください。
  - 読むのは、Playwright が失敗時のスクリーンショットを撮った後です。撮影中や後片付けの間に遷移が終わることもあるので、
    失敗した時点の状態とは限りません。Console の遷移の行が、失敗の前と後のどちらで出たかも確かめてください。
  - `performanceNow` は進むのに、`timelineTime` も動いているアニメーションの `currentTime` も進まず、`frameTime` が `null` なら、
    描画の更新が止まっている可能性があります。Firefox では、動いているアニメーションがないと、`timelineTime` が実時間より少ししか進まないことがあります。
    時刻の進みだけでは判断できません。
  - `hovered` は、その時点で `:hover` に一致する要素です。ポインタを捕捉している間に一致する要素は、ブラウザや操作の段階で変わります。
    カードの値は `cards` で確かめてください。
- `tests/e2e/bookmark-reorder.spec.mts` の、ドラッグ中にどのカードにもホバーの枠が付かないことを確かめるテストは、
  ドラッグ中のカードの枠と影を比べる待ち（`expect.poll`）が失敗したときに、待つ間に読んだ状態を attachment の `card-frame-polls` に残します。
  テストのほかの箇所で失敗したときは残しません。スクリーンショットを撮る前の記録で、
  `animation-state` の `first` と同じ形の記録を、読んだ順に並べたものです。
- WebKit では、Playwright の screenshot のたびに CSP の違反（`style-src-elem`）が 1 件記録されます。
  Playwright が撮影時に style を差し込むためです。CSP の違反が 0 件であることを確かめるテストでは、確かめる前に撮影しないでください。

### 共通helper

| 用途 | 場所 |
| --- | --- |
| DOM・YouTube のハーネス | `tests/test-helpers.mts`、`tests/youtube-harness.mts` |
| 曲データ・検索・保存・YouTube の fixture | `tests/fixtures/` |
| 再生設定・並び替えの fixture | `tests/support/` |
| E2E の通信モック | `tests/e2e/support/network-mocks.mts`（`songs-network.mts` と `mock-youtube.mts` を組み合わせる） |
| E2E のキャッシュ操作・観測 | `tests/e2e/support/songs-cache.mts` |
| E2E の画面操作・曲生成 | `tests/e2e/support/ui-helpers.mts`、`tests/e2e/support/song-fixtures.mts` |
| E2E の入力イベントの記録 | `tests/e2e/support/input-event-log.mts` |
| E2E の失敗時のアニメーションの記録 | `tests/e2e/support/animation-state.mts` |
| ブラウザ内 YouTube モック | `tests/e2e/support/youtube-iframe-api.mts`（API 要求時に esbuild で JS へ変換して配信） |

テスト専用の Window 拡張は `tests/e2e/browser.types.d.ts` に限定しています。

## ブランド画像の生成

ブランドのゴーグルの SVG は `scripts/build-brand-svg.mts` で組み立てます。
平らな正面図を頭に巻いた形へ変換して書き出すため、SVG は直接編集せず、スクリプトを直して作り直します。

| 出力 | 用途 |
| --- | --- |
| `public/goggles.svg` | ヘッダーのロゴと検索結果0件の表示（細部を省いた版。ロゴ枠に合わせて 4:3） |
| `public/favicon.svg` | ファビコン（白い角丸の地とホルスタイン柄の斑点つき） |
| `design/brand/goggles.svg` | OGP 画像とホーム画面アイコンの描画元で使う詳細版 |

`public/` の `ogp.png`・`ogp-en.png`・`apple-touch-icon.png`・`favicon-32.png` は、`design/brand/` の描画元と `public/favicon.svg` から生成します。
`ogp-en.png` は `design/brand/ogp.html` を `?lang=en` で開き、文字だけを英語にして書き出します。
ゴーグルを変えたときは、SVG を書き出してから PNG を作り直します。

```sh
npm run build:brand-svg
npm run render:brand-assets
```

- 描画には Playwright の Chromium と OS の日本語フォント（Noto Sans CJK JP）を使います。
  フォントが異なる環境では文字の見た目が変わります。
- OGP 画像の透かしの「Unofficial」は、Google Fonts の Abril Fatface（SIL OFL）を書き出すときに読み込んで描くので、
  書き出しにはネットワークが必要です。フォントのファイルはリポジトリにもサイトにも置きません。
- 書き出す前に、失敗した通信がないこと、透かしの Abril Fatface を読み込めたこと、描画元の画像をデコードできることを確かめます。
  どれかがだめなときは、別の書体や欠けた画像を書き出さないよう、エラーで止めます。

## CI・デプロイ

| Workflow | 役割 |
| --- | --- |
| `update-songs-json.yml` | 1日4回 CSV から曲JSONを生成・検証し、差分があれば `main` へコミット。ブックマークのキーが別の歌唱を指すようになったら Issue で通知 |
| `ci.yml` | `main` への push / PR で、`test` job の build・検証・型検査・lint・単体テストと、`e2e` job の Chromium・WebKit・Firefox の E2E |
| `deploy-pages.yml` | `main` の CI（`test` と `e2e`）成功後に GitHub Pages へ deploy し、公開を確認。失敗時は Issue で通知 |

`main` へのマージには、CI の `test` と `e2e` の成功を必須にしています（`.github/rulesets/main.json`）。
ruleset はリポジトリの設定なので、ファイルを変えても自動では反映されません。次の手順で取り込みます。

1. Settings → Rules → Rulesets → New ruleset → Import a ruleset で、`.github/rulesets/main.json` を選ぶ
2. Bypass list に、曲データ更新の GitHub App（`knksongs-song-data-updater`）が Always allow で入っていることを確かめる。
   App は `main` へ直接 push するので、入っていないと自動更新の push が拒否される
3. Create で保存する

画面で ruleset を変えたときは、Export した JSON で `.github/rulesets/main.json` を置き換えてください。

### 曲データの更新と公開の前提

曲データ（`data/songs.json`・`data/songs-meta.json`）の更新と公開は、次の前提で動いています。
アプリのキャッシュの扱いなどをレビューするときは、この前提から外れる運用を、不具合の発生条件として仮定しないでください。

- `update-songs-json.yml` が、公開 CSV から `npm run build:songs-json` で JSON を生成します（1日4回の定期実行と、手動実行）。
- 生成日時（`generatedAt`）は、リポジトリにある `data/songs-meta.json` と内容の hash（`contentHash`）が同じなら引き継ぎ、
  違えば生成した時刻にします（`scripts/build-songs-json.mts` の `resolveGeneratedAt`）。内容が変わらなければ、コミットしません。
- CSV への変更を取り消して JSON を再生成する操作も、通常の更新として扱われます。
  hash は過去の版と同じになりますが、直前の版とは違うので、生成日時は新しくなります。
- 過去に生成した JSON を、再生成せずにそのまま再公開する経路は、現行の Actions にありません。
  `deploy-pages.yml` は、CI を通った `main` のコミットにある `data/` を、そのまま公開します。
- そのため、公開される JSON の生成日時が、前に公開したものより古くなることは、この経路では起きません。
  手作業で `data/` を過去のファイルへ戻す（bot のコミットを `git revert` するなど）と、この前提から外れます。
  内容を戻すときは、CSV を戻して再生成してください。
- 公開 CSV はスプレッドシートの QUERY で並べたもので、行は常に配信日の新しい順に並びます。
  おすすめで最新の歌みた・オリ曲や新しい 3 件の配信を選ぶ処理は、日付を比べずにこの順を使います。

権限設計、`main` との照合、失敗通知の詳細は [DESIGN.md の CI・デプロイ](DESIGN.md#ciデプロイ) を参照してください。

## 関連ドキュメント

- [DESIGN.md](DESIGN.md): 設計書（データフロー、検索ロジック、永続化、CI・デプロイ）
- [WORKFLOW.md](WORKFLOW.md): 作業の進め方
- [AGENTS.md](../AGENTS.md): コーディング規約、コミット形式、検証手順
