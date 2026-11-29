import { JUDGED_BY, VERDICT } from './verdicts.js';

/**
 * 送られた回答を、正解リストと照らして自動判定する。
 *  - 正解リストに当てはまる → 正解(正解リストの表記で数える)
 *  - 当てはまらない → 判定待ち(判定担当が人力で判定する)
 *  - そもそも正解リストが無い → すべて正解として数える
 */
export class AnswerJudge {
  /**
   * @param {string} text 送られた回答
   * @param question 今回の問題(Question)。正解リストが無ければ null
   * @returns {{ verdict: string, judgedBy: string | null, canonical: string | null }}
   */
  judge(text, question) {
    if (question === null) {
      return { verdict: VERDICT.CORRECT, judgedBy: JUDGED_BY.NO_KEY, canonical: text };
    }

    const matched = question.match(text);
    if (matched === null) {
      return { verdict: VERDICT.PENDING, judgedBy: null, canonical: null };
    }
    return { verdict: VERDICT.CORRECT, judgedBy: JUDGED_BY.CSV, canonical: matched };
  }
}
