/**
 * アプリの状態の型を置く module。値は ./state.mts が所有し、ここには型だけを置く。
 *
 * 各 controller と UI は、受け取る区分の型をここから import type で参照する。
 * 型だけなので、生成される .mjs は空になり、ブラウザ用の bundle には含まれない。
 * 曲 (Song) のように複数の領域で共有する型は types/*.d.ts の ambient 宣言を使い、ここには置かない。
 */
import type { YoutubeSharedPlaybackState } from "./lib/youtube/shared-playback.mjs";
import type { RecommendedSearchCache } from "./lib/search-recommendation.mjs";
import type { SearchBooleanFilterKey } from "./lib/search-boolean-filters.mjs";
import type { SiteLanguage } from "./lib/site-language.mjs";

/**
 * コメント粒度の方針:
 * - 状態遷移や保存値、派生キャッシュなど、名前だけでは意味や寿命を判断しにくいプロパティには個別コメントを置く。
 * - DOM 要素キャッシュや外部 API 形状のように、プロパティ名が要素名や API 名をそのまま表す束は型全体のコメントに集約する。
 */

/** localStorage に保存するブックマーク 1 件の内容。 */
export type BookmarkRecord = {
  /** ユーザーが付けたブックマーク名。 */
  name: string;
  /** 曲を指す現在形式または移行可能な旧文字列形式のキー。 */
  songs: string[];
  /** ブックマーク作成時刻。旧データでは存在しない場合がある。 */
  createdAt?: number;
};

/** アプリ全体で共有する曲データと検索結果の状態。 */
export type AppDataState = {
  /** 読み込み済みの全曲データ。 */
  allSongsRaw: Song[];
  /** 現在の検索条件やブックマークで表示対象になっている曲データ。 */
  currentResults: Song[];
  /** 現在 DOM に表示する検索結果の上限件数。 */
  displayLimit: number;
  /** ブックマーク ID をキーにした保存済みブックマーク。 */
  bookmarks: Record<string, BookmarkRecord>;
  /** 現在表示中のブックマークの ID。通常検索時は null。 */
  activeBookmark: string | null;
};

/**
 * 起動時に収集して ui.el に保持する DOM 要素キャッシュ。
 * 個別プロパティは対応する DOM 要素キーそのものを表すため、型全体の説明に集約する。
 */
export type AppUiElements = Partial<{
  header: HTMLElement | null;
  sidebar: HTMLElement | null;
  sidebarSheet: Element | null;
  sidebarHeader: Element | null;
  sidebarScrollArea: Element | null;
  sidebarOverlay: HTMLElement | null;
  mainContent: Element | null;
  siteFooter: Element | null;
  openSidebarBtn: HTMLElement | null;
  closeSidebarBtn: HTMLElement | null;
  sidebarFocusGuard: HTMLElement | null;
  resultList: HTMLElement | null;
  resultCount: HTMLElement | null;
  resultConditions: HTMLElement | null;
  resultClearAll: HTMLButtonElement | null;
  resultTailSentinel: HTMLElement | null;
  resultAnnouncement: HTMLElement | null;
  searchBox: HTMLInputElement | null;
  searchBoxError: HTMLElement | null;
  clearBtn: HTMLButtonElement | null;
  collabHostOnly: HTMLInputElement | null;
  collabGuestOnly: HTMLInputElement | null;
  relayOnly: HTMLInputElement | null;
  harmonyOnly: HTMLInputElement | null;
  dateFromYear: HTMLSelectElement | null;
  dateFromMonth: HTMLSelectElement | null;
  dateFromDay: HTMLSelectElement | null;
  dateToYear: HTMLSelectElement | null;
  dateToMonth: HTMLSelectElement | null;
  dateToDay: HTMLSelectElement | null;
  clearDateFromBtn: HTMLButtonElement | null;
  clearDateToBtn: HTMLButtonElement | null;
  themeToggle: HTMLInputElement | null;
  languageBtn: HTMLButtonElement | null;
  thumbToggle: HTMLInputElement | null;
  youtubeNoCookieToggle: HTMLInputElement | null;
  playArchiveToEndToggle: HTMLInputElement | null;
  continuousPlaybackToggle: HTMLInputElement | null;
  loopPlaybackToggle: HTMLInputElement | null;
  playbackSettingsGroup: HTMLElement | null;
  experimentalPlaybackSettingsGroup: HTMLElement | null;
  openSettingsPanelBtn: HTMLButtonElement | null;
  settingsSidebarPanel: HTMLElement | null;
  closeSettingsPanelBtn: HTMLButtonElement | null;
  closeSettingsSidebarBtn: HTMLButtonElement | null;
  formatsList: HTMLElement | null;
  openBookmarkPanelBtn: HTMLButtonElement | null;
  bookmarkSidebarPanel: HTMLElement | null;
  closeBookmarkPanelBtn: HTMLButtonElement | null;
  closeBookmarkSidebarBtn: HTMLButtonElement | null;
  bookmarkPanelNewName: HTMLInputElement | null;
  bookmarkPanelError: HTMLElement | null;
  bookmarkPanelCreateBtn: HTMLButtonElement | null;
  bookmarkPanelExportBtn: HTMLButtonElement | null;
  bookmarkPanelImportBtn: HTMLButtonElement | null;
  bookmarkPanelImportInput: HTMLInputElement | null;
  bookmarkList: HTMLElement | null;
  bookmarkNotificationRegion: HTMLElement | null;
}>;

