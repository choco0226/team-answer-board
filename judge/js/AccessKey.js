/**
 * 判定用の「合言葉」を、URLの「#key=…」から受け取る。
 * 「#」より後ろはサーバーに送られず、アクセスの記録にも残らない。
 * 受け取ったら、タブを閉じるまで覚えておき(開き直しても使える)、アドレスバーからは消す。
 */
export class AccessKey {
  static STORAGE_KEY = 'team-answer-board:judge-key';

  #location;
  #history;
  #storage;

  /** @param parts location, history, storage(sessionStorage) */
  constructor({ location, history, storage }) {
    this.#location = location;
    this.#history = history;
    this.#storage = storage;
  }

  /** @returns {string} 合言葉。無ければ空文字 */
  resolve() {
    const fromUrl = new URLSearchParams(this.#location.hash.slice(1)).get('key');
    if (fromUrl) {
      this.#remember(fromUrl);
      this.#history.replaceState(null, '', this.#location.pathname + this.#location.search);
      return fromUrl;
    }
    return this.#recall();
  }

  #remember(key) {
    try {
      this.#storage.setItem(AccessKey.STORAGE_KEY, key);
    } catch {
      // 保存できなくても、この画面のあいだは使える
    }
  }

  #recall() {
    try {
      return this.#storage.getItem(AccessKey.STORAGE_KEY) || '';
    } catch {
      return '';
    }
  }
}
