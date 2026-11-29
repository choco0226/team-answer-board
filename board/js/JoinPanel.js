import { QrSvg } from './QrSvg.js';

/**
 * 大画面に出す「参加方法」(QRコード・URL・参加コード)を担当する。
 * QRコードを読み取ると、参加コードが入力済みの状態で、スマホの登録画面が開く。
 */
export class JoinPanel {
  #panel;
  #qr;
  #url;
  #codeRow;
  #code;

  /** @param elements panel, qr, url, codeRow, code */
  constructor({ panel, qr, url, codeRow, code }) {
    this.#panel = panel;
    this.#qr = qr;
    this.#url = url;
    this.#codeRow = codeRow;
    this.#code = code;
  }

  /**
   * @param info { urls: string[], code: string | null } サーバーが教えてくれた、参加用のURLとコード
   */
  render(info) {
    if (info.urls.length === 0) {
      this.#panel.dataset.ready = 'false';
      return;
    }

    const baseUrl = info.urls[0];
    this.#url.textContent = baseUrl;
    this.#qr.replaceChildren(QrSvg.create(this.#joinLink(baseUrl, info.code)));

    this.#codeRow.hidden = info.code === null;
    if (info.code !== null) {
      this.#code.textContent = info.code;
    }
    this.#panel.dataset.ready = 'true';
  }

  /** 受付中のときだけ表示する(読み込めていなければ隠す) */
  setVisible(isVisible) {
    this.#panel.hidden = !(isVisible && this.#panel.dataset.ready === 'true');
  }

  // 参加コードは「#」より後ろに入れる(サーバーに送られず、アクセスの記録に残らない)
  #joinLink(baseUrl, code) {
    if (code === null) {
      return baseUrl;
    }
    return `${baseUrl}/#code=${code}`;
  }
}
