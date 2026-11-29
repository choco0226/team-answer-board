const SUBMISSION_CHUNK = 50; // 回答を、この件数ごとに分けて保存する(1つの値が大きくなりすぎないように)
const SUBMISSION_PREFIX = 'subs:';

/**
 * クイズの状態を、Durable Object のストレージに保存・復元する。
 *  - 状態を「全体の情報」「チーム」「得点」「回答(50件ずつ)」に分けて保存する
 *  - 前回の保存から変わっていない部分は、書き込まない(書き込みの回数を減らすため)
 * storage は、Durable Object の storage と同じ形(get / put / delete)のものを渡す。
 */
export class RoomPersistence {
  #storage;
  #lastWritten = new Map(); // キー → 最後に書いた内容(JSON文字列)
  #chunkCount = 0;

  /** @param {{ storage: object }} options */
  constructor({ storage }) {
    this.#storage = storage;
  }

  /**
   * 保存した状態を読み込む。まだ何も保存されていなければ null。
   * @returns {Promise<{ round: object, join: object | null } | null>}
   */
  async load() {
    const meta = await this.#storage.get('meta');
    if (!meta) {
      return null;
    }

    const registry = await this.#storage.get('registry');
    const scores = await this.#storage.get('scores');
    const items = await this.#loadSubmissions(meta.chunkCount);

    this.#remember({ meta, registry, scores }, meta.chunkCount, items);
    return {
      join: meta.join,
      round: {
        version: meta.version,
        round: meta.round,
        phase: meta.phase,
        completedRound: meta.completedRound,
        registry,
        scores,
        submissions: { items, nextId: meta.nextId, decisionCount: meta.decisionCount },
      },
    };
  }

  /**
   * 状態を保存する。変わった部分だけを書き込む。
   * @param {{ round: object, join: object | null }} state AnswerRound.exportState() と、参加コードの状態
   */
  async save({ round, join }) {
    const chunks = this.#splitSubmissions(round.submissions.items);
    const entries = {
      meta: {
        version: round.version,
        round: round.round,
        phase: round.phase,
        completedRound: round.completedRound,
        nextId: round.submissions.nextId,
        decisionCount: round.submissions.decisionCount,
        chunkCount: chunks.length,
        join,
      },
      registry: round.registry,
      scores: round.scores,
    };
    chunks.forEach((chunk, index) => {
      entries[`${SUBMISSION_PREFIX}${index}`] = chunk;
    });

    const changed = {};
    for (const [key, value] of Object.entries(entries)) {
      if (this.#lastWritten.get(key) !== JSON.stringify(value)) {
        changed[key] = value;
      }
    }
    const staleKeys = this.#staleChunkKeys(chunks.length);

    if (Object.keys(changed).length > 0) {
      await this.#storage.put(changed);
    }
    if (staleKeys.length > 0) {
      await this.#storage.delete(staleKeys);
    }
    this.#rememberWritten(entries, chunks.length);
  }

  async #loadSubmissions(chunkCount) {
    const items = [];
    for (let index = 0; index < chunkCount; index += 1) {
      const chunk = await this.#storage.get(`${SUBMISSION_PREFIX}${index}`);
      if (Array.isArray(chunk)) {
        items.push(...chunk);
      }
    }
    return items;
  }

  #splitSubmissions(items) {
    const chunks = [];
    for (let start = 0; start < items.length; start += SUBMISSION_CHUNK) {
      chunks.push(items.slice(start, start + SUBMISSION_CHUNK));
    }
    return chunks;
  }

  // 回答が減って、使わなくなった分のキー
  #staleChunkKeys(chunkCount) {
    const keys = [];
    for (let index = chunkCount; index < this.#chunkCount; index += 1) {
      keys.push(`${SUBMISSION_PREFIX}${index}`);
    }
    return keys;
  }

  #remember({ meta, registry, scores }, chunkCount, items) {
    const entries = { meta, registry, scores };
    this.#splitSubmissions(items).forEach((chunk, index) => {
      entries[`${SUBMISSION_PREFIX}${index}`] = chunk;
    });
    this.#rememberWritten(entries, chunkCount);
  }

  #rememberWritten(entries, chunkCount) {
    this.#lastWritten = new Map(Object.entries(entries).map(([key, value]) => [key, JSON.stringify(value)]));
    this.#chunkCount = chunkCount;
  }
}
