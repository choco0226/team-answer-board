/**
 * 文字が枠からはみ出すとき、枠に収まるまで文字を小さくする。
 * 文字が minPx(既定は20px)より小さくなってしまう場合は、minPx のまま、はみ出した分を「…」で省略する
 * (「…」にする部分は、CSSの text-overflow: ellipsis が担当する)。
 * もともとの文字が minPx より小さい画面では、大きくはせず、はみ出した分を「…」にする。
 *
 * 表示されている(レイアウトされている)要素に対して呼ぶこと。
 *
 * @param box 文字の大きさ(font-size)を決める要素。ここに px で大きさを入れる
 * @param text 実際に文字が入っていて、枠の幅いっぱいまでしか広がらない要素(overflow: hidden)
 */
export const MIN_FONT_PX = 20;

export function fitText(box, text, minPx = MIN_FONT_PX) {
  box.style.fontSize = ''; // まず、CSSで決めた大きさに戻す
  if (text.clientWidth === 0) {
    return; // 表示されていない
  }

  let size = Number.parseFloat(getComputedStyle(box).fontSize);
  // 余白などが文字の大きさに連動するので、数回に分けて合わせる
  for (let attempt = 0; attempt < 4; attempt += 1) {
    if (text.scrollWidth <= text.clientWidth || size <= minPx) {
      return;
    }
    const fitted = size * (text.clientWidth / text.scrollWidth) * 0.98;
    size = Math.max(minPx, fitted);
    box.style.fontSize = `${size}px`;
  }
}
