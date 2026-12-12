import { DECIDE_STATUS, SUBMIT_STATUS } from '../services/AnswerRound.js';
import { REGISTER_STATUS } from '../services/TeamRegistry.js';
import { VERDICT } from '../services/verdicts.js';
import {
  validateAnswerText,
  validateDecision,
  validateRegistration,
} from '../validation/answerValidator.js';

const ACCESS = Object.freeze({ PUBLIC: 'public', HOST: 'host', JUDGE: 'judge' });
const VERDICTS = Object.values(VERDICT);
const TOKEN_HEADER = 'x-team-token';

// 回数の上限(でたらめな操作や、総当たりを止めるため)
const RATE_LIMITS = Object.freeze({
  answer: { limit: 60, windowMs: 60 * 1000 }, // 端末ごとに、1分あたり
  register: { limit: 150, windowMs: 10 * 60 * 1000 }, // 接続元ごとに、10分あたり(大学など、同じ接続元から大勢が登録する場合も通る数)
  joinFail: { limit: 60, windowMs: 10 * 60 * 1000 }, // 参加コードの間違い
  authFail: { limit: 120, windowMs: 60 * 1000 }, // 合言葉の間違い・権限の無い操作
});

const DECIDE_ERRORS = {
  [DECIDE_STATUS.NOT_FOUND]: { status: 404, message: 'その回答は見つかりません(画面を更新してください)' },
  [DECIDE_STATUS.LOCKED]: { status: 409, message: '正解リストと一致した回答は、判定を変えられません' },
  [DECIDE_STATUS.CLOSED]: { status: 409, message: '次の問題の準備中のため、いまは判定できません' },
};

function reply(status, body) {
  return { status, body };
}

/**
 * アプリのAPI全体(登録・回答・進行の操作・判定)を、フレームワークに依存せずに処理する。
 * Express(ローカル版)と Cloudflare Workers(公開版)の両方が、このクラスを呼び出す。
 * 返すのは次のどちらか。
 *   { status, body }                         … JSONで返す内容
 *   { stream: { channel, event, data } }     … SSEをつなぐ(channel は client / host / judge)
 *
 * 権限の確認(ホスト・判定担当)、回数の制限、参加コードの確認は、すべてここで行う。
 */
export class QuizApi {
  #round;
  #access;
  #limits;
  #rateLimiter;
  #joinPolicy;
  #describeJoin;
  #routes;

