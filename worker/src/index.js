import { QuizRoom } from './QuizRoom.js';

export { QuizRoom };

const ROOM_NAME = 'main'; // このアプリの部屋は、1つだけ
const MAX_BODY_BYTES = 10000;

/**
 * Cloudflare Workers の入口。
 * 画面のファイル(HTML・JS・CSS)は、Workers の静的アセットとして、このコードを通らずに配られる。
 * ここに届くのは /api/ のリクエストだけで、不正なものを先に弾いてから、部屋(Durable Object)に渡す。
 */
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) {
      return env.ASSETS.fetch(request);
    }

    if (request.method !== 'GET' && request.method !== 'POST') {
      return new Response('Method Not Allowed', { status: 405, headers: { Allow: 'GET, POST' } });
    }
    const declaredLength = Number(request.headers.get('content-length') || 0);
    if (declaredLength > MAX_BODY_BYTES) {
      return new Response('Payload Too Large', { status: 413 });
    }

    const room = env.QUIZ_ROOM.get(env.QUIZ_ROOM.idFromName(ROOM_NAME));
    return room.fetch(request);
  },
};
