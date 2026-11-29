/**
 * サーバーがエラーを返したとき(または、サーバーに接続できなかったとき)のエラー。
 */
export class ApiError extends Error {
  /**
   * @param {string} message 画面に出せる文言
   * @param {{ status?: number, code?: string }} detail status は HTTP ステータス(接続できないときは 0)
   */
  constructor(message, { status = 0, code = '' } = {}) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}
