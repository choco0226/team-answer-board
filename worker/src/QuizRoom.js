import { QuizApi } from '../../core/api/QuizApi.js';
import { AnswerKeyCsvReader } from '../../core/answerKey/AnswerKeyCsvReader.js';
import { AnswerKeyStore } from '../../core/answerKey/AnswerKeyStore.js';
import { LIMITS } from '../../core/config/limits.js';
import { CsvParser } from '../../core/csv/CsvParser.js';
import { AccessPolicy } from '../../core/security/AccessPolicy.js';
import { generateJoinCode } from '../../core/security/generateJoinCode.js';
import { JoinPolicy } from '../../core/security/JoinPolicy.js';
import { RateLimiter } from '../../core/security/RateLimiter.js';
import { SECURITY_HEADERS } from '../../core/security/securityHeaders.js';
import { AnswerJudge } from '../../core/services/AnswerJudge.js';
import { AnswerRound } from '../../core/services/AnswerRound.js';
import { AnswerTally } from '../../core/services/AnswerTally.js';
import { BoardSnapshotBuilder } from '../../core/services/BoardSnapshotBuilder.js';
import { JudgeReporter } from '../../core/services/JudgeReporter.js';
import { JudgeSnapshotBuilder } from '../../core/services/JudgeSnapshotBuilder.js';
import { RoundPublisher } from '../../core/services/RoundPublisher.js';
import { ScoreBook } from '../../core/services/ScoreBook.js';
import { ScoringRule } from '../../core/services/ScoringRule.js';
import { SubmissionStore } from '../../core/services/SubmissionStore.js';
import { TeamRegistry } from '../../core/services/TeamRegistry.js';
import { BundledAnswerKeyLoader } from './answerKeySource.js';
import { RoomPersistence } from './RoomPersistence.js';
import { WorkerStreamHub } from './WorkerStreamHub.js';

const MAX_BODY_CHARS = 10000;

