/**
 * Server-Sent Events を、fetch で受け取る。
 * EventSource はヘッダを付けられず、合言葉をURLに載せるしかないため、代わりにこれを使う。
 * 切れたら、一定時間おいて自動でつなぎ直す(合言葉が違うときは、つなぎ直さない)。
 */
export class FetchEventStream {
  static RETRY_MS = 3000;

  #url;
  #headers;
  #onEvent;
  #onOpen;
  #onClose;
  #onDenied;
  #controller = null;
  #retryTimer = null;
  #stopped = true;

  /**
   * @param options url, headers, onEvent(name, data), onOpen(), onClose(), onDenied(status)
   */
  constructor({ url, headers = {}, onEvent, onOpen, onClose, onDenied }) {
    this.#url = url;
    this.#headers = headers;
    this.#onEvent = onEvent;
    this.#onOpen = onOpen;
    this.#onClose = onClose;
    this.#onDenied = onDenied;
  }

  start() {
    this.#stopped = false;
    this.#connect();
  }

  stop() {
    this.#stopped = true;
    clearTimeout(this.#retryTimer);
    if (this.#controller) {
      this.#controller.abort();
    }
  }

  async #connect() {
    this.#controller = new AbortController();
    let response;
    try {
      response = await fetch(this.#url, {
        headers: { ...this.#headers, Accept: 'text/event-stream' },
        cache: 'no-store',
        signal: this.#controller.signal,
      });
    } catch {
      this.#retryLater();
      return;
    }

    if (response.status === 401 || response.status === 403) {
      this.#stopped = true;
      this.#onDenied(response.status);
      return;
    }
    if (!response.ok || !response.body) {
      this.#retryLater();
      return;
    }

    this.#onOpen();
    try {
      await this.#read(response.body);
    } catch {
      // 切れた(または止めた)。下で、つなぎ直すか決める
    }
    this.#onClose();
    this.#retryLater();
  }

  async #read(body) {
    const reader = body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';

    for (;;) {
      const { value, done } = await reader.read();
      if (done) {
        return;
      }
      buffer += decoder.decode(value, { stream: true });

      let end = buffer.indexOf('\n\n');
      while (end >= 0) {
        this.#dispatch(buffer.slice(0, end));
        buffer = buffer.slice(end + 2);
        end = buffer.indexOf('\n\n');
      }
    }
  }

  // 1つぶんのイベント(「event:」と「data:」の行)を取り出して、受け取り側に渡す
  #dispatch(block) {
    let name = 'message';
    const dataLines = [];
    for (const line of block.split('\n')) {
      if (line.startsWith('event:')) {
        name = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }
    if (dataLines.length === 0) {
      return; // コメント行(接続維持のための ping など)
    }
    try {
      this.#onEvent(name, JSON.parse(dataLines.join('\n')));
    } catch {
      // 壊れたデータは読み飛ばす
    }
  }

  #retryLater() {
    if (this.#stopped) {
      return;
    }
    this.#retryTimer = setTimeout(() => this.#connect(), FetchEventStream.RETRY_MS);
  }
}
