import { EventEmitter } from 'node:events';
import { KEY_STATUS } from '../answerKey/AnswerKeyStore.js';
import { JUDGED_BY, VERDICT } from './verdicts.js';

export const PHASE = Object.freeze({
  COLLECTING: 'collecting', // 回答受付中(回答はまだ見せない)
  GRADING: 'grading', // 採点中(受付は締め切り済み。判定待ちの回答が無くなるまで、判定担当が判定する)
  REVEALED: 'revealed', // 回答を表示中(受付は締め切り)
  STANDINGS: 'standings', // 問題の合間(ここまでの得点を表示。次の問題の開始を待つ)
});

export const SUBMIT_STATUS = Object.freeze({
  ADDED: 'added', // 回答を追加した
  DUPLICATE: 'duplicate', // 同じ回答をそのチームがすでに送っていた
  LIMIT: 'limit', // そのチームが送れる回答数の上限に達している
  CLOSED: 'closed', // 受付が終わっている
  UNREGISTERED: 'unregistered', // この端末は、まだどのチームにも登録されていない
});

export const DECIDE_STATUS = Object.freeze({
  OK: 'ok',
  NOT_FOUND: 'not-found', // その回答は無い(古い画面からの操作など)
  LOCKED: 'locked', // 自動で正解にした回答は、判定を変えられない
  CLOSED: 'closed', // 次の問題の準備中で、いまは判定できない
});

// ホスト画面に伝える、正解リストの状態
export const ANSWER_KEY = Object.freeze({
  NONE: 'none', // 正解リストが無い(すべての回答を正解として数える)
  READY: 'ready', // この問題の正解がある
  MISSING: 'missing', // 正解リストはあるが、この問題の正解が無い(すべての回答を正解として数える)
});

/**
 * クイズの進行(いまが第何問で、受付中か、表示中か、問題の合間か)と、そのルールを持つ。
 *
 *   受付中 → 採点中(採点完了) → 表示中 → 問題の合間(得点の表示) → 次の問題の受付中 → …
 *
 *  - 受付を締め切るとき(reveal)は、必ずいったん「採点中」になる(受付はここで止まる)。
 *    判定待ちが無ければ、画面には「採点完了」と出る。採点中に、もう一度 reveal すると、表示中に進む

 *  - 回答は、送られた時点で正解リストと照らす。当てはまれば自動で正解、
 *    当てはまらなければ「判定待ち」にして、判定担当が人力で正誤を決める
 *  - 表示するときに、正解と判定された回答を集計して、その問題の得点を記録する
 *  - 判定の結果(正解・不正解)は、受付中のスマホには伝えない
 *
 * 状態が変わると、次のイベントを発行する。
 *   'teams'(チーム登録) 'answer'(回答の追加) 'decision'(判定の変更)
 *   'phase'(進行の変化) 'revealed'(表示した) 'keyReload'(正解リストを読み直した)
 *
 * 状態は exportState() で取り出し、importState() で復元できる(再起動しても続けられるよう、保存するため)。
 */
export class AnswerRound extends EventEmitter {
  #registry;
  #submissions;
  #judge;
  #tally;
  #scoringRule;
  #scoreBook;
  #keyStore;
  #boardSnapshots;
  #judgeSnapshots;
  #maxAnswersPerTeam;

  #phase = PHASE.COLLECTING;
  #round = 1;
  #completedRound = 0; // 直前に終わった問題の番号(得点の表示で使う)
  #revealedEntries = null; // 表示中の、チームごとの正解として数えた回答

  constructor({
    registry,
    submissions,
    judge,
    tally,
    scoringRule,
    scoreBook,
    keyStore,
    boardSnapshots,
    judgeSnapshots,
    maxAnswersPerTeam,
  }) {
    super();
    this.#registry = registry;
    this.#submissions = submissions;
    this.#judge = judge;
    this.#tally = tally;
    this.#scoringRule = scoringRule;
    this.#scoreBook = scoreBook;
    this.#keyStore = keyStore;
    this.#boardSnapshots = boardSnapshots;
    this.#judgeSnapshots = judgeSnapshots;
    this.#maxAnswersPerTeam = maxAnswersPerTeam;
  }

  // ---------- チームの登録 ----------

  /** 端末をチームに登録する。結果は TeamRegistry.register() と同じ */
  registerTeam(teamName) {
    const result = this.#registry.register(teamName);
    if (result.token !== undefined) {
      this.emit('teams');
    }
    return result;
  }

  /** 端末のトークンに結びついたチーム。登録されていなければ null */
  findTeam(token) {
    return this.#registry.findByToken(token);
  }

  /**
   * そのチームが、いまの問題で送った回答(送った順)。判定結果は含めない。
   * @returns 回答の文字列の配列。端末が登録されていなければ null
   */
  answersOf(token) {
    const team = this.#registry.findByToken(token);
    if (team === null) {
      return null;
    }
    return this.#submissions
      .list()
      .filter((submission) => submission.teamId === team.id)
      .map((submission) => submission.text);
  }

