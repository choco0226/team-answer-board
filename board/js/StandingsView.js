/**
 * 問題の合間に出す「ここまでの得点」(順位発表)の表示を担当する。
 *
 * 下の順位から1位へ向かって、1行ずつ発表する。
 *   ・最初は、最下位の行だけが、画面の一番上に見える(その下は空)
 *   ・行が出てきたところで一度止まり、その問題で取った得点ぶん、ゲージがたまる(点数の数字は、1位の行だけに出す)
 *   ・たまったら、次の順位(上の行)が画面の上から入ってきて、すでに出た行は下へ下がる
 *   ・TOP3に入ったら、ゆっくり進める
 *
 * ゲージは、白と赤の2色。前の問題までの得点は白、その問題での増加分は赤で、あとからたまる。
 *   ・第1問: 全チーム0点から、第1問の得点が赤でたまる
 *   ・第2問以降: 前の問題までの得点(白)が最初から出ていて、そこへ、その問題の得点が赤でたまる
 * (色は board.css の --gain-bar と、.standing-bar-base の背景で変えられる)
 *
 * 内容はすべて textContent で入れるので、入力された文字がHTMLとして解釈されることはない。
 */
export class StandingsView {
  /**
   * 発表全体にかけたい時間の目安(ms)。ここを変えると、発表の長さが変わる。
   * 順位の数が多くて、1行あたりが短くなりすぎるときは、MIN_STEP_MS を守るために、これより長くなる。
   */
  static SCROLL_TOTAL_MS = 10000;
  /** 1行あたり(TOP3以外)にかける時間の下限・上限(ms)。1行ぶんで、「出てくる → ゲージがたまる → 少し待つ」まで */
  static MIN_STEP_MS = 600;
  static MAX_STEP_MS = 1800;
  /** この順位以内(同順位を含む)に入ったら、1行にかける時間を何倍にするか(ゆっくりにする) */
  static SLOW_RANK = 3;
  /** 最終問で、この順位以内(同順位を含む)は、ホストがボタンを押すまで発表しない */
  static HOLD_RANK = 3;
  /** den.mp3 を鳴らすのは、この順位以内の行(同順位を含む)だけ。全部の問題で共通 */
  static SOUND_RANK = 3;
  static SLOW_FACTOR = 2.5;
  /** 1行ぶんの時間の使い方: 出てくる(スクロール) / ゲージがたまる / 少し待つ(残り) */
  static SCROLL_SHARE = 0.3;
  static FILL_SHARE = 0.5;
  /** チーム名の列の幅の下限・上限(文字の大きさの何倍か)。名前が長いと、上限で折り返す */
  static NAME_MIN_EM = 3;
  static NAME_MAX_EM = 8;
  /** 順位が表示されてから、最初の行のゲージがたまり始めるまでの時間(ms) */
  static START_HOLD_MS = 1000;

  #list;
  #scroller;
  #lastRendered = '';
  #runId = 0; // 発表をやり直す・止めるたびに増やす(古い発表の続きを動かさないため)
  #timers = new Set();
  #frames = new Set();
  #onHoldChange;
  #releaseTop = null; // 上位の発表を待っている間だけ、続きを始める関数が入る
  #onHoldChange;
  #releaseTop = null; // 上位の発表を待っている間だけ、続きを始める関数が入る

