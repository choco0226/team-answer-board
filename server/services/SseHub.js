/**
 * Server-Sent Events の接続を管理し、全クライアントへ配信する。
 */
export class SseHub {
  #clients = new Set();
  #heartbeatTimer = null;

  /**
   * 新しい接続を受け付ける。initial があれば接続直後に1回だけ送る。
   */
  connect(req, res, initial) {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
    });
    res.write('retry: 3000\n\n');

    if (initial) {
      this.#write(res, initial.event, initial.data);
    }

    this.#clients.add(res);
    req.on('close', () => {
      this.#clients.delete(res);
    });
  }

  broadcast(event, data) {
    for (const client of this.#clients) {
      this.#write(client, event, data);
    }
  }

  /** プロキシや回線に切られないよう、一定間隔でコメント行を送る */
  startHeartbeat(intervalMs = 25000) {
    this.#heartbeatTimer = setInterval(() => {
      for (const client of this.#clients) {
        client.write(': ping\n\n');
      }
    }, intervalMs);
    this.#heartbeatTimer.unref();
  }

  close() {
    clearInterval(this.#heartbeatTimer);
    for (const client of this.#clients) {
      client.end();
    }
    this.#clients.clear();
  }

  #write(res, event, data) {
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  }
}
