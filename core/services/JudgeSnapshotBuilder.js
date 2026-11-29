import { JUDGED_BY, VERDICT } from './verdicts.js';

const MAX_DECIDED = 100; // 「判定済み」に出す件数の上限

/**
 * 判定用の端末に送る内容を組み立てる。
 *  - pending: 判定待ちの回答(古い順)。各回答に、同じチームがこれまでに送った回答を添える
 *             (同じ意味の回答を二重に正解にしないよう、判定担当が見比べるため)
 *  - decided: 判定担当が判定した回答(新しい順)。取り消して判定し直せる
 *  - keyList: この問題の正解リスト(判定の参考)
 */
export class JudgeSnapshotBuilder {
  /**
   * @param state { phase, round, question, teams, submissions }
   */
  build(state) {
    const base = {
      phase: state.phase,
      round: state.round,
      question: this.#describeQuestion(state.question),
      keyList: this.#keyList(state.question),
    };

    // 次の問題の準備中は、判定できない
    if (state.phase === 'standings') {
      return { ...base, closed: true, pending: [], decided: [] };
    }

    const teamNames = new Map(state.teams.map((team) => [team.id, team.name]));
    return {
      ...base,
      closed: false,
      pending: this.#pending(state.submissions, teamNames),
      decided: this.#decided(state.submissions, teamNames),
    };
  }

  #pending(submissions, teamNames) {
    return submissions
      .filter((submission) => submission.verdict === VERDICT.PENDING)
      .map((submission) => ({
        id: submission.id,
        teamName: teamNames.get(submission.teamId),
        text: submission.text,
        history: this.#historyOf(submission, submissions),
      }));
  }

  // 同じチームの、ほかの回答(送られた順)
  #historyOf(target, submissions) {
    return submissions
      .filter((other) => other.teamId === target.teamId && other.id !== target.id)
      .map((other) => ({
        text: other.text,
        canonical: this.#canonicalOf(other),
        verdict: other.verdict,
      }));
  }

  // 正解リストの表記が、送られた表記と違うときだけ返す(「とうきょう → 東京」のように見せるため)
  #canonicalOf(submission) {
    if (submission.verdict === VERDICT.CORRECT && submission.canonical !== submission.text) {
      return submission.canonical;
    }
    return null;
  }

  #decided(submissions, teamNames) {
    return submissions
      .filter((submission) => submission.judgedBy === JUDGED_BY.HUMAN)
      .sort((a, b) => b.decidedOrder - a.decidedOrder)
      .slice(0, MAX_DECIDED)
      .map((submission) => ({
        id: submission.id,
        teamName: teamNames.get(submission.teamId),
        text: submission.text,
        verdict: submission.verdict,
      }));
  }

  #keyList(question) {
    if (question === null) {
      return [];
    }
    return question.answers;
  }

  #describeQuestion(question) {
    if (question === null) {
      return null;
    }
    return { number: question.number, title: question.title };
  }
}