/**
 * 検索条件のうち、検索語・真偽値フィルター・日付範囲。動画の種類は selectedFormats に持つ。
 * 検索と保存はここから読む。入力欄は、利用者の操作を受けてここを書き換え、ここの値を映すだけにする。
 * 入力欄の値を正にすると、ブラウザがフォームの値を復元したときに食い違い、補正のための状態が増える。
 */
export type SearchConditionsState = {
  /** 検索窓に入力した検索語。前後の空白も入力のまま持つ。 */
  query: string;
  /** 真偽値フィルターごとの選択状態。 */
  booleanFilters: Record<SearchBooleanFilterKey, boolean>;
  /**
   * 開始日。YYYY・YYYY-MM・YYYY-MM-DD のいずれかで、未選択は空文字。
   * 日付の選択肢は曲データの読み込み後に決まるので、それまでは復元した値をここに持ち、読み込み後に選択欄へ映す。
   */
  dateFrom: string;
  /** 終了日。形式と扱いは dateFrom と同じ。 */
  dateTo: string;
};

/** 検索 UI の入力状態や派生キャッシュ。 */
export type SearchUiRuntimeState = {
  /** 検索語・真偽値フィルター・日付範囲の検索条件。 */
  conditions: SearchConditionsState;
  /** 選択中の形式フィルタ。 */
  selectedFormats: Set<string>;
  /** 条件未指定時に表示するおすすめ曲のキャッシュ。 */
  recommendedCache: RecommendedSearchCache | null;
  /** 曲データ読み込みが完了して検索可能かどうか。 */
  dataReady: boolean;
};

/** 日付フィルタ UI の境界値と選択肢生成用キャッシュ。 */
export type DateUiRuntimeState = {
  /** 読み込み済み曲データから計算した選択可能日付範囲。 */
  bounds: SearchDateRange | null;
  /** `YYYY-MM` ごとの選択可能な日一覧。 */
  index: Map<string, number[]> | null;
};

/** サムネイル表示と連続再生に関わる UI ランタイム状態。 */
export type PlaybackUiRuntimeState = {
  /** サムネイル画像を表示するかどうか。 */
  showThumbnails: boolean;
  /** 実験的な再生設定を表示するかどうか。 */
  showExperimentalPlaybackSettings: boolean;
  /** 埋め込み再生 URL に youtube-nocookie.com を使うかどうか。 */
  useYoutubeNoCookie: boolean;
  /** アーカイブ全体を曲の終了秒で止めずに再生するかどうか。 */
  playArchiveToEnd: boolean;
  /** 再生終了後に次の曲へ進むかどうか。 */
  continuousPlayback: boolean;
  /** 再生候補の末尾から先頭へ戻るかどうか。 */
  loopPlayback: boolean;
  /** 現在 iframe 再生を保持しているサムネイル要素。 */
  activeThumb: HTMLElement | null;
};

/** 再生設定 controller が扱う真偽値設定。 */
export type PlaybackSettingsUiSlice = Pick<
  PlaybackUiRuntimeState,
  "showThumbnails" |
  "showExperimentalPlaybackSettings" |
  "useYoutubeNoCookie" |
  "playArchiveToEnd" |
  "continuousPlayback" |
  "loopPlayback"
>;

