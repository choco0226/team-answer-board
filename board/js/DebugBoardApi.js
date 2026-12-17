import { PHASE } from './phases.js';

const QUESTIONS = [
  'ゲームのジャンルをできるだけ答えろ',
  '日本の都道府県をできるだけ答えろ',
  '動物の名前をできるだけ答えろ',
];

const ANSWER_POOL = [
  'アクション', 'シューティング', 'RPG', 'アドベンチャー', 'シミュレーション',
  'ストラテジー', 'パズル', 'レース', 'リズム', 'ホラー',
  'テーブル', 'パーティー', 'スポーツ', '格闘', '育成',
  '対戦', 'ローグライク', 'サンドボックス', 'オープンワールド', 'カードゲーム',
];
const LONG_ANSWER = 'とてもながい回答のテストとてもながい回答のテストとてもながい回答のテスト';
const LONG_TEAM_NAME = 'ながいチーム名のテストですながいチーム名のテスト';

const LIMITS = Object.freeze({ teams: 30, answers: 50, pending: 20 });

// 同じ種(seed)なら、同じ数列を返す乱数(リロードしても同じデータになる)
function createRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * デバッグ用の、BoardApi の代わり。サーバーとは通信せず、仮のデータで進行する。
 * 回答の判定(チェック)が終わった状態のデータを作り、受付中 → 表示 → 得点 → 次の問題 を一通り確認できる。
 * 「判定待ち」を1件以上にすると、「採点中」の画面も確認できる(0件なら、すぐに「採点完了」)。
 *
 * BoardApi と同じ形(subscribe / fetchJoinInfo / reveal / hide / next / start / wipe)で呼べる。
 * 大画面の URL の末尾に「?debug」を付けると使われる(例: /board/?debug&teams=12&answers=8&pending=3)。
 */
export class DebugBoardApi {
  static DEFAULTS = Object.freeze({ teams: 8, answers: 10, pending: 0 });

  #config;
  #seed = 1;
  #phase = PHASE.COLLECTING;
  #round = 1;
  #completedRound = 0;
  #teams = [];
  #pending = 0;
  #scores = new Map(); // 問題番号 → (チームID → その問題の得点)
  #boardListener = null;
  #changeListeners = [];

  /** URLの ?teams=&answers=&pending= から、最初の設定を読む */
  static optionsFromQuery(search) {
    const params = new URLSearchParams(search);
    const read = (name, fallback, max) => {
      const value = Number.parseInt(params.get(name), 10);
      if (!Number.isFinite(value)) {
        return fallback;
      }
      return Math.min(max, Math.max(0, value));
    };
    return {
      teams: read('teams', DebugBoardApi.DEFAULTS.teams, LIMITS.teams),
      answers: read('answers', DebugBoardApi.DEFAULTS.answers, LIMITS.answers),
      pending: read('pending', DebugBoardApi.DEFAULTS.pending, LIMITS.pending),
    };
  }

  /** @param options teams(チーム数), answers(1チームの回答数の最大), pending(判定待ちの件数) */
  constructor(options = DebugBoardApi.DEFAULTS) {
    this.#config = { ...DebugBoardApi.DEFAULTS, ...options };
    this.#reset();
  }

