/**
 * 積み上げ発表の進行(タイミング)を担当する。
 * 1段(全チームの1つ目、全チームの2つ目、…)ごとに一定の間隔で山へ送り、
 * 最後の段のあと少し間をおいて結果を出す。
 */
export class RevealPlayer {
  static START_DELAY_MS = 1400; // 表示を押してから、1段目を送るまで(画面が現れる演出が終わるのを待つ)
  static FINISH_DELAY_MS = 900; // 最後の段を送ってから、結果(黄色)を出すまでの下限
  static SETTLE_MS = 300; // 着地やスクロールが終わってから、次の段(や結果)までの間
  static TARGET_TOTAL_MS = 36000; // 全体でかけたい時間の目安
  static MIN_INTERVAL_MS = 700; // 1段あたりの間隔の下限(スクロールが必要な段は、それが終わるまで待つ)
  static MAX_INTERVAL_MS = 1400; // 1段あたりの間隔の上限

  #board;
  #pace;
  #onFinish;
  #onPlayingChange;
  #timer = null;
  #nextLevel = 0;
  #playing = false;

  /**
   * @param options board(PileBoard), onFinish(最後まで積み終えたとき),
   *                onPlayingChange(再生中かどうかが変わったとき), pace(段数 → 間隔ms。省略可)
   */
  constructor({ board, onFinish, onPlayingChange, pace = RevealPlayer.defaultPace }) {
    this.#board = board;
    this.#onFinish = onFinish;
    this.#onPlayingChange = onPlayingChange;
    this.#pace = pace;
  }

  /** 段が多いほど短い間隔にして、全体が長くなりすぎないようにする */
  static defaultPace(levelCount) {
    if (levelCount <= 0) {
      return RevealPlayer.MAX_INTERVAL_MS;
    }
    const interval = Math.round(RevealPlayer.TARGET_TOTAL_MS / levelCount);
    return Math.min(RevealPlayer.MAX_INTERVAL_MS, Math.max(RevealPlayer.MIN_INTERVAL_MS, interval));
  }

  get isPlaying() {
    return this.#playing;
  }

  /** 積み上げを最初から始める */
  start(entries) {
    this.cancel();
    this.#board.build(entries);
    this.#nextLevel = 0;

    if (this.#board.levelCount === 0) {
      this.#finish();
      return;
    }
    this.#setPlaying(true);
    this.#timer = setTimeout(() => this.#step(), RevealPlayer.START_DELAY_MS);
  }

  /** 演出なしで、完成した状態をすぐに出す(途中からページを開いたときなど) */
  showFinal(entries) {
    this.cancel();
    this.#board.build(entries);
    this.#board.finishInstantly(0);
    this.#finish();
  }

  /** 残りの段をまとめて積み、結果を出す */
  skip() {
    if (!this.#playing) {
      return;
    }
    clearTimeout(this.#timer);
    this.#board.finishInstantly(this.#nextLevel);
    this.#nextLevel = this.#board.levelCount;
    this.#finish();
  }

  /** 途中で止める(回答を隠したとき・次の問題へ進んだとき) */
  cancel() {
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#setPlaying(false);
  }

  #step() {
    // 着地やスクロールが終わるまで、次の段(や結果)は出さない
    const busyMs = this.#board.playLevel(this.#nextLevel) + RevealPlayer.SETTLE_MS;
    this.#nextLevel += 1;

    if (this.#nextLevel >= this.#board.levelCount) {
      this.#timer = setTimeout(() => this.#finish(), Math.max(RevealPlayer.FINISH_DELAY_MS, busyMs));
      return;
    }
    this.#timer = setTimeout(() => this.#step(), Math.max(this.#pace(this.#board.levelCount), busyMs));
  }

  #finish() {
    this.#timer = null;
    this.#setPlaying(false);
    this.#onFinish();
  }

  #setPlaying(isPlaying) {
    if (this.#playing === isPlaying) {
      return;
    }
    this.#playing = isPlaying;
    this.#onPlayingChange(isPlaying);
  }
}