/** ブックマークの曲参照を曲へ解決するための派生マップ。 */
export type LookupUiRuntimeState = {
  /** songKey から曲を引くマップ。ブックマークは songKey で曲を指す。 */
  songMapByKey: Map<string, Song>;
  /** ルックアップマップの元になった曲配列参照。 */
  songLookupSourceRef: Song[] | null;
};

/**
 * 検索結果カード 1 件を構成する DOM 要素一式。
 * 個別プロパティはカード内の DOM 要素の役割名なので、型全体の説明に集約する。
 * titleTextEl と artistTextEl は、曲名とアーティスト名の文字を入れる内側の要素。
 * 外側の titleEl と artistEl が 1 行の幅で切り、収まらない文字は内側を動かして流す。
 */
export type RenderCardEntry = {
  card: HTMLLIElement;
  thumbDiv: HTMLDivElement;
  content: HTMLElement;
  titleHeading: HTMLHeadingElement;
  titleEl: HTMLAnchorElement;
  titleTextEl: HTMLSpanElement;
  artistEl: HTMLDivElement;
  artistTextEl: HTMLSpanElement;
  dateEl: HTMLSpanElement;
  tagsEl: HTMLDivElement;
  actionBtn: HTMLButtonElement;
  dragHandle: HTMLButtonElement;
};

/** 検索結果描画で再利用する DOM キャッシュ。 */
export type RenderUiRuntimeState = {
  /** songKeyから既存カードDOMを引くマップ。 */
  cardEntriesBySongKey: Map<string, RenderCardEntry>;
};

/** 画面の文言と、曲名・アーティスト名の表記に使う言語。 */
export type SiteLanguageUiRuntimeState = {
  /** 現在表示している言語。保存値またはブラウザの言語から復元し、言語ボタンで切り替える。 */
  current: SiteLanguage;
};

/** 設定パネルを閉じた後のフォーカス復帰先。 */
export type SettingsPanelUiRuntimeState = {
  /** パネルを閉じた後にフォーカスを戻す要素。 */
  returnFocusEl: HTMLElement | null;
};

/** ブックマークパネルで未確定の追加操作。 */
export type BookmarkPanelPendingAction = {
  /** 追加対象の曲キー。 */
  songKey: string;
} | null;

/** ブックマークパネルの操作状態とフォーカス復帰情報。 */
export type BookmarkPanelUiRuntimeState = {
  /** ブックマーク選択待ちの曲追加操作。 */
  pendingAction: BookmarkPanelPendingAction;
  /** パネルを閉じた後のフォーカス復帰先。 */
  returnFocusEl: HTMLElement | null;
  /** パネル終了時にサイドバーも閉じるかどうか。 */
  exitClosesSidebar: boolean;
};

/** アプリ全体で共有する UI ランタイム状態。 */
export type AppUiState = {
  /** DOM 要素キャッシュ。 */
  el: AppUiElements;
  /** 検索 UI の状態。 */
  search: SearchUiRuntimeState;
  /** 日付フィルタ UI の状態。 */
  date: DateUiRuntimeState;
  /** 再生 UI の状態。 */
  playback: PlaybackUiRuntimeState;
  /** 曲参照用の派生マップ。 */
  lookup: LookupUiRuntimeState;
  /** 検索結果描画用の DOM キャッシュ。 */
  render: RenderUiRuntimeState;
  /** 画面の文言と、曲名・アーティスト名の表記に使う言語。 */
  language: SiteLanguageUiRuntimeState;
  /** 設定パネルの状態。 */
  settingsPanel: SettingsPanelUiRuntimeState;
  /** ブックマークパネルの状態。 */
  bookmarkPanel: BookmarkPanelUiRuntimeState;
};

/** YouTube API 読み込みと共有プレーヤーのランタイム状態。 */
export type AppYoutubeRuntimeState = {
  /** YouTube IFrame API の読み込み Promise。 */
  apiPromise: Promise<unknown> | null;
  /** カードが順に使う、同時に 1 つだけのプレーヤーの状態。再生のたびに作り直す。 */
  sharedPlayback: YoutubeSharedPlaybackState | null;
};

/** アプリ全体の状態ルート。 */
export type AppState = {
  /** 曲データと検索結果の状態。 */
  data: AppDataState;
  /** UI と派生キャッシュの状態。 */
  ui: AppUiState;
  /** YouTube API と共有プレーヤーの状態。 */
  youtube: AppYoutubeRuntimeState;
};
