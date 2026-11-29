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
