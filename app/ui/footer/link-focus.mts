import { isHtmlElement } from "../../lib/dom-utils.mjs";

/**
 * Tab でフッターのリンクへ移ったとき、画面の下端で切れているリンクを、全体が入るまでスクロールする。
 * Firefox は、フォーカスした要素の一部でも画面に入っていればスクロールしないので、リンクの下側が画面の外に残る。
 * リンク全体が画面の外にあるときは、ブラウザ自身のスクロールに任せる。
 * 別のタブから戻ったときも focusin が起きるが、リンクが画面の下端で切れているときしか動かないので、読んでいる位置から離れない。
 * @param footer フッターの要素。ページにない場合は null
 */
export function setupFooterLinkFocus(footer: Element | null | undefined): void {
    if (!isHtmlElement(footer)) return;
    footer.addEventListener("focusin", (event) => {
        const link = event.target;
        // マウスやタッチで付いたフォーカスでは動かさない。
        if (!isHtmlElement(link) || !link.matches(":focus-visible")) return;
        const { top, bottom } = link.getBoundingClientRect();
        const isCutOffAtBottom = top < window.innerHeight && bottom > window.innerHeight;
        if (isCutOffAtBottom) link.scrollIntoView({ block: "nearest" });
    });
}