  /**
   * @param elements list(行を入れる ol), scroller(listを入れた、スクロールする要素)
   * @param options  onHoldChange(状態)(省略可)。上位を伏せる発表で呼ばれる。
   *                 'playing'(発表中) / 'ready'(上位の発表待ち) / null(伏せていない・発表が終わった)
   */
  constructor({ list, scroller }, { onHoldChange = () => {} } = {}) {
  /**
   * @param elements list(行を入れる ol), scroller(listを入れた、スクロールする要素)
   * @param options  onHoldChange(状態)(省略可)。上位を伏せる発表で呼ばれる。
   *                 'playing'(発表中) / 'ready'(上位の発表待ち) / null(伏せていない・発表が終わった)
   */
  constructor({ list, scroller }, { onHoldChange = () => {} } = {}) {
    this.#list = list;
    this.#scroller = scroller;
    this.#onHoldChange = onHoldChange;
    this.#onHoldChange = onHoldChange;
  }

  /**
   * @param standings { id, teamName, total, gained, rank }[] 得点の多い順
   * @param options   holdTop: 最終問なら true。4位以下を発表したところで止まり
   *                 (続きは revealTop())
   */
  render(standings, { holdTop = false } = {}) {
  render(standings, { holdTop = false } = {}) {
    // 同じ内容の再通知で、発表をやり直さない
    const signature = JSON.stringify([standings, holdTop]);
    const signature = JSON.stringify([standings, holdTop]);
    if (signature === this.#lastRendered) {
      return;
    }
    this.#lastRendered = signature;
    this.#stop();

    const maxTotal = standings.reduce((max, row) => Math.max(max, row.total), 0);
    const parts = standings.map((row) => this.#createRow(row, maxTotal));
    this.#list.replaceChildren(...parts.map((part) => part.item));
    this.#fitNameColumn(parts);
    // 伏せる行の数(得点の多い順に並んでいるので、先頭からこの数)
    const heldCount = holdTop
      ? standings.filter((row) => row.rank <= StandingsView.HOLD_RANK).length
      : 0;
    this.#announce(standings, parts, heldCount);
  }

  /** 伏せていた上位を発表する(4位以下の発表が終わって、待っているときだけ動く) */
  revealTop() {
    if (this.#releaseTop === null) {
      return;
    }
    const release = this.#releaseTop;
    this.#releaseTop = null;
    this.#onHoldChange('playing');
    release();
  }

  clear() {
    this.#lastRendered = '';
    this.#stop();
    this.#list.style.paddingBottom = '';
    this.#list.replaceChildren();
  }

  // ---------- 下の順位から1位へ、1行ずつ発表する ----------

  async #announce(standings, parts, heldCount) {
    const scroller = this.#scroller;
    this.#list.style.paddingBottom = '';
    if (parts.length === 0) {
      return;
    }
    const runId = this.#runId;
    const held = parts.slice(0, heldCount);
    held.forEach((part) => {
      part.item.style.visibility = 'hidden'; // 場所は空けたまま、見えなくする
    });
    if (heldCount > 0) {
      this.#onHoldChange('playing');
    }
    const runId = this.#runId;
    const held = parts.slice(0, heldCount);
    held.forEach((part) => {
      part.item.style.visibility = 'hidden'; // 場所は空けたまま、見えなくする
    });
    if (heldCount > 0) {
      this.#onHoldChange('playing');
    }
    if (this.#prefersReducedMotion()) {
      parts.forEach((part) => this.#finishRow(part)); // 動かさず、最後の状態を出す
      scroller.scrollTop = 0;
      if (heldCount > 0) {
        await this.#waitForTop();
        if (runId !== this.#runId) {
          return;
        }
        held.forEach((part) => {
          part.item.style.visibility = '';
        });
        this.#onHoldChange(null);
      }
      if (heldCount > 0) {
        await this.#waitForTop();
        if (runId !== this.#runId) {
          return;
        }
        held.forEach((part) => {
          part.item.style.visibility = '';
        });
        this.#onHoldChange(null);
      }
      return;
    }

    // 最下位の行が画面の一番上に来る所から始める。その下を空けるため、下に画面1つぶんの余白を足す
    this.#list.style.paddingBottom = `${scroller.clientHeight}px`;
    scroller.scrollTop = 0;
    const origin = this.#list.getBoundingClientRect().top; // 一番上までスクロールしているときの、リストの上端
    const offsets = parts.map((part) => Math.max(0, part.item.getBoundingClientRect().top - origin));
    const durations = this.#durations(standings);
    scroller.scrollTop = offsets[offsets.length - 1];

    await this.#sleep(StandingsView.START_HOLD_MS);
    for (let index = parts.length - 1; index >= 0; index -= 1) {
      if (runId !== this.#runId) {
        return;
      }
      if (index === heldCount - 1) {
        await this.#waitForTop();
        if (runId !== this.#runId) {
          return;
        }
        held.forEach((part) => {
          part.item.style.visibility = '';
        });
      }
      if (index === heldCount - 1) {
        await this.#waitForTop();
        if (runId !== this.#runId) {
          return;
        }
        held.forEach((part) => {
          part.item.style.visibility = '';
        });
      }
      const { scrollMs, fillMs, holdMs } = durations[index];
      if (index < parts.length - 1) {
        await this.#scrollTo(offsets[index], scrollMs);
        if (runId !== this.#runId) {
          return;
        }
      }
      if (standings[index].rank <= StandingsView.SOUND_RANK) {
        this.#play('./Audio/den.mp3');
      }
      this.#fillRow(parts[index], fillMs);
      await this.#sleep(fillMs + holdMs);
    }
    if (runId === this.#runId) {
      scroller.scrollTop = 0;
      if (heldCount > 0) {
        this.#onHoldChange(null);
      }
    }
  }

  // ボタンが押される(revealTop が呼ばれる)まで待つ
  #waitForTop() {
    return new Promise((resolve) => {
      this.#releaseTop = resolve;
      this.#onHoldChange('ready');
    });
      if (heldCount > 0) {
        this.#onHoldChange(null);
      }
    }
  }

  // ボタンが押される(revealTop が呼ばれる)まで待つ
  #waitForTop() {
    return new Promise((resolve) => {
      this.#releaseTop = resolve;
      this.#onHoldChange('ready');
    });
  }

