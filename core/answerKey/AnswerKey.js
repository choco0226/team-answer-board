import { Question } from './Question.js';

/**
 * CSVから読み込んだ、全問題ぶんの正解リスト。
 */
export class AnswerKey {
  #questions = new Map(); // 問題番号 → Question

  getOrCreateQuestion(number) {
    let question = this.#questions.get(number);
    if (!question) {
      question = new Question(number);
      this.#questions.set(number, question);
    }
    return question;
  }

  /** 該当する問題が無ければ null */
  find(number) {
    return this.#questions.get(number) || null;
  }

  /** 最後の問題の番号(問題が無ければ 0) */
  get lastNumber() {
    return Math.max(0, ...this.#questions.keys());
  }

  get questionCount() {
    return this.#questions.size;
  }

  get answerTotal() {
    let total = 0;
    for (const question of this.#questions.values()) {
      total += question.answerCount;
    }
    return total;
  }
}
