/**
 * Server-Sent Events の接続を管理し、全クライアントへ配信する(Cloudflare Workers 版)。
 * ローカル版の SseHub と同じ役目で、Node の応答ではなく、Web標準の ReadableStream を使う。
 */
export class WorkerStreamHub {
  static MAX_CLIENTS = 400; // 同時につなげる数の上限(でたらめな接続で、枠を埋められないように)

  #clients = new Set();
  #encoder = new TextEncoder();
  #heartbeatTimer = null;

  /**
   * 新しい接続を受け付ける。initial があれば接続直後に1回だけ送る。
   * @returns {Response} SSEの応答(上限を超えていれば 503)
   */
  connect(initial) {
    if (this.#clients.size >= WorkerStreamHub.MAX_CLIENTS) {
      return new Response('接続が多すぎます', { status: 503 });
    }

    let controller = null;
    const stream = new ReadableStream({
      start: (streamController) => {
        controller = streamController;
        this.#clients.add(controller);
        controller.enqueue(this.#encoder.encode('retry: 3000\n\n'));
        controller.enqueue(this.#encoder.encode(this.#format(initial.event, initial.data)));
      },
      cancel: () => {
        this.#clients.delete(controller);
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        'X-Accel-Buffering': 'no',
      },
    });
  }

  broadcast(event, data) {
    this.#send(this.#format(event, data));
  }

  /** プロキシや回線に切られないよう、一定間隔でコメント行を送る */
  startHeartbeat(intervalMs = 25000) {
    this.#heartbeatTimer = setInterval(() => this.#send(': ping\n\n'), intervalMs);
  }

  stopHeartbeat() {
    clearInterval(this.#heartbeatTimer);
  }

  get size() {
    return this.#clients.size;
  }

  #send(text) {
    const bytes = this.#encoder.encode(text);
    for (const controller of this.#clients) {
      try {
        controller.enqueue(bytes);
      } catch {
        this.#clients.delete(controller); // すでに閉じられた接続
      }
    }
  }

  #format(event, data) {
    return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
  }
}
