/**
 * 積み上げ発表の進行(タイミング)を担当する。
 * 1段ずつ一定の間隔で積み、最後の段のあと少し間をおいて結果を出す。
 */
export class RevealPlayer {
  static START_DELAY_MS = 700; // 表示を押してから、1段目を積むまで
  static FINISH_DELAY_MS = 1600; // 最後の段を積んでから、結果を出すまで
  static TARGET_TOTAL_MS = 36000; // 全体でかけたい時間の目安
  static MIN_INTERVAL_MS = 450; // 1段あたりの間隔の下限
  static MAX_INTERVAL_MS = 1100; // 1段あたりの間隔の上限

  #tower;
  #pace;
  #onFinish;
  #onPlayingChange;
  #timer = null;
  #nextLevel = 0;
  #playing = false;

  /**
   * @param options tower(TowerBoard), onFinish(最後まで積み終えたとき),
   *                onPlayingChange(再生中かどうかが変わったとき), pace(段数 → 間隔ms。省略可)
   */
  constructor({ tower, onFinish, onPlayingChange, pace = RevealPlayer.defaultPace }) {
    this.#tower = tower;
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
    this.#tower.build(entries);
    this.#nextLevel = 0;

    if (this.#tower.levelCount === 0) {
      this.#finish();
      return;
    }
    this.#setPlaying(true);
    this.#timer = setTimeout(() => this.#step(), RevealPlayer.START_DELAY_MS);
  }

  /** 演出なしで、完成した状態をすぐに出す(途中からページを開いたときなど) */
  showFinal(entries) {
    this.cancel();
    this.#tower.build(entries);
    this.#tower.addRemainingLevels(0);
    this.#finish();
  }

  /** 残りの段をまとめて積み、結果を出す */
  skip() {
    if (!this.#playing) {
      return;
    }
    clearTimeout(this.#timer);
    this.#tower.addRemainingLevels(this.#nextLevel);
    this.#nextLevel = this.#tower.levelCount;
    this.#finish();
  }

  /** 途中で止める(回答を隠したとき・次の問題へ進んだとき) */
  cancel() {
    clearTimeout(this.#timer);
    this.#timer = null;
    this.#setPlaying(false);
  }

  #step() {
    this.#tower.addLevel(this.#nextLevel);
    this.#nextLevel += 1;

    if (this.#nextLevel >= this.#tower.levelCount) {
      this.#timer = setTimeout(() => this.#finish(), RevealPlayer.FINISH_DELAY_MS);
      return;
    }
    this.#timer = setTimeout(() => this.#step(), this.#pace(this.#tower.levelCount));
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
