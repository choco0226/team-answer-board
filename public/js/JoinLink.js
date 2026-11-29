/**
 * QRコードから開いたときの「#code=…」から、参加コードを受け取る。
 * 「#」より後ろはサーバーに送られず、アクセスの記録にも残らない。受け取ったら、アドレスバーからは消す。
 */
export class JoinLink {
  #location;
  #history;

  /** @param parts location, history */
  constructor({ location, history }) {
    this.#location = location;
    this.#history = history;
  }

  /** @returns {string} 参加コード。無ければ空文字 */
  consumeCode() {
    const code = new URLSearchParams(this.#location.hash.slice(1)).get('code');
    if (!code) {
      return '';
    }
    this.#history.replaceState(null, '', this.#location.pathname + this.#location.search);
    return code;
  }
}
