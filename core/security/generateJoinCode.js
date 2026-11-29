/**
 * 6桁の参加コードを作る。
 * @param {() => number} randomUint32 0以上 2^32 未満の整数を返す関数(暗号用の乱数を渡すこと)
 */
export function generateJoinCode(randomUint32) {
  return String(randomUint32() % 1000000).padStart(6, '0');
}
