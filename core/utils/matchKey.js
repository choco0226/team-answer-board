/**
 * 「同じ文字列かどうか」を判定するためのキーを作る。
 * チーム名・回答・正解の照合に共通で使う。
 *
 * 全角/半角・大文字/小文字・空白の有無・ひらがな/カタカナの違いを吸収する
 * (「Ａ班」「a 班」「A班」は同じ。「ねこ」「ネコ」も同じ)。漢字との違い(「猫」)は別物として扱う。
 */
export function toMatchKey(text) {
  const normalized = text.normalize('NFKC').replace(/\s+/g, '').toLowerCase();
  // カタカナ(ァ〜ヶ)をひらがなに揃える
  return normalized.replace(/[\u30a1-\u30f6]/g, (char) =>
    String.fromCharCode(char.charCodeAt(0) - 0x60),
  );
}
