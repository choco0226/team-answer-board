import { toMatchKey } from '../utils/matchKey.js';

export const REGISTER_STATUS = Object.freeze({
  REGISTERED: 'registered', // 新しいチームを作って登録した
  JOINED: 'joined', // すでにあるチームに、この端末が加わった
  LIMIT: 'limit', // チーム数の上限に達している
  DEVICE_LIMIT: 'device-limit', // 登録できる端末数の上限に達している
});

/**
 * チームと、端末(トークン)の対応を保持する。
 *  - 端末は、いちど登録したチームとしてしか回答を送れない(トークンがチームに結びつく)
 *  - 同じチーム名(表記ゆれを除く)で登録すると、同じチームに加わる(1チームで複数の端末を使える)
 * チームの登録は、問題が変わっても残る。
 * チーム数・端末数には上限がある(でたらめな登録で、メモリや画面を埋められないため)。
 */
export class TeamRegistry {
  #teams = new Map(); // チームID → { id, name }
  #teamIdByToken = new Map(); // 端末のトークン → チームID
  #maxTeams;
  #maxDevices;
  #generateToken;

  /**
   * @param options maxTeams, maxDevices,
   *                generateToken(推測できないトークンを作る関数。暗号用の乱数で作ること)
   */
  constructor({ maxTeams, maxDevices, generateToken }) {
    this.#maxTeams = maxTeams;
    this.#maxDevices = maxDevices;
    this.#generateToken = generateToken;
  }

  /**
   * 端末をチームに登録して、その端末専用のトークンを発行する。
   * @returns {{ status: string, token?: string, team?: { id: string, name: string } }}
   */
  register(teamName) {
    if (this.#teamIdByToken.size >= this.#maxDevices) {
      return { status: REGISTER_STATUS.DEVICE_LIMIT };
    }

    const id = toMatchKey(teamName);
    let team = this.#teams.get(id);
    let status = REGISTER_STATUS.JOINED;

    if (!team) {
      if (this.#teams.size >= this.#maxTeams) {
        return { status: REGISTER_STATUS.LIMIT };
      }
      // 表示名は、最初に登録された表記を使い続ける
      team = { id, name: teamName };
      this.#teams.set(id, team);
      status = REGISTER_STATUS.REGISTERED;
    }

    const token = this.#generateToken();
    this.#teamIdByToken.set(token, id);
    return { status, token, team: { ...team } };
  }

  /** トークンに結びついたチーム。登録されていなければ null */
  findByToken(token) {
    if (typeof token !== 'string') {
      return null;
    }
    const teamId = this.#teamIdByToken.get(token);
    if (teamId === undefined) {
      return null;
    }
    return { ...this.#teams.get(teamId) };
  }

  /** 登録された順のチーム一覧 */
  list() {
    return [...this.#teams.values()].map((team) => ({ ...team }));
  }

  /** すべての登録を消す(発行済みのトークンも無効になる) */
  clear() {
    this.#teams.clear();
    this.#teamIdByToken.clear();
  }

  /** 保存用 */
  exportState() {
    return {
      teams: this.list(),
      tokens: [...this.#teamIdByToken.entries()],
    };
  }

  /** 保存した内容から復元する(内容が正しくなければ Error) */
  importState(state) {
    const teams = state?.teams;
    const tokens = state?.tokens;
    if (!Array.isArray(teams) || !Array.isArray(tokens)) {
      throw new Error('チームの保存データが正しくありません');
    }

    this.clear();
    for (const team of teams) {
      this.#teams.set(team.id, { id: team.id, name: team.name });
    }
    for (const [token, teamId] of tokens) {
      if (this.#teams.has(teamId)) {
        this.#teamIdByToken.set(token, teamId);
      }
    }
  }
}
