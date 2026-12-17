import { toMatchKey } from '../utils/matchKey.js';
import { VERDICT } from './verdicts.js';

/**
 * 送られた回答を、送られた順に保持する(いまの問題ぶん)。
 * 回答ごとに、判定結果(正解・不正解・判定待ち)を持つ。
 * 保存先はメモリのみ(サーバー再起動で消える)。DBに替える場合はこのクラスだけ差し替える。
 */
export class SubmissionStore {
  #items = [];
  #nextId = 1; // 問題が変わっても採番を続ける(古い画面からの操作が、新しい回答に当たらないように)
  #decisionCount = 0;

  /**
   * 回答を追加する。
   * @returns 追加した回答 { id, teamId, text, key, verdict, judgedBy, canonical, decidedOrder }
   */
  add({ teamId, text, verdict, judgedBy, canonical }) {
    const item = {
      id: this.#nextId,
      teamId,
      text,
      key: toMatchKey(text),
      verdict,
      judgedBy,
      canonical,
      decidedOrder: 0,
    };
    this.#nextId += 1;
    this.#items.push(item);
    return { ...item };
  }

  /** そのチームが、同じ回答(表記ゆれを除く)をすでに送っているか */
  has(teamId, text) {
    const key = toMatchKey(text);
    return this.#items.some((item) => item.teamId === teamId && item.key === key);
  }

  /** 同じ回答(表記ゆれを除く)の一覧。チームは問わない */
  listSame(text) {
    const key = toMatchKey(text);
    return this.#items.filter((item) => item.key === key).map((item) => ({ ...item }));
  }

  countFor(teamId) {
    return this.#items.filter((item) => item.teamId === teamId).length;
  }

  find(id) {
    const item = this.#items.find((candidate) => candidate.id === id);
    if (!item) {
      return null;
    }
    return { ...item };
  }

  /** 判定を書き換える(判定担当の操作用)。書き換えた順(decidedOrder)も記録する */
  setVerdict(id, verdict, judgedBy) {
    const item = this.#items.find((candidate) => candidate.id === id);
    this.#decisionCount += 1;
    item.verdict = verdict;
    item.judgedBy = judgedBy;
    item.decidedOrder = this.#decisionCount;
  }

  /** 送られた順の一覧 */
  list() {
    return this.#items.map((item) => ({ ...item }));
  }

  pendingCount() {
    return this.#items.filter((item) => item.verdict === VERDICT.PENDING).length;
  }

  clear() {
    this.#items = [];
  }

  /** 保存用 */
  exportState() {
    return {
      items: this.list(),
      nextId: this.#nextId,
      decisionCount: this.#decisionCount,
    };
  }

  /** 保存した内容から復元する(内容が正しくなければ Error) */
  importState(state) {
    if (!Array.isArray(state?.items) || !Number.isInteger(state.nextId)) {
      throw new Error('回答の保存データが正しくありません');
    }
    this.#items = state.items.map((item) => ({ ...item }));
    this.#nextId = state.nextId;
    this.#decisionCount = state.decisionCount || 0;
  }
}
