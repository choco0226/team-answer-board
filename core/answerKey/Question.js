import { toMatchKey } from '../utils/matchKey.js';

/**
 * 1つの問題と、その正解の一覧。
 * 正解には「別の書き方」を持たせられる(「ねこ」の別の書き方として「猫」など)。
 */
export class Question {
  #number;
  #title = '';
  #answers = []; // 正解の表記(CSVに書かれた順)
  #answerByKey = new Map(); // 照合キー → 正解の表記

  constructor(number) {
    this.#number = number;
  }

  get number() {
    return this.#number;
  }

  get title() {
    return this.#title;
  }

  get answerCount() {
    return this.#answers.length;
  }

  /** 正解の一覧(CSVに書かれた順・正解の表記) */
  get answers() {
    return [...this.#answers];
  }

  /** 問題文は、その問題で最初に書かれたものを使う */
  setTitleIfEmpty(title) {
    if (this.#title === '' && title !== '') {
      this.#title = title;
    }
  }

  /**
   * 正解を追加する。同じ正解が複数行に書かれていれば1つにまとめる。
   * 別の正解がすでに使っている書き方は、先に書かれた正解を優先する。
   */
  addAnswer(text, variants) {
    const mainKey = toMatchKey(text);
    let answer = this.#answerByKey.get(mainKey);
    if (answer === undefined) {
      answer = text;
      this.#answers.push(answer);
    }

    for (const spelling of [text, ...variants]) {
      const key = toMatchKey(spelling);
      if (key !== '' && !this.#answerByKey.has(key)) {
        this.#answerByKey.set(key, answer);
      }
    }
  }

  /**
   * 回答に当てはまる正解の表記を返す。正解でなければ null。
   */
  match(answerText) {
    const answer = this.#answerByKey.get(toMatchKey(answerText));
    if (answer === undefined) {
      return null;
    }
    return answer;
  }
}
