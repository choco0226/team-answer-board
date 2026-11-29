/**
 * 問題ごとの得点を記録し、ここまでの累計と順位を出す。
 * 得点は「回答を表示した」問題ぶんだけが入る(表示を隠せば、その問題の得点は取り消される)。
 */
export class ScoreBook {
  #pointsByRound = new Map(); // 問題番号 → (チームID → その問題の得点)

  /** その問題の得点を記録する(すでにあれば置き換える) */
  record(round, pointsByTeamId) {
    this.#pointsByRound.set(round, new Map(pointsByTeamId));
  }

  /** その問題の得点を取り消す */
  discard(round) {
    this.#pointsByRound.delete(round);
  }

  /** すべての得点を消す */
  clear() {
    this.#pointsByRound.clear();
  }

  /** 保存用 */
  exportState() {
    return [...this.#pointsByRound.entries()].map(([round, points]) => [round, [...points.entries()]]);
  }

  /** 保存した内容から復元する(内容が正しくなければ Error) */
  importState(state) {
    if (!Array.isArray(state)) {
      throw new Error('得点の保存データが正しくありません');
    }
    this.clear();
    for (const [round, points] of state) {
      this.#pointsByRound.set(round, new Map(points));
    }
  }

  /**
   * ここまでの得点の一覧(累計の多い順。同点は同じ順位で、並びは登録順)。
   * @param teams TeamRegistry.list() の結果
   * @param lastRound 直前に終わった問題の番号(gained はこの問題で取った得点)
   * @returns {{ id: string, teamName: string, total: number, gained: number, rank: number }[]}
   */
  standings(teams, lastRound) {
    const rows = teams.map((team) => ({
      id: team.id,
      teamName: team.name,
      total: this.#totalFor(team.id),
      gained: this.#pointsIn(lastRound, team.id),
    }));
    rows.sort((a, b) => b.total - a.total);

    let previousTotal = null;
    let previousRank = 0;
    return rows.map((row, index) => {
      let rank = previousRank;
      if (row.total !== previousTotal) {
        rank = index + 1;
      }
      previousTotal = row.total;
      previousRank = rank;
      return { ...row, rank };
    });
  }

  #totalFor(teamId) {
    let total = 0;
    for (const round of this.#pointsByRound.keys()) {
      total += this.#pointsIn(round, teamId);
    }
    return total;
  }

  #pointsIn(round, teamId) {
    const points = this.#pointsByRound.get(round);
    if (!points || !points.has(teamId)) {
      return 0;
    }
    return points.get(teamId);
  }
}
