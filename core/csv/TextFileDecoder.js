/**
 * ファイルの中身(バイト列)を文字列にする。
 * UTF-8(BOMあり/なし)を先に試し、読めなければ Shift_JIS として読む。
 * Excelの「CSV(コンマ区切り)」は Shift_JIS、「CSV UTF-8」は UTF-8 で保存されるため、どちらも使える。
 */
export class TextFileDecoder {
  decode(buffer) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
    } catch {
      return new TextDecoder('shift_jis').decode(buffer);
    }
  }
}
