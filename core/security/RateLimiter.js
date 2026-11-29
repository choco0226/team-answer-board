/**
 * 一定時間あたりの回数を数えて、多すぎる操作を止める(固定の時間枠で数える)。
 * 数えるだけで、何を止めるかは呼び出し側が決める。
 */
export class RateLimiter {
  static MAX_ENTRIES = 5000; // 覚えておく相手の数の上限(メモリを使いすぎないため)

  #now;
  #windows = new Map(); // "名前:相手" → { start, count }

  constructor({ now = () => Date.now() } = {}) {
    this.#now = now;
  }

  /** 1回ぶん数える。上限を超えていなければ true */
  hit(bucket, id, { limit, windowMs }) {
    const entry = this.#entryFor(`${bucket}:${id}`, windowMs);
    entry.count += 1;
    return entry.count <= limit;
  }

  /** 数えずに、いまの回数が上限に達しているかだけ調べる */
  isExceeded(bucket, id, { limit, windowMs }) {
    return this.#entryFor(`${bucket}:${id}`, windowMs).count >= limit;
  }

  #entryFor(key, windowMs) {
    const now = this.#now();
    let entry = this.#windows.get(key);
    if (!entry || now - entry.start >= windowMs) {
      this.#prune(now);
      entry = { start: now, count: 0, windowMs };
      this.#windows.set(key, entry);
    }
    return entry;
  }

  // 期限の切れた記録を捨てる。それでも多すぎるときは、古いものから捨てる
  #prune(now) {
    if (this.#windows.size < RateLimiter.MAX_ENTRIES) {
      return;
    }
    for (const [key, entry] of this.#windows) {
      if (now - entry.start >= entry.windowMs) {
        this.#windows.delete(key);
      }
    }
    while (this.#windows.size >= RateLimiter.MAX_ENTRIES) {
      this.#windows.delete(this.#windows.keys().next().value);
    }
  }
}