  // ---------- 回答の受付と判定 ----------

  /**
   * 回答を1つ受け付ける。回答は、端末が登録されたチームの回答として扱う。
   * @returns {{ status: string, teamName?: string, count?: number }}
   */
  submit(token, answer) {
    const team = this.#registry.findByToken(token);
    if (team === null) {
      return { status: SUBMIT_STATUS.UNREGISTERED };
    }
    if (this.#phase !== PHASE.COLLECTING) {
      return { status: SUBMIT_STATUS.CLOSED };
    }

    const count = this.#submissions.countFor(team.id);
    if (this.#submissions.has(team.id, answer)) {
      return { status: SUBMIT_STATUS.DUPLICATE, teamName: team.name, count };
    }
    if (count >= this.#maxAnswersPerTeam) {
      return { status: SUBMIT_STATUS.LIMIT, teamName: team.name, count };
    }

    let judged = this.#judge.judge(answer, this.#currentQuestion());
    // 判定担当がすでに正解にした回答と同じなら、判定待ちにせず正解にする
    const approved = this.#submissions.listSame(answer).some((other) => other.verdict === VERDICT.CORRECT);
    if (judged.verdict === VERDICT.PENDING && approved) {
      judged = { verdict: VERDICT.CORRECT, judgedBy: JUDGED_BY.HUMAN, canonical: null };
    }
    this.#submissions.add({ teamId: team.id, text: answer, ...judged });
    this.emit('answer');
    return { status: SUBMIT_STATUS.ADDED, teamName: team.name, count: count + 1 };
  }

  /**
   * 判定担当が、回答の正誤を決める(または、判定待ちに戻す)。
   * 正解リストと一致して自動で正解になった回答は、変えられない。
   * 正解にすると、同じ回答(表記ゆれを除く)は、どのチームのものも正解になる。
   * 正解にした回答の判定を変えると(取り消しなど)、同じ回答もまとめて変わる。
   */
  decide(submissionId, verdict) {
    if (this.#phase === PHASE.STANDINGS) {
      return DECIDE_STATUS.CLOSED;
    }

    const submission = this.#submissions.find(submissionId);
    if (submission === null) {
      return DECIDE_STATUS.NOT_FOUND;
    }
    if (submission.judgedBy === JUDGED_BY.CSV || submission.judgedBy === JUDGED_BY.NO_KEY) {
      return DECIDE_STATUS.LOCKED;
    }

    let judgedBy = JUDGED_BY.HUMAN;
    if (verdict === VERDICT.PENDING) {
      judgedBy = null;
    }
    if (verdict === VERDICT.CORRECT || submission.verdict === VERDICT.CORRECT) {
      for (const other of this.#submissions.listSame(submission.text)) {
        if (other.id !== submissionId) {
          this.#submissions.setVerdict(other.id, verdict, judgedBy);
        }
      }
    }
    // 操作した回答を最後に書き換える(「判定済み」の一番上に出るように)
    this.#submissions.setVerdict(submissionId, verdict, judgedBy);
    this.emit('decision');
    return DECIDE_STATUS.OK;
  }

  // ---------- 進行の操作(ホスト) ----------

