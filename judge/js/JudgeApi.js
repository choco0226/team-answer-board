import { FetchEventStream } from './FetchEventStream.js';

const KEY_HEADER = 'X-Judge-Key';

/**
 * サーバーとの通信だけを担当する(判定用の端末が使うAPI)。
 * 合言葉は、URLの「#key=…」から受け取ったものを、ヘッダで送る(URLには載せない)。
 */
export class JudgeApi {
  #key;

  /** @param {{ key: string }} options key が空なら、合言葉なしで接続する(サーバーのPC自身で開くとき) */
  constructor({ key }) {
    this.#key = key;
  }

  /**
   * 判定用の端末として認証できているか確認する。
   * @returns {Promise<'ok' | 'denied' | 'unreachable'>}
   */
  async check() {
    let response;
    try {
      response = await fetch('/api/judge/check', { headers: this.#headers(), cache: 'no-store' });
    } catch {
      return 'unreachable';
    }
    if (response.ok) {
      return 'ok';
    }
    return 'denied';
  }

  /** 判定待ちの回答などの配信を購読する。切断されても、つなぎ直す */
  subscribe({ onSnapshot, onConnectionChange, onDenied }) {
    const stream = new FetchEventStream({
      url: '/api/judge/stream',
      headers: this.#headers(),
      onEvent: (name, data) => {
        if (name === 'judge') {
          onSnapshot(data);
        }
      },
      onOpen: () => onConnectionChange(true),
      onClose: () => onConnectionChange(false),
      onDenied,
    });
    stream.start();
    return stream;
  }

  /**
   * 回答の正誤を決める。
   * @param {number} id 回答の番号
   * @param {'correct' | 'incorrect' | 'pending'} verdict pending で判定待ちに戻す
   */
  async decide(id, verdict) {
    let response;
    try {
      response = await fetch('/api/judge/decisions', {
        method: 'POST',
        headers: { ...this.#headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ id, verdict }),
        cache: 'no-store',
      });
    } catch {
      throw new Error('サーバーに接続できません');
    }

    if (!response.ok) {
      const body = await response.json().catch(() => ({}));
      throw new Error(body.error || '判定に失敗しました');
    }
  }

  #headers() {
    if (this.#key === '') {
      return {};
    }
    return { [KEY_HEADER]: this.#key };
  }
}
