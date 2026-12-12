import { QrSvg } from './QrSvg.js';

/**
 * 大画面に出す「参加方法」(QRコード・参加コード。URLの文字は出さない)を担当する。
 * QRコードを読み取ると、参加コードが入力済みの状態で、スマホの登録画面が開く。
 */
export class JoinPanel {
  #panel;
  #qr;
  #codeRow;
  #code;
  #isVisible = false;

  /** @param elements panel, qr, codeRow, code */
  constructor({ panel, qr, codeRow, code }) {
    this.#panel = panel;
    this.#qr = qr;
    this.#codeRow = codeRow;
    this.#code = code;
  }

  /**
   * @param info { urls: string[], code: string | null } サーバーが教えてくれた、参加用のURLとコード
   */
  render(info) {
    if (info.urls.length === 0) {
      this.#panel.dataset.ready = 'false';
      this.#applyVisibility();
      return;
    }

    const baseUrl = info.urls[0];
    this.#qr.replaceChildren(QrSvg.create(this.#joinLink(baseUrl, info.code)));

    this.#codeRow.hidden = info.code === null;
    if (info.code !== null) {
      this.#code.textContent = info.code;
    }
    this.#panel.dataset.ready = 'true';
    this.#applyVisibility(); // 参加情報が、画面の切り替えより遅れて届いたときも、受付中なら出す
  }

  /** 受付中のときだけ表示する(読み込めていなければ隠す) */
  setVisible(isVisible) {
    this.#isVisible = isVisible;
    this.#applyVisibility();
  }

  #applyVisibility() {
    this.#panel.hidden = !(this.#isVisible && this.#panel.dataset.ready === 'true');
  }

  // 参加コードは「#」より後ろに入れる(サーバーに送られず、アクセスの記録に残らない)
  #joinLink(baseUrl, code) {
    if (code === null) {
      return baseUrl;
    }
    return `${baseUrl}/#code=${code}`;
  }
}
