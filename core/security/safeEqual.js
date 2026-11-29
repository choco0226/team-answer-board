/**
 * 2つの文字列が同じかを、「どこまで一致したか」が処理時間に表れにくい形で比べる。
 * (合言葉を1文字ずつ当てる攻撃を、難しくするため)
 */
export function safeEqual(a, b) {
  const left = String(a);
  const right = String(b);
  const length = Math.max(left.length, right.length);

  let difference = left.length ^ right.length;
  for (let i = 0; i < length; i += 1) {
    difference |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return difference === 0;
}
