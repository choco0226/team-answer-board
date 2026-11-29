/**
 * 得点から順位を決める。同点は同じ順位にする(1位, 1位, 3位 …)。
 */
export class ScoreRanking {
  /**
   * @param items { id: string, score: number }[]
   * @returns {Map<string, { score: number, rank: number, isWinner: boolean }>}
   *   isWinner は、1位で、かつ1点以上取ったチーム(全員0点なら優勝者なし)
   */
  rank(items) {
    const sorted = [...items].sort((a, b) => b.score - a.score);
    const results = new Map();

    let previousScore = null;
    let previousRank = 0;
    sorted.forEach((item, index) => {
      let rank = previousRank;
      if (item.score !== previousScore) {
        rank = index + 1;
      }
      results.set(item.id, { score: item.score, rank, isWinner: rank === 1 && item.score > 0 });
      previousScore = item.score;
      previousRank = rank;
    });
    return results;
  }
}
