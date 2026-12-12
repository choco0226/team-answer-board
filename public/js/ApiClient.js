import { ApiError } from './ApiError.js';

const TOKEN_HEADER = 'X-Team-Token';

/**
 * サーバーとの通信だけを担当する。
 * 他チームの回答や、正解・不正解を取得するAPIは存在しない
 * (受け取れるのは、受付状態と、自分のチームが送った回答の文字だけ)。
 */
export class ApiClient {
  /**
   * 登録に参加コードが必要かどうか。
   * @returns {Promise<{ joinCodeRequired: boolean }>}
   */
  fetchConfig() {
    return this.#request('/api/config', { method: 'GET' });
  }

  /**
   * この端末をチームに登録する。登録できるのは1回だけ。
   * @param {string} joinCode 参加コード(要らないときは空文字)
   * @returns {Promise<{ token: string, teamName: string, status: string }>}
   */
  register(teamName, joinCode) {
    return this.#request('/api/register', { method: 'POST', body: { teamName, joinCode } });
  }

  /**
   * この端末が登録されているチームを確認する。登録されていなければ ApiError(status 401)。
   * @returns {Promise<{ teamName: string }>}
   */
  fetchMe(token) {
    return this.#request('/api/me', { method: 'GET', token });
  }

  /**
   * 回答を1つ送信する。チームは、この端末のトークンで決まる。
   * @returns {Promise<{ status: 'added' | 'duplicate', teamName: string, count: number }>}
   */
  submitAnswer(token, answer) {
    return this.#request('/api/answers', { method: 'POST', token, body: { answer } });
  }

  /**
   * 自分のチームが、いまの問題で送った回答(送った順)。判定結果は含まれない。
   * @returns {Promise<{ answers: string[] }>}
   */
  fetchMyAnswers(token) {
    return this.#request('/api/answers/mine', { method: 'GET', token });
  }

  /**
   * 受付状態(受付中/締め切り/問題の合間・問題の番号)を購読する。
   * 切断されてもブラウザが自動で再接続し、再接続時に最新の状態が届く。
   */
  subscribe({ onPhase, onDisconnect }) {
    const source = new EventSource('/api/stream');

    source.addEventListener('phase', (event) => {
      onPhase(JSON.parse(event.data));
    });
    source.addEventListener('error', () => {
      onDisconnect();
    });

    return source;
  }

  async #request(path, { method, token, body }) {
    const headers = {};
    if (token) {
      headers[TOKEN_HEADER] = token;
    }

    const init = { method, headers };
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      init.body = JSON.stringify(body);
    }

    let response;
    try {
      response = await fetch(path, init);
    } catch {
      throw new ApiError('サーバーに接続できません。電波とWi-Fiを確認してください');
    }

    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      throw new ApiError(data.error || '送信に失敗しました', {
        status: response.status,
        code: data.code,
      });
    }
    return data;
  }
}
