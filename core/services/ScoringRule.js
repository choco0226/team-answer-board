/**
 * 1つの問題で、チームが何ポイント取るかを決めるルール。
 * いまは「正解1つにつき1ポイント」。ルールを変えるときは、このクラスだけ差し替える。
 */
export class ScoringRule {
  /**
   * @param {string[]} correctAnswers そのチームが、その問題で正解として数えた回答
   * @returns {number}
   */
  pointsFor(correctAnswers) {
    return correctAnswers.length;
  }
}
