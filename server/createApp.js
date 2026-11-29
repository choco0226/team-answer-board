import express from 'express';
import { fileURLToPath } from 'node:url';
import { SECURITY_HEADERS } from '../core/security/securityHeaders.js';
import { isServerAddress } from './utils/networkAddresses.js';

const publicDir = fileURLToPath(new URL('../public', import.meta.url)); // スマホ用画面
const boardDir = fileURLToPath(new URL('../board', import.meta.url)); // ホスト(大画面)用
const judgeDir = fileURLToPath(new URL('../judge', import.meta.url)); // 判定用の端末

// プロキシやトンネルを通ったリクエストに付くヘッダ
const FORWARDING_HEADERS = ['x-forwarded-for', 'x-forwarded-host', 'x-real-ip', 'forwarded', 'cf-connecting-ip'];

/**
 * 「サーバーを動かしているPC自身からのリクエスト」か。
 * プロキシやトンネル(ngrok、Cloudflare Tunnel など)を通ってきたものは、
 * 接続元が localhost に見えても、PC自身のものとは扱わない(外から来た人を、PC自身と取り違えないため)。
 */
function isLocalRequest(req) {
  const forwarded = FORWARDING_HEADERS.some((name) => req.get(name) !== undefined);
  return !forwarded && isServerAddress(req.socket.remoteAddress);
}

/**
 * ローカル版の入口。APIの中身は QuizApi に任せ、ここでは Express との橋渡しだけをする。
 * @param parts api(QuizApi), hubs(client / host / judge の SseHub)
 */
export function createApp({ api, hubs }) {
  const app = express();
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set(SECURITY_HEADERS);
    next();
  });
  app.use(express.json({ limit: '10kb' }));

  app.use('/api', (req, res) => {
    res.set('Cache-Control', 'no-store');
    const result = api.handle({
      method: req.method,
      path: `/api${req.path}`,
      header: (name) => req.get(name),
      body: req.body ?? null,
      origin: `${req.protocol}://${req.get('host')}`,
      clientId: req.ip,
      isLocal: isLocalRequest(req),
    });

    if (result.stream) {
      const { channel, event, data } = result.stream;
      hubs[channel].connect(req, res, { event, data });
      return;
    }
    res.status(result.status).json(result.body);
  });

  // 画面のファイルそのものに秘密は無い(データを返すAPIのほうを守っている)
  app.use('/board', express.static(boardDir));
  app.use('/judge', express.static(judgeDir));
  app.use(express.static(publicDir));

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed' || err.type === 'entity.too.large') {
      res.status(400).json({ error: '送信内容が正しくありません' });
      return;
    }
    console.error(err);
    res.status(500).json({ error: 'サーバーでエラーが発生しました' });
  });

  return app;
}
