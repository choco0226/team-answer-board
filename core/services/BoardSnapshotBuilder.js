import { VERDICT } from './verdicts.js';

/**
 * ホスト画面(大画面)に送る内容を組み立てる。
 *  - 受付中: 登録されたチーム(回答済みかどうか)だけ。回答の中身は含めない
 *  - 表示中: チームごとの「正解として数えた回答」(答えた順)
 *  - 得点表示(問題の合間): ここまでの得点と順位
 */
export class BoardSnapshotBuilder {
  /**
   * @param state { phase, round, completedRound, answerKey, question, teams, submissions,
   *                revealedEntries, standings, isFinal }
   */
  build(state) {
    return {
      phase: state.phase,
      round: state.round,
      teamCount: state.teams.length,
      answerCount: state.submissions.length,
      pendingCount: this.#countPending(state.submissions),
      answerKey: state.answerKey,
      question: this.#describeQuestion(state.question),
      entries: this.#entries(state),
      standings: state.standings,
      isFinal: state.isFinal,
      throughRound: state.completedRound,
    };
  }

  #entries(state) {
    if (state.revealedEntries !== null) {
      return state.revealedEntries;
    }
    return state.teams.map((team) => ({
      id: team.id,
      teamName: team.name,
      answered: state.submissions.some((submission) => submission.teamId === team.id),
    }));
  }

  #countPending(submissions) {
    return submissions.filter((submission) => submission.verdict === VERDICT.PENDING).length;
  }

  // 問題番号と問題文だけ(正解は含めない)
  #describeQuestion(question) {
    if (question === null) {
      return null;
    }
    return { number: question.number, title: question.title };
  }
}
