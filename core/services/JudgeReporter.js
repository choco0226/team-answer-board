import { KEY_STATUS } from '../answerKey/AnswerKeyStore.js';

/**
 * 進行の様子を、サーバーのコンソールに出す(回答を表示したとき・正解リストの読み込みに失敗したとき)。
 */
export class JudgeReporter {
  #round;
  #write;

  constructor({ round, write = console.log }) {
    this.#round = round;
    this.#write = write;
  }

  start() {
    this.#round.on('revealed', ({ round, question }) => this.#printReveal(round, question));
    this.#round.on('keyReload', (keyReload) => this.#printKeyError(keyReload));
  }

  #printReveal(round, question) {
    this.#write(this.#heading(round, question));
    for (const team of this.#round.describeVerdicts()) {
      this.#write(this.#teamLine(team));
    }
  }

  #heading(round, question) {
    if (question === null) {
      return `[第${round}問] 回答を表示しました`;
    }
    return `[第${round}問 ${question.title}] 回答を表示しました`;
  }

  #teamLine(team) {
    const parts = [`正解 ${team.correct}個`];
    if (team.incorrect > 0) {
      parts.push(`不正解 ${team.incorrect}個`);
    }
    if (team.pending > 0) {
      parts.push(`判定待ち ${team.pending}個(数えていません)`);
    }
    return `  ${team.teamName}: ${parts.join(' / ')}`;
  }

  // 次の問題へ進んだときに正解リストを読み直して、誤りがあった場合
  #printKeyError(keyReload) {
    if (keyReload.status === KEY_STATUS.ERROR) {
      this.#write(`※ 正解リストのCSVを読めませんでした(前回の内容を使い続けます): ${keyReload.error}`);
    }
  }
}
