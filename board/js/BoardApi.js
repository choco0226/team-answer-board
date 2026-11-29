import { FetchEventStream } from './FetchEventStream.js';

const KEY_HEADER = 'X-Host-Key';

const DENIED_MESSAGE = 'ホスト用の合言葉が正しくありません。ホスト用のURL(…/board/#key=…)で開き直してください';

/**
 * サーバーとの通信だけを担当する(配信の購読と、進行操作の送信)。
 * 合言葉は、URLの「#key=…」から受け取ったものを、ヘッダで送る(URLには載せない)。
 */
export class BoardApi {
  #key;

  /** @param {{ key: string }} options key が空なら、合言葉なしで接続する(サーバーのPC自身で開くとき) */
  constructor({ key }) {
    this.#key = key;
  }

  /**
   * 大画面の配信を購読する。切断されても、つなぎ直す。合言葉が違えば onDenied が呼ばれる。
   * @returns {FetchEventStream}
   */
  subscribe({ onBoard, onConnectionChange, onDenied }) {
    const stream = new FetchEventStream({
      url: '/api/host/stream',
      headers: this.#headers(),
      onEvent: (name, data) => {
        if (name === 'board') {
          onBoard(data);
        }
      },
      onOpen: () => onConnectionChange(true),
      onClose: () => onConnectionChange(false),
      onDenied,
    });
    stream.start();
    return stream;
  }

  /** 参加者に案内する、URLと参加コード */
  async fetchJoinInfo() {
    const response = await this.#send('/api/host/join-info', 'GET');
    return response.json();
  }

  reveal() {
    return this.#send('/api/host/reveal', 'POST');
  }

  hide() {
    return this.#send('/api/host/hide', 'POST');
  }

  /** この問題を終えて、問題の合間(ここまでの得点)に進む */
  next() {
    return this.#send('/api/host/next', 'POST');
  }

  /** 次の問題を始める */
  start() {
    return this.#send('/api/host/start', 'POST');
  }

  /** チームの登録・回答・得点を、すべて消す */
  wipe() {
    return this.#send('/api/host/wipe', 'POST');
  }

  async #send(path, method) {
    let response;
    try {
      response = await fetch(path, { method, headers: this.#headers(), cache: 'no-store' });
    } catch {
      throw new Error('サーバーに接続できません');
    }
    if (response.status === 401 || response.status === 403) {
      throw new Error(DENIED_MESSAGE);
    }
    if (!response.ok) {
      throw new Error('操作に失敗しました');
    }
    return response;
  }

  #headers() {
    if (this.#key === '') {
      return {};
    }
    return { [KEY_HEADER]: this.#key };
  }
}