  /**
   * 受付を締め切る / 回答を表示する。
   *   ・受付中 → 表示せず、「採点中」にする(受付はここで止まる。判定待ちが無くても同じ)
   *   ・採点中 → 正解と判定された回答を集計して、その問題の得点を記録し、表示する
   * 採点中に、判定待ちが残ったまま呼ぶと、その回答は数えずに表示する(呼ぶ側が確認する)。
   */
  reveal() {
    if (this.#phase === PHASE.COLLECTING) {
      this.#phase = PHASE.GRADING;
      this.emit('phase');
      return;
    }
    if (this.#phase !== PHASE.GRADING) {
      return;
    }

    const entries = this.#tally.tally(this.#registry.list(), this.#submissions.list());
    this.#revealedEntries = entries;
    this.#scoreBook.record(
      this.#round,
      new Map(entries.map((entry) => [entry.id, this.#scoringRule.pointsFor(entry.answers)])),
    );
    this.#phase = PHASE.REVEALED;

    this.emit('revealed', { round: this.#round, question: this.#currentQuestion() });
    this.emit('phase');
  }

  /** 回答を隠す(採点中なら、採点をやめる)。受付を再開する(送られた回答は残る。表示していたなら、この問題の得点は取り消す) */
  hide() {
    if (this.#phase !== PHASE.REVEALED && this.#phase !== PHASE.GRADING) {
      return;
    }
    if (this.#phase === PHASE.REVEALED) {
      this.#scoreBook.discard(this.#round);
    }
    this.#revealedEntries = null;
    this.#phase = PHASE.COLLECTING;
    this.emit('phase');
  }

  /**
   * この問題を終えて、問題の合間(得点の表示)に進む。
   * 回答を表示していなければ、この問題の得点は入らない。
   */
  next() {
    if (this.#phase === PHASE.STANDINGS) {
      return;
    }
    this.#completedRound = this.#round;
    this.#phase = PHASE.STANDINGS;
    this.emit('phase');
  }

  /** 次の問題を始める。前の問題の回答を消し、正解リストを読み直す */
  startNext() {
    if (this.#phase !== PHASE.STANDINGS) {
      return;
    }
    this.#submissions.clear();
    this.#revealedEntries = null;
    this.#round += 1;
    this.#phase = PHASE.COLLECTING;
    this.emit('keyReload', this.#keyStore.reload());
    this.emit('phase');
  }

  /** すべてを最初の状態に戻す(登録・回答・得点を消し、第1問の受付から始める)。発行済みのトークンも無効になる */
  wipe() {
    this.#registry.clear();
    this.#submissions.clear();
    this.#scoreBook.clear();
    this.#revealedEntries = null;
    this.#round = 1;
    this.#completedRound = 0;
    this.#phase = PHASE.COLLECTING;
    this.emit('keyReload', this.#keyStore.reload());
    this.emit('teams');
    this.emit('phase');
  }

  // ---------- 保存と復元 ----------

  /** 保存用に、状態をそのまま取り出す(中身は単なるデータ) */
  exportState() {
    return {
      version: 1,
      round: this.#round,
      phase: this.#phase,
      completedRound: this.#completedRound,
      registry: this.#registry.exportState(),
      submissions: this.#submissions.exportState(),
      scores: this.#scoreBook.exportState(),
    };
  }

  /** 保存した状態から復元する。内容が正しくなければ Error */
  importState(state) {
    if (state?.version !== 1 || !Object.values(PHASE).includes(state.phase)) {
      throw new Error('保存データの形式が正しくありません');
    }

    this.#registry.importState(state.registry);
    this.#submissions.importState(state.submissions);
    this.#scoreBook.importState(state.scores);
    this.#round = state.round;
    this.#phase = state.phase;
    this.#completedRound = state.completedRound;

    // 表示中だった場合の集計は、回答から作り直せる(得点はすでに保存されている)
    this.#revealedEntries = null;
    if (this.#phase === PHASE.REVEALED) {
      this.#revealedEntries = this.#tally.tally(this.#registry.list(), this.#submissions.list());
    }
  }

  // ---------- 画面に送る内容 ----------

  /** スマホに見せてよい情報(状態だけ。回答も判定も含めない) */
  clientSnapshot() {
    return { phase: this.#phase, round: this.#round };
  }

  boardSnapshot() {
    const teams = this.#registry.list();
    const question = this.#currentQuestion();
    return this.#boardSnapshots.build({
      phase: this.#phase,
      round: this.#round,
      completedRound: this.#completedRound,
      answerKey: this.#answerKeyState(question),
      question,
      teams,
      submissions: this.#submissions.list(),
      revealedEntries: this.#revealedEntries,
      standings: this.#standings(teams),
      isFinal: this.#isFinalStandings(),
    });
  }

  judgeSnapshot() {
    return this.#judgeSnapshots.build({
      phase: this.#phase,
      round: this.#round,
      question: this.#currentQuestion(),
      teams: this.#registry.list(),
      submissions: this.#submissions.list(),
    });
  }

  /** 表示したときのログ用に、チームごとの判定の内訳を返す */
  describeVerdicts() {
    const submissions = this.#submissions.list();
    return this.#registry.list().map((team) => {
      const own = submissions.filter((submission) => submission.teamId === team.id);
      const countOf = (verdict) => own.filter((submission) => submission.verdict === verdict).length;
      return {
        teamName: team.name,
        correct: countOf(VERDICT.CORRECT),
        incorrect: countOf(VERDICT.INCORRECT),
        pending: countOf(VERDICT.PENDING),
      };
    });
  }

  // いまの問題番号に対応する問題。正解リストが無い、または該当する問題が無ければ null
  #currentQuestion() {
    const key = this.#keyStore.current;
    if (key === null) {
      return null;
    }
    return key.find(this.#round);
  }

  #answerKeyState(question) {
    if (this.#keyStore.current === null) {
      return ANSWER_KEY.NONE;
    }
    if (question === null) {
      return ANSWER_KEY.MISSING;
    }
    return ANSWER_KEY.READY;
  }

  // 最終問(正解リストの最後の番号)の得点表示か。正解リストが無ければ false
  #isFinalStandings() {
    return this.#phase === PHASE.STANDINGS && this.#completedRound === this.#keyStore.current?.lastNumber;
  }

  #standings(teams) {
    if (this.#phase !== PHASE.STANDINGS) {
      return null;
    }
    return this.#scoreBook.standings(teams, this.#completedRound);
  }
}

export { KEY_STATUS };
