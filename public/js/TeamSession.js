/**
 * この端末が登録したチーム(トークンとチーム名)を、端末に覚えておく。
 * 画面を開き直しても、同じチームとして続けられるようにするため。
 * ストレージが使えない環境でも画面が動くよう、失敗は握りつぶす(その場合は開き直すと登録からやり直し)。
 */
export class TeamSession {
  static KEY = 'team-answer-board:session';

  /** @returns {{ token: string, teamName: string } | null} */
  load() {
    try {
      const saved = JSON.parse(localStorage.getItem(TeamSession.KEY));
      if (saved && typeof saved.token === 'string' && typeof saved.teamName === 'string') {
        return { token: saved.token, teamName: saved.teamName };
      }
    } catch {
      // 読めなければ、未登録として扱う
    }
    return null;
  }

  save({ token, teamName }) {
    try {
      localStorage.setItem(TeamSession.KEY, JSON.stringify({ token, teamName }));
    } catch {
      // 保存できなくても、この画面のまま回答は続けられる
    }
  }

  clear() {
    try {
      localStorage.removeItem(TeamSession.KEY);
    } catch {
      // 何もしない
    }
  }
}