  get config() {
    return { ...this.#config };
  }

  get pendingCount() {
    return this.#pending;
  }

  /** データが変わったとき(設定・進行・判定待ちの変化)に呼ばれる関数を登録する */
  onChange(listener) {
    this.#changeListeners.push(listener);
  }

  /** 設定を変えて、データを作り直す(第1問の受付中に戻る) */
  configure(partial) {
    for (const [name, max] of Object.entries(LIMITS)) {
      if (partial[name] !== undefined) {
        const value = Number.parseInt(partial[name], 10);
        this.#config[name] = Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : this.#config[name];
      }
    }
    this.#reset();
    this.#emit();
  }

  /** 別のデータに作り直す(第1問の受付中に戻る) */
  shuffle() {
    this.#seed += 1;
    this.#reset();
    this.#emit();
  }

  /** 判定待ちを1件、判定したことにする(判定担当の操作の代わり) */
  resolveOnePending() {
    if (this.#pending > 0) {
      this.#pending -= 1;
      this.#emit();
    }
  }

  // ---------- BoardApi と同じ形 ----------

  subscribe({ onBoard, onConnectionChange }) {
    this.#boardListener = onBoard;
    onConnectionChange(true);
    this.#emit();
    return { close() {} };
  }

  /** 参加方法の表示の見た目を確認するための、仮のURLとコード */
  async fetchJoinInfo() {
    return { urls: ['http://192.168.0.10:3000'], code: '123456' };
  }

  async reveal() {
    if (this.#phase === PHASE.COLLECTING) {
      this.#phase = PHASE.GRADING;
      this.#emit();
      return;
    }
    if (this.#phase !== PHASE.GRADING) {
      return;
    }
    this.#scores.set(
      this.#round,
      new Map(this.#teams.map((team) => [team.id, team.answers.length])),
    );
    this.#phase = PHASE.REVEALED;
    this.#emit();
  }

  async hide() {
    if (this.#phase !== PHASE.REVEALED && this.#phase !== PHASE.GRADING) {
      return;
    }
    if (this.#phase === PHASE.REVEALED) {
      this.#scores.delete(this.#round);
    }
    this.#phase = PHASE.COLLECTING;
    this.#emit();
  }

  async next() {
    if (this.#phase === PHASE.STANDINGS) {
      return;
    }
    this.#completedRound = this.#round;
    this.#phase = PHASE.STANDINGS;
    this.#emit();
  }

  async start() {
    if (this.#phase !== PHASE.STANDINGS) {
      return;
    }
    this.#round += 1;
    this.#fillAnswers();
    this.#pending = this.#config.pending;
    this.#phase = PHASE.COLLECTING;
    this.#emit();
  }

  async wipe() {
    this.#reset();
    this.#emit();
  }

  // ---------- データの作成 ----------

  #reset() {
    this.#phase = PHASE.COLLECTING;
    this.#round = 1;
    this.#completedRound = 0;
    this.#scores.clear();
    this.#teams = Array.from({ length: this.#config.teams }, (_, index) => ({
      id: `debug-${index}`,
      name: this.#teamName(index),
      answers: [],
    }));
    this.#fillAnswers();
    this.#pending = this.#config.pending;
  }

  #teamName(index) {
    if (index === 2 && this.#config.teams >= 5) {
      return LONG_TEAM_NAME; // 長い名前の見え方を確認する
    }
    const letter = String.fromCharCode(65 + (index % 26));
    const suffix = index >= 26 ? String(Math.floor(index / 26) + 1) : '';
    return `${letter}${suffix}チーム`;
  }

  // いまの問題の、チームごとの回答(判定が終わって、正解と数えるもの)を作る
  #fillAnswers() {
    const random = createRandom(this.#seed * 1000 + this.#round * 7919);
    const max = this.#config.answers;
    const counts = this.#teams.map(() => Math.round(random() * max));

    // 同数で最後まで残るチームが2つ出る場合(黄色が2チーム)と、回答が1つも無いチームの見え方も確認できるようにする
    if (max > 0 && counts.length >= 2) {
      counts[0] = max;
      counts[counts.length - 1] = max;
    }
    if (max > 0 && counts.length >= 4) {
      counts[1] = 0;
    }

    this.#teams.forEach((team, index) => {
      team.answers = this.#pickAnswers(counts[index], random);
      if (index === 0 && team.answers.length >= 4) {
        team.answers[3] = LONG_ANSWER; // 長い回答の見え方を確認する
      }
    });
  }

  #pickAnswers(count, random) {
    const pool = [...ANSWER_POOL].sort(() => random() - 0.5);
    const answers = [];
    for (let index = 0; index < count; index += 1) {
      answers.push(pool[index] ?? `ジャンル${index + 1}`);
    }
    return answers;
  }

  // ---------- 配信する内容(本物の BoardSnapshotBuilder と同じ形) ----------

  #emit() {
    const snapshot = this.#snapshot();
    if (this.#boardListener !== null) {
      this.#boardListener(snapshot);
    }
    for (const listener of this.#changeListeners) {
      listener(snapshot);
    }
  }

  #snapshot() {
    const answerTotal = this.#teams.reduce((sum, team) => sum + team.answers.length, 0) + this.#pending;
    return {
      phase: this.#phase,
      round: this.#round,
      teamCount: this.#teams.length,
      answerCount: answerTotal,
      pendingCount: this.#pending,
      answerKey: 'ready',
      question: { number: this.#round, title: QUESTIONS[(this.#round - 1) % QUESTIONS.length] },
      entries: this.#entries(),
      standings: this.#phase === PHASE.STANDINGS ? this.#standings() : null,
      throughRound: this.#completedRound,
      isFinal: this.#phase === PHASE.STANDINGS && this.#completedRound === QUESTIONS.length,
    };
  }

  #entries() {
    if (this.#phase === PHASE.REVEALED) {
      return this.#teams.map((team) => ({ id: team.id, teamName: team.name, answers: [...team.answers] }));
    }
    return this.#teams.map((team, index) => ({
      id: team.id,
      teamName: team.name,
      answered: team.answers.length > 0 || index < this.#pending,
    }));
  }

  // 累計の多い順(同点は同じ順位)
  #standings() {
    const pointsIn = (round, teamId) => this.#scores.get(round)?.get(teamId) ?? 0;
    const rows = this.#teams.map((team) => {
      let total = 0;
      for (const round of this.#scores.keys()) {
        total += pointsIn(round, team.id);
      }
      return { id: team.id, teamName: team.name, total, gained: pointsIn(this.#completedRound, team.id) };
    });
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
}