  // 行ごとの時間配分(出てくる / ゲージがたまる / 待つ)
  #durations(standings) {
    const weights = standings.map((row) => {
      const slow = row.rank <= StandingsView.SLOW_RANK ? StandingsView.SLOW_FACTOR : 1;
      const quiet = row.gained === 0 ? 0.5 : 1; // 得点が増えなかった行は、短く済ませる
      return slow * quiet;
    });
    const weightSum = weights.reduce((sum, weight) => sum + weight, 0);
    const unit = Math.min(
      StandingsView.MAX_STEP_MS,
      Math.max(StandingsView.MIN_STEP_MS, StandingsView.SCROLL_TOTAL_MS / weightSum),
    );

    return standings.map((row, index) => {
      const total = unit * weights[index];
      if (row.gained === 0) {
        return { scrollMs: total * 0.5, fillMs: 0, holdMs: total * 0.5 };
      }
      const scrollMs = total * StandingsView.SCROLL_SHARE;
      const fillMs = total * StandingsView.FILL_SHARE;
      return { scrollMs, fillMs, holdMs: total - scrollMs - fillMs };
    });
  }
  #play(src) {
    const audio = new Audio(src);
    const result = audio.play();
    if (result && typeof result.catch === 'function') {
      result.catch(() => { }); // 自動再生が許可されていないときは、音なしで進める
    }
  }
  #play(src) {
    const audio = new Audio(src);
    const result = audio.play();
    if (result && typeof result.catch === 'function') {
      result.catch(() => { }); // 自動再生が許可されていないときは、音なしで進める
    }
  }
  // その行のゲージをためて、点数と「+N」を出す
  #fillRow(part, fillMs) {
    const { item, valueElement, before, after } = part;
    item.style.setProperty('--fill-ms', `${fillMs}ms`);
    item.classList.remove('is-pending');
    if (valueElement === null) {
      return; // 点数を出すのは、1位の行だけ
    }
    if (fillMs <= 0 || before === after) {
      valueElement.textContent = String(after);
      return;
    }
    this.#animate(fillMs, (progress) => {
      const eased = 1 - (1 - progress) ** 3;
      valueElement.textContent = String(Math.round(before + (after - before) * eased));
    });
  }

  // すぐに最後の状態にする
  #finishRow(part) {
    part.item.style.setProperty('--fill-ms', '0ms');
    part.item.classList.remove('is-pending');
    if (part.valueElement !== null) {
      part.valueElement.textContent = String(part.after);
    }
  }

  // ---------- 時間の進め方(止められるように、ここを通す) ----------

  #sleep(ms) {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this.#timers.delete(timer);
        resolve();
      }, ms);
      this.#timers.add(timer);
    });
  }

  // ms かけて、progress を 0 → 1 へ進めながら onFrame を呼ぶ
  #animate(ms, onFrame) {
    return new Promise((resolve) => {
      const start = performance.now();
      const step = (now) => {
        this.#frames.delete(frame);
        const progress = Math.min(1, (now - start) / ms);
        onFrame(progress);
        if (progress >= 1) {
          resolve();
          return;
        }
        frame = requestAnimationFrame(step);
        this.#frames.add(frame);
      };
      let frame = requestAnimationFrame(step);
      this.#frames.add(frame);
    });
  }

  #scrollTo(target, ms) {
    const from = this.#scroller.scrollTop;
    return this.#animate(ms, (progress) => {
      const eased = progress < 0.5 ? 4 * progress ** 3 : 1 - (-2 * progress + 2) ** 3 / 2;
      this.#scroller.scrollTop = from + (target - from) * eased;
    });
  }

  #stop() {
    this.#runId += 1;
    this.#releaseTop = null;
    this.#onHoldChange(null);
    this.#releaseTop = null;
    this.#onHoldChange(null);
    for (const timer of this.#timers) {
      clearTimeout(timer);
    }
    this.#timers.clear();
    for (const frame of this.#frames) {
      cancelAnimationFrame(frame);
    }
    this.#frames.clear();
  }

  #prefersReducedMotion() {
    if (typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  // ---------- チーム名の列の幅 ----------

  // 名前の列を、いちばん長い名前に合わせて詰める(名前とゲージの間を、あけすぎない)。長すぎる名前は、折り返す
  #fitNameColumn(parts) {
    if (parts.length === 0) {
      return;
    }
    const em = Number.parseFloat(getComputedStyle(parts[0].item).fontSize);
    let widest = 0;
    for (const { item } of parts) {
      const name = item.querySelector('.standing-name');
      name.style.whiteSpace = 'nowrap';
      name.style.width = 'max-content';
      widest = Math.max(widest, name.getBoundingClientRect().width);
      name.style.whiteSpace = '';
      name.style.width = '';
    }
    const width = Math.min(StandingsView.NAME_MAX_EM * em, Math.max(StandingsView.NAME_MIN_EM * em, widest));
    this.#list.style.setProperty('--name-w', `${Math.ceil(width)}px`);
  }

  // ---------- 行の組み立て ----------

  #createRow(row, maxTotal) {
    const item = document.createElement('li');
    item.className = 'standing-row is-pending'; // ゲージがたまる前
    if (row.rank === 1 && row.total > 0) {
      item.classList.add('is-leader');
    }

    const rank = document.createElement('span');
    rank.className = 'standing-rank';
    rank.textContent = String(row.rank);

    const name = document.createElement('span');
    name.className = 'standing-name';
    name.textContent = row.teamName;

    const after = row.total;
    const before = after - row.gained;
    // 点数は、1位の行だけに出す(ほかの行は、ゲージだけ)。点数の場所は、ゲージの位置がそろうよう、どの行にも空けておく
    const total = item.classList.contains('is-leader') ? this.#createTotal(before) : null;
    const scoreCell = total === null ? document.createElement('span') : total.element;
    item.append(rank, name, this.#createBar(before, row.gained, maxTotal), scoreCell);
    return { item, valueElement: total === null ? null : total.value, before, after };
  }

  // ゲージ: 白い部分が前の問題までの得点、赤い部分がその問題での増加分(赤は、あとからたまる)
  #createBar(before, gained, maxTotal) {
    const bar = document.createElement('span');
    bar.className = 'standing-bar';

    const base = document.createElement('span');
    base.className = 'standing-bar-base';
    base.style.setProperty('--w', String(this.#percent(before, maxTotal)));

    const gain = document.createElement('span');
    gain.className = 'standing-bar-gain';
    gain.style.setProperty('--w', String(this.#percent(gained, maxTotal)));

    bar.append(base, gain);
    return bar;
  }

  #createTotal(initial) {
    const element = document.createElement('span');
    element.className = 'standing-total';

    const value = document.createElement('span');
    value.className = 'standing-total-value';
    value.textContent = String(initial);

    const unit = document.createElement('span');
    unit.className = 'standing-total-unit';
    unit.textContent = '点';

    element.append(value, unit);
    return { element, value };
  }

  #percent(value, maxTotal) {
    if (maxTotal === 0) {
      return 0;
    }
    return Math.round((value / maxTotal) * 1000) / 10;
  }
}
