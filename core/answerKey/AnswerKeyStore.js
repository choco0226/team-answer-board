export const KEY_STATUS = Object.freeze({
  LOADED: 'loaded', // 読み込めた
  MISSING: 'missing', // 正解リストが無い(正解リストを使わない)
  ERROR: 'error', // 内容に誤りがある(前回読めた内容を使い続ける)
});

/**
 * 正解リスト(CSV)を読み込んで保持する。
 * CSVの中身をどこから取ってくるか(ファイル・同梱のデータなど)は、ローダーに任せる。
 * reload() するたびに、最新の内容に入れ替わる。
 */
export class AnswerKeyStore {
  #loader;
  #reader;
  #current = null;

  /**
   * @param options loader(load() で CSV の文字列を返す。無ければ null), reader(parse(text) で AnswerKey を返す)
   */
  constructor({ loader, reader }) {
    this.#loader = loader;
    this.#reader = reader;
  }

  /** いま使う正解リスト。無ければ null */
  get current() {
    return this.#current;
  }

  /**
   * CSVを読み直す。内容に誤りがあるときは、前回読めた内容を使い続ける。
   * @returns {{ status: string, error: string | null }}
   */
  reload() {
    try {
      const text = this.#loader.load();
      if (text === null) {
        this.#current = null;
        return { status: KEY_STATUS.MISSING, error: null };
      }
      this.#current = this.#reader.parse(text);
      return { status: KEY_STATUS.LOADED, error: null };
    } catch (error) {
      return { status: KEY_STATUS.ERROR, error: error.message };
    }
  }
}