function randomUint32() {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/**
 * クイズの「部屋」(Durable Object)。この部屋が1つだけ常駐して、全員の回答・得点などをまとめて持つ。
 *  - 全員のリクエストが、この1つの部屋に集まるので、メモリ上の状態(ローカル版と同じ作り)で矛盾なく動く
 *  - 状態は、変わるたびに Durable Object のストレージに保存し、再起動しても続きから再開できる
 * API の中身は QuizApi に任せ、ここでは Workers との橋渡し(リクエストの読み取り・SSEの接続・保存)をする。
 */
export class QuizRoom {
  #api;
  #round;
  #joinPolicy;
  #persistence;
  #hubs;

  /**
   * @param ctx Durable Object の状態(ストレージなど)
   * @param env 設定(HOST_KEY / JUDGE_KEY / JOIN_CODE は、Cloudflare の secret として登録する)
   */
  constructor(ctx, env) {
    this.#persistence = new RoomPersistence({ storage: ctx.storage });
    this.#hubs = {
      client: new WorkerStreamHub(),
      host: new WorkerStreamHub(),
      judge: new WorkerStreamHub(),
    };
    for (const hub of Object.values(this.#hubs)) {
      hub.startHeartbeat();
    }

    this.#joinPolicy = new JoinPolicy({
      code: env.JOIN_CODE || '',
      generate: () => generateJoinCode(randomUint32),
    });
    this.#round = this.#createRound();
    new RoundPublisher({
      round: this.#round,
      clientHub: this.#hubs.client,
      hostHub: this.#hubs.host,
      judgeHub: this.#hubs.judge,
    }).start();
    new JudgeReporter({ round: this.#round }).start();

    this.#api = new QuizApi({
      round: this.#round,
      // 公開版には「サーバーのPC自身」は無い。ホストも判定担当も、合言葉が要る
      access: new AccessPolicy({ hostKey: env.HOST_KEY || '', judgeKey: env.JUDGE_KEY || '', allowLocal: false }),
      limits: LIMITS,
      rateLimiter: new RateLimiter(),
      joinPolicy: this.#joinPolicy,
      describeJoin: (request) => [request.origin],
    });

    if (!env.HOST_KEY || !env.JUDGE_KEY) {
      console.warn('HOST_KEY / JUDGE_KEY が未設定です。未設定の権限は、誰にも与えません(wrangler secret put で登録してください)');
    }

    // 起動直後に、保存した状態を読み込む(読み込みが終わるまで、リクエストは待たされる)
    ctx.blockConcurrencyWhile(() => this.#restore());
  }

  async fetch(request) {
    const url = new URL(request.url);

    const parsed = await this.#readBody(request);
    if (parsed.error !== null) {
      return this.#json(parsed.error.status, { error: parsed.error.message });
    }

    const result = this.#api.handle({
      method: request.method,
      path: url.pathname,
      header: (name) => request.headers.get(name) ?? undefined,
      body: parsed.body,
      origin: url.origin,
      // Cloudflare が付ける、接続元のアドレス(利用者が書き換えることはできない)
      clientId: request.headers.get('cf-connecting-ip') || 'unknown',
      isLocal: false,
    });

    if (result.stream) {
      const { channel, event, data } = result.stream;
      return this.#withSecurityHeaders(this.#hubs[channel].connect({ event, data }));
    }

    // 状態を変える操作(POST)のあとは、保存してから返す(保存できなければ、成功と答えない)
    if (request.method === 'POST') {
      await this.#persist();
    }
    return this.#json(result.status, result.body);
  }

  #createRound() {
    const keyStore = new AnswerKeyStore({
      loader: new BundledAnswerKeyLoader(),
      reader: new AnswerKeyCsvReader({ parser: new CsvParser() }),
    });
    keyStore.reload();

    return new AnswerRound({
      registry: new TeamRegistry({
        maxTeams: LIMITS.teamsMax,
        maxDevices: LIMITS.devicesMax,
        generateToken: () => crypto.randomUUID(),
      }),
      submissions: new SubmissionStore(),
      judge: new AnswerJudge(),
      tally: new AnswerTally(),
      scoringRule: new ScoringRule(),
      scoreBook: new ScoreBook(),
      keyStore,
      boardSnapshots: new BoardSnapshotBuilder(),
      judgeSnapshots: new JudgeSnapshotBuilder(),
      maxAnswersPerTeam: LIMITS.answersPerTeamMax,
    });
  }

  async #restore() {
    try {
      const saved = await this.#persistence.load();
      if (saved === null) {
        return;
      }
      this.#round.importState(saved.round);
      this.#joinPolicy.importState(saved.join);
    } catch (error) {
      // 保存データが壊れていても、最初の状態から動かす(部屋が動かなくなるよりよい)
      console.error('保存した状態を読み込めませんでした。最初の状態から始めます', error);
    }
  }

  async #persist() {
    await this.#persistence.save({
      round: this.#round.exportState(),
      join: this.#joinPolicy.exportState(),
    });
  }

  // POST の本文(JSON)を読む。大きすぎるものや、JSONでないものはエラーにする
  async #readBody(request) {
    if (request.method !== 'POST') {
      return { body: null, error: null };
    }

    const text = await request.text();
    if (text.length > MAX_BODY_CHARS) {
      return { body: null, error: { status: 413, message: '送信内容が大きすぎます' } };
    }
    if (text === '') {
      return { body: null, error: null };
    }
    try {
      return { body: JSON.parse(text), error: null };
    } catch {
      return { body: null, error: { status: 400, message: '送信内容が正しくありません' } };
    }
  }

  #json(status, body) {
    return this.#withSecurityHeaders(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
      }),
    );
  }

  #withSecurityHeaders(response) {
    for (const [name, value] of Object.entries(SECURITY_HEADERS)) {
      response.headers.set(name, value);
    }
    return response;
  }
}