  /**
   * @param parts round(AnswerRound), access(AccessPolicy), limits(文字数などの上限),
   *              rateLimiter(RateLimiter), joinPolicy(JoinPolicy),
   *              describeJoin(request → 参加用のURLの一覧)
   */
  constructor({ round, access, limits, rateLimiter, joinPolicy, describeJoin }) {
    this.#round = round;
    this.#access = access;
    this.#limits = limits;
    this.#rateLimiter = rateLimiter;
    this.#joinPolicy = joinPolicy;
    this.#describeJoin = describeJoin;

    this.#routes = new Map([
      ['GET /api/config', this.#route(ACCESS.PUBLIC, () => this.#config())],
      ['POST /api/register', this.#route(ACCESS.PUBLIC, (request) => this.#register(request))],
      ['GET /api/me', this.#route(ACCESS.PUBLIC, (request) => this.#me(request))],
      ['POST /api/answers', this.#route(ACCESS.PUBLIC, (request) => this.#submitAnswer(request))],
      ['GET /api/answers/mine', this.#route(ACCESS.PUBLIC, (request) => this.#myAnswers(request))],
      ['GET /api/stream', this.#route(ACCESS.PUBLIC, () => this.#clientStream())],

      ['GET /api/host/stream', this.#route(ACCESS.HOST, () => this.#hostStream())],
      ['GET /api/host/join-info', this.#route(ACCESS.HOST, (request) => this.#joinInfo(request))],
      ['POST /api/host/reveal', this.#route(ACCESS.HOST, () => this.#command(() => this.#round.reveal()))],
      ['POST /api/host/hide', this.#route(ACCESS.HOST, () => this.#command(() => this.#round.hide()))],
      ['POST /api/host/next', this.#route(ACCESS.HOST, () => this.#command(() => this.#round.next()))],
      ['POST /api/host/start', this.#route(ACCESS.HOST, () => this.#command(() => this.#round.startNext()))],
      ['POST /api/host/wipe', this.#route(ACCESS.HOST, () => this.#wipe())],

      ['GET /api/judge/check', this.#route(ACCESS.JUDGE, () => reply(200, { ok: true }))],
      ['GET /api/judge/stream', this.#route(ACCESS.JUDGE, () => this.#judgeStream())],
      ['POST /api/judge/decisions', this.#route(ACCESS.JUDGE, (request) => this.#decide(request))],
    ]);
  }

  /**
   * @param request { method, path, header(name), body, origin, clientId, isLocal }
   *   header(name): ヘッダの値(小文字の名前で呼ぶ)/ origin: このリクエストが届いたサイトのURL(https://…)/
   *   clientId: 接続元(回数制限の単位)/
   *   isLocal: サーバーを動かしているPC自身からのリクエストか(ローカル版だけ true になりうる)
   */
  handle(request) {
    const route = this.#routes.get(`${request.method} ${request.path}`);
    if (route === undefined) {
      return reply(404, { error: '見つかりません' });
    }

    const denied = this.#authorize(route.access, request);
    if (denied !== null) {
      return denied;
    }
    return route.handle(request);
  }

  #route(access, handle) {
    return { access, handle };
  }

  // ホスト・判定担当の操作は、権限のある端末だけが通れる。権限の無い試行は回数を数え、多すぎれば止める
  #authorize(access, request) {
    if (access === ACCESS.PUBLIC) {
      return null;
    }

    let allowed = this.#access.canHost(request);
    if (access === ACCESS.JUDGE) {
      allowed = this.#access.canJudge(request);
    }
    if (allowed) {
      return null;
    }

    if (!this.#rateLimiter.hit('authFail', request.clientId, RATE_LIMITS.authFail)) {
      return reply(429, { error: '試行が多すぎます。しばらく待ってから、もう一度お試しください' });
    }
    return reply(403, { error: 'この操作には、合言葉(key)が必要です' });
  }

  // ---------- 参加者(スマホ) ----------

  #config() {
    return reply(200, { joinCodeRequired: this.#joinPolicy.isRequired() });
  }

  // 端末をチームに登録する。登録できるのは、1つの端末につき1回だけ
  #register(request) {
    const existing = this.#round.findTeam(request.header(TOKEN_HEADER));
    if (existing) {
      return reply(409, {
        error: `この端末は、すでに「${existing.name}」として登録されています`,
        teamName: existing.name,
      });
    }
    if (!this.#rateLimiter.hit('register', request.clientId, RATE_LIMITS.register)) {
      return reply(429, { error: '登録の操作が多すぎます。しばらく待ってから、もう一度お試しください' });
    }

    const { value, error } = validateRegistration(request.body, this.#limits);
    if (error) {
      return reply(400, { error });
    }

    const joinError = this.#checkJoinCode(value.joinCode, request);
    if (joinError !== null) {
      return joinError;
    }

    const result = this.#round.registerTeam(value.teamName);
    if (result.status === REGISTER_STATUS.LIMIT) {
      return reply(409, { error: `参加できるチームは${this.#limits.teamsMax}までです` });
    }
    if (result.status === REGISTER_STATUS.DEVICE_LIMIT) {
      return reply(409, { error: `登録できる端末は${this.#limits.devicesMax}台までです` });
    }
    return reply(201, { token: result.token, teamName: result.team.name, status: result.status });
  }

  // 参加コードが必要なとき、合っているか確認する。間違いが続くときは止める
  #checkJoinCode(joinCode, request) {
    if (this.#joinPolicy.matches(joinCode)) {
      return null;
    }
    if (!this.#rateLimiter.hit('joinFail', request.clientId, RATE_LIMITS.joinFail)) {
      return reply(429, { error: 'コードの入力が多すぎます。しばらく待ってから、もう一度お試しください' });
    }
    return reply(403, { error: '参加コードが違います。大画面に出ているコードを入力してください', code: 'bad-join-code' });
  }

  // この端末が登録されているチーム(画面を開き直したときの確認用)
  #me(request) {
    const team = this.#round.findTeam(request.header(TOKEN_HEADER));
    if (!team) {
      return reply(401, { error: 'この端末はまだ登録されていません', code: 'unregistered' });
    }
    return reply(200, { teamName: team.name });
  }

  // 回答を1つ追加する。送るたびに、そのチームの回答が1つずつ積み上がる
  #submitAnswer(request) {
    const token = request.header(TOKEN_HEADER);
    if (this.#round.findTeam(token) === null) {
      return reply(401, {
        error: 'チームが登録されていません。もう一度、チーム名を登録してください',
        code: 'unregistered',
      });
    }
    if (!this.#rateLimiter.hit('answer', token, RATE_LIMITS.answer)) {
      return reply(429, { error: '送信が多すぎます。少し待ってから送ってください' });
    }

    const { value, error } = validateAnswerText(request.body, this.#limits);
    if (error) {
      return reply(400, { error });
    }

    const result = this.#round.submit(token, value.answer);
    if (result.status === SUBMIT_STATUS.CLOSED) {
      return reply(409, { error: '回答の受付は終了しました' });
    }
    if (result.status === SUBMIT_STATUS.LIMIT) {
      return reply(409, { error: `1チームが送れる回答は${this.#limits.answersPerTeamMax}個までです` });
    }

    let httpStatus = 200; // duplicate: 追加はしていない
    if (result.status === SUBMIT_STATUS.ADDED) {
      httpStatus = 201;
    }
    return reply(httpStatus, { status: result.status, teamName: result.teamName, count: result.count });
  }

  // このチームが、いまの問題で送った回答の一覧(送った順)。他のチームの回答や、判定は含めない
  #myAnswers(request) {
    const answers = this.#round.answersOf(request.header(TOKEN_HEADER));
    if (answers === null) {
      return reply(401, { error: 'この端末はまだ登録されていません', code: 'unregistered' });
    }
    return reply(200, { answers });
  }

  // 受付中/締め切り/問題の合間の状態だけを配信する(回答も判定も含めない)
  #clientStream() {
    return this.#stream('client', 'phase', this.#round.clientSnapshot());
  }

  // ---------- ホスト ----------

  #hostStream() {
    return this.#stream('host', 'board', this.#round.boardSnapshot());
  }

  #command(action) {
    action();
    return reply(200, this.#round.clientSnapshot());
  }

  // すべてを最初の状態に戻す。自動で作った参加コードも作り直す(リハーサルの参加者が、本番に入れないように)
  #wipe() {
    this.#round.wipe();
    this.#joinPolicy.regenerate();
    return reply(200, { ok: true });
  }

  // 参加者に案内する、URLと参加コード
  #joinInfo(request) {
    return reply(200, { urls: this.#describeJoin(request), code: this.#joinPolicy.current() });
  }

  // ---------- 判定担当 ----------

  #judgeStream() {
    return this.#stream('judge', 'judge', this.#round.judgeSnapshot());
  }

  // 回答の正誤を決める(verdict: correct / incorrect。pending で判定待ちに戻す)
  #decide(request) {
    const { value, error } = validateDecision(request.body, VERDICTS);
    if (error) {
      return reply(400, { error });
    }

    const status = this.#round.decide(value.id, value.verdict);
    if (status !== DECIDE_STATUS.OK) {
      const failure = DECIDE_ERRORS[status];
      return reply(failure.status, { error: failure.message });
    }
    return reply(200, { ok: true });
  }

  #stream(channel, event, data) {
    return { stream: { channel, event, data } };
  }
}
