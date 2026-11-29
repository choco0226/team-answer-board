import { toMatchKey } from '../utils/matchKey.js';
import { VERDICT } from './verdicts.js';

/**
 * チームごとに、正解として数える回答を集める。
 *  - 正解と判定された回答だけを、答えた順に並べる(判定待ち・不正解は数えない)
 *  - 同じ表記(表記ゆれを除く)は1つにまとめる
 *  - 表記は、正解リストと一致した回答なら正解リストの表記、そうでなければ送られたとおり
 */
export class AnswerTally {
  /**
   * @param teams TeamRegistry.list() の結果
   * @param submissions SubmissionStore.list() の結果
   * @returns {{ id: string, teamName: string, answers: string[] }[]}
   */
  tally(teams, submissions) {
    return teams.map((team) => ({
      id: team.id,
      teamName: team.name,
      answers: this.#correctAnswersOf(team.id, submissions),
    }));
  }

  #correctAnswersOf(teamId, submissions) {
    const seen = new Set();
    const answers = [];

    for (const submission of submissions) {
      if (submission.teamId !== teamId || submission.verdict !== VERDICT.CORRECT) {
        continue;
      }
      const shown = submission.canonical || submission.text;
      const key = toMatchKey(shown);
      if (!seen.has(key)) {
        seen.add(key);
        answers.push(shown);
      }
    }
    return answers;
  }
}
