import { safeEqual } from './safeEqual.js';

/**
 * ホスト(司会)と判定担当に許す操作の権限を決める。
 *  - 合言葉(key)をヘッダで送ってきた端末だけが通れる(URLには載せない)
 *  - 合言葉が設定されていなければ、その権限は誰にも与えない(設定し忘れで開きっぱなしにしない)
 *  - allowLocal が true のとき(自分のPCで動かすローカル版だけ)は、サーバーを動かしているPC自身も通れる
 */
export class AccessPolicy {
  static HOST_HEADER = 'x-host-key';
  static JUDGE_HEADER = 'x-judge-key';

  #hostKey;
  #judgeKey;
  #allowLocal;

  /**
   * @param options hostKey, judgeKey(空なら、その権限は合言葉では与えない), allowLocal
   */
  constructor({ hostKey = '', judgeKey = '', allowLocal = false }) {
    this.#hostKey = hostKey;
    this.#judgeKey = judgeKey;
    this.#allowLocal = allowLocal;
  }

  /**
   * @param request header(name) と isLocal を持つリクエスト
   */
  canHost(request) {
    return this.#allows(request, AccessPolicy.HOST_HEADER, this.#hostKey);
  }

  canJudge(request) {
    return this.#allows(request, AccessPolicy.JUDGE_HEADER, this.#judgeKey);
  }

  #allows(request, headerName, expectedKey) {
    if (this.#allowLocal && request.isLocal) {
      return true;
    }
    if (expectedKey === '') {
      return false;
    }
    const given = request.header(headerName);
    return typeof given === 'string' && safeEqual(given, expectedKey);
  }
}
