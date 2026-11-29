import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { QuizApi } from '../core/api/QuizApi.js';
import { AnswerKeyCsvReader } from '../core/answerKey/AnswerKeyCsvReader.js';
import { AnswerKeyStore, KEY_STATUS } from '../core/answerKey/AnswerKeyStore.js';
import { CsvParser } from '../core/csv/CsvParser.js';
import { TextFileDecoder } from '../core/csv/TextFileDecoder.js';
import { AccessPolicy } from '../core/security/AccessPolicy.js';
import { JoinPolicy } from '../core/security/JoinPolicy.js';
import { RateLimiter } from '../core/security/RateLimiter.js';
import { AnswerJudge } from '../core/services/AnswerJudge.js';
import { AnswerRound } from '../core/services/AnswerRound.js';
import { AnswerTally } from '../core/services/AnswerTally.js';
import { BoardSnapshotBuilder } from '../core/services/BoardSnapshotBuilder.js';
import { JudgeReporter } from '../core/services/JudgeReporter.js';
import { JudgeSnapshotBuilder } from '../core/services/JudgeSnapshotBuilder.js';
import { RoundPublisher } from '../core/services/RoundPublisher.js';
import { ScoreBook } from '../core/services/ScoreBook.js';
import { ScoringRule } from '../core/services/ScoringRule.js';
import { SubmissionStore } from '../core/services/SubmissionStore.js';
import { TeamRegistry } from '../core/services/TeamRegistry.js';
import { FileAnswerKeyLoader } from './answerKey/FileAnswerKeyLoader.js';
import { config } from './config.js';
import { createApp } from './createApp.js';
import { SseHub } from './services/SseHub.js';
import { getLanAddresses } from './utils/networkAddresses.js';

// 正解リスト(CSV)
const keyStore = new AnswerKeyStore({
  loader: new FileAnswerKeyLoader({ filePath: config.answerKeyPath, decoder: new TextFileDecoder() }),
  reader: new AnswerKeyCsvReader({ parser: new CsvParser() }),
});
const keyLoad = keyStore.reload();

const round = new AnswerRound({
  registry: new TeamRegistry({
    maxTeams: config.limits.teamsMax,
    maxDevices: config.limits.devicesMax,
    generateToken: randomUUID,
  }),
  submissions: new SubmissionStore(),
  judge: new AnswerJudge(),
  tally: new AnswerTally(),
  scoringRule: new ScoringRule(),
  scoreBook: new ScoreBook(),
  keyStore,
  boardSnapshots: new BoardSnapshotBuilder(),
  judgeSnapshots: new JudgeSnapshotBuilder(),
  maxAnswersPerTeam: config.limits.answersPerTeamMax,
});

// スマホ向け(状態のみ)・ホスト画面向け(回答や得点を含む)・判定用端末向け(判定待ちを含む)で配信先を分ける
const hubs = { client: new SseHub(), host: new SseHub(), judge: new SseHub() };
for (const hub of Object.values(hubs)) {
  hub.startHeartbeat();
}

new RoundPublisher({ round, clientHub: hubs.client, hostHub: hubs.host, judgeHub: hubs.judge }).start();
new JudgeReporter({ round }).start();

// 参加者に案内するURL(同じネットワークのスマホから開くための、このPCのアドレス)
function joinUrls() {
  const addresses = getLanAddresses();
  if (addresses.length === 0) {
    return [`http://localhost:${config.port}`];
  }
  return addresses.map((address) => `http://${address}:${config.port}`);
}

const api = new QuizApi({
  round,
  // ローカル版では、サーバーのPC自身は合言葉なしで操作できる(他の端末は、合言葉が要る)
  access: new AccessPolicy({ hostKey: config.hostKey, judgeKey: config.judgeKey, allowLocal: true }),
  limits: config.limits,
  rateLimiter: new RateLimiter(),
  joinPolicy: new JoinPolicy({ code: config.joinCode }),
  describeJoin: joinUrls,
});

const app = createApp({ api, hubs });

// カレントディレクトリの中にあるファイルは、相対パスで見やすく表示する
function shortenPath(filePath) {
  const relative = path.relative(process.cwd(), filePath);
  if (relative === '' || relative.startsWith('..')) {
    return filePath;
  }
  return relative;
}

function describeKeyLoad() {
  const shownPath = shortenPath(config.answerKeyPath);
  if (keyLoad.status === KEY_STATUS.LOADED) {
    const key = keyStore.current;
    return `${shownPath}(${key.questionCount}問・正解${key.answerTotal}個)`;
  }
  if (keyLoad.status === KEY_STATUS.MISSING) {
    return `${shownPath} が見つかりません(送られた回答をすべて正解として数えます)`;
  }
  return `${shownPath} を読めませんでした: ${keyLoad.error}`;
}

app.listen(config.port, '0.0.0.0', () => {
  console.log('チーム回答ボードを起動しました');
  console.log(`  ホスト画面(このPCで開く): http://localhost:${config.port}/board/`);
  for (const address of getLanAddresses()) {
    // 合言葉は、URLの「#」より後ろに入れる(サーバーには送られず、アクセスの記録にも残らない)
    console.log(`  参加者のスマホ用        : http://${address}:${config.port}`);
    console.log(`  判定用の端末            : http://${address}:${config.port}/judge/#key=${config.judgeKey}`);
  }
  console.log(`  正解リスト              : ${describeKeyLoad()}`);
  if (config.joinCode !== '') {
    console.log(`  参加コード              : ${config.joinCode}`);
  }
  if (config.hostKey !== '') {
    console.log('  ※ HOST_KEY が設定されています: 合言葉を知る別の端末からも、ホスト画面を操作できます');
  }
});
