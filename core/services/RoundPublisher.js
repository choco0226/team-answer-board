/**
 * AnswerRound の変化を、それぞれの画面向けの配信に振り分ける。
 *  - スマホ: 受付中/締め切り/問題の合間の「状態」だけ
 *  - ホスト画面: 状態と、表示してよい範囲の回答・得点
 *  - 判定用の端末: 判定待ちの回答と、そのチームのこれまでの回答
 */
export class RoundPublisher {
  #round;
  #clientHub;
  #hostHub;
  #judgeHub;

  constructor({ round, clientHub, hostHub, judgeHub }) {
    this.#round = round;
    this.#clientHub = clientHub;
    this.#hostHub = hostHub;
    this.#judgeHub = judgeHub;
  }

  start() {
    this.#round.on('teams', () => {
      this.#publishBoard();
    });
    this.#round.on('answer', () => {
      this.#publishBoard();
      this.#publishJudge();
    });
    this.#round.on('decision', () => {
      this.#publishBoard();
      this.#publishJudge();
    });
    this.#round.on('phase', () => {
      this.#clientHub.broadcast('phase', this.#round.clientSnapshot());
      this.#publishBoard();
      this.#publishJudge();
    });
  }

  #publishBoard() {
    this.#hostHub.broadcast('board', this.#round.boardSnapshot());
  }

  #publishJudge() {
    this.#judgeHub.broadcast('judge', this.#round.judgeSnapshot());
  }
}
