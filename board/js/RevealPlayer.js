/**
 * 積み上げ発表の進行(タイミング)を担当する。
 * 1段(全チームの1つ目、全チームの2つ目、…)ごとに山へ送り、最後の段のあと少し間をおいて結果を出す。
 * 表示を押してから最後の段が積み終わるまでを、BUDGET_MS を目安に収める。
 * 基本は速く積み、残りが LAST_TEAMS チーム以下になってから最後までと、チームが脱落する直前の段だけ、ゆっくりにする。
 * 脱落する直前の段は、全チーム分を必ず演出ありで再生する(多くて収まらないときは、速さを下げ、それでも収まらなければ BUDGET_MS を超える)。
 * 収まらないぶんは、ほかの段を演出なしで一気に積んで調整する。
 */
export class RevealPlayer {
  static START_DELAY_MS = 1400; // 表示を押してから、1段目を送るまで(画面が現れる演出が終わるのを待つ)
  static FINISH_DELAY_MS = 900; // 最後の段を送ってから、結果(黄色)を出すまでの下限
  static SETTLE_MS = 300; // 着地やスクロールが終わってから、次の段(や結果)までの間
  static BUDGET_MS = 20000; // 表示を押してから、最後の段が積み終わる(着地とスクロールが終わる)までの目安。脱落直前の段が多いと超える
  static NORMAL_LEVEL_MS = 2050; // 1段を通常の速さで積むのにかかる時間の目安(着地・スクロール・間を含む。実測)
  static SLOW_MIN_SCALE = 0.4; // 脱落直前の段が多くて収まらないとき、ゆっくりの動きを縮める下限(1が通常の速さ)
  static FAST_SCALE = 0.2; // 最初の方の段の動きの長さの倍率(小さいほど速い。飛ぶのもスクロールも同じ倍率)
  static LAST_TEAMS = 5; // 残りがこのチーム数以下になったところから、最後までゆっくり
  static MIN_NORMAL_LEVELS = 2; // 最後のこの段数は、いつも通常の速さ(縮めない)
  static BATCH_PAUSE_MS = 150; // 一気に積んだあと、次の段までの間(一気に積む段が並ぶごとに1回)
  static TARGET_TOTAL_MS = 36000; // 通常の速さのときの、1段あたりの間隔を決める目安
  static MIN_INTERVAL_MS = 700; // 1段あたりの間隔の下限(スクロールが必要な段は、それが終わるまで待つ)
  static MAX_INTERVAL_MS = 1400; // 1段あたりの間隔の上限

  #board;
  #pace;
  #onFinish;
  #onPlayingChange;
  #timer = null;
  #startedAt = 0;
  #finalFromLevel = 0; // 残りが LAST_TEAMS チーム以下になる最初の段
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

  /**
   * fromLevel 段目から最後までの、段ごとの動きの倍率を決める(1 = 通常の速さ、小さいほど速い、0 = 演出なしで一気に)。
   *   ・最後の MIN_NORMAL_LEVELS 段は、通常の速さ
   *   ・finalFromLevel 段目から最後まで(残りのチームが少ない終盤)と、脱落する直前の段(slowLevels)は、ゆっくり。
   *     全部、必ず演出ありで再生する(飛ばさない)。
   *     全部を通常の速さにすると timeLeftMs に収まらないときは、SLOW_MIN_SCALE を下限に、倍率を下げて収める。
   *     下限でも収まらなければ、残り時間を超えてもよい
   *   ・ほかの段は、時間が余っていれば速く(FAST_SCALE)。余っていなければ、一気に積む(最初の方から)
   * @param slowLevels 脱落する直前の段の番号の集合
   * @param finalFromLevel ここから最後までをゆっくりにする段の番号(無ければ、最後の MIN_NORMAL_LEVELS 段だけ)
   * @returns 段ごとの倍率の配列(fromLevel 段目から)
   */
  static plan(fromLevel, levelCount, timeLeftMs, slowLevels = new Set(), finalFromLevel = levelCount) {
    const left = levelCount - fromLevel;
    const normalMs = RevealPlayer.NORMAL_LEVEL_MS;
    const tailStart = Math.max(0, left - RevealPlayer.MIN_NORMAL_LEVELS);
    const scales = Array(left).fill(0).fill(1, tailStart);

    // 一気に積んだ段の並びごとに、間(BATCH_PAUSE_MS)が入る
    const cost = () => {
      let total = 0;
      scales.forEach((scale, index) => {
        if (scale > 0) {
          total += normalMs * scale;
        } else if (index === 0 || scales[index - 1] > 0) {
          total += RevealPlayer.BATCH_PAUSE_MS;
        }
      });
      return total;
    };

    const slowIndexes = [];
    for (let index = 0; index < tailStart; index += 1) {
      if (slowLevels.has(fromLevel + index) || fromLevel + index >= finalFromLevel) {
        slowIndexes.push(index);
        scales[index] = 1;
      }
    }
    if (slowIndexes.length > 0 && cost() > timeLeftMs) {
      slowIndexes.forEach((index) => {
        scales[index] = 0;
      });
      const rest = cost(); // ゆっくりの段を除いた分
      const fitScale = (timeLeftMs - rest) / (slowIndexes.length * normalMs);
      const scale = Math.min(1, Math.max(RevealPlayer.SLOW_MIN_SCALE, fitScale));
      slowIndexes.forEach((index) => {
        scales[index] = scale;
      });
    }

    for (let index = tailStart - 1; index >= 0; index -= 1) {
      if (scales[index] === 0) {
        scales[index] = RevealPlayer.FAST_SCALE;
        if (cost() > timeLeftMs) {
          scales[index] = 0;
          break;
        }
      }
    }
    return scales;
  }

  get isPlaying() {
    return this.#playing;
  }

  /** 積み上げを最初から始める */
  start(entries) {
    this.cancel();
    this.#board.build(entries);
    this.#nextLevel = 0;
    this.#startedAt = Date.now();
    this.#finalFromLevel = this.#board.firstLevelWithAtMost(RevealPlayer.LAST_TEAMS);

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
    // 残り時間に合わせて、毎回、残りの段の配分を見直す(遅れたら、速い段や一気に積む段が増える)
    const levelCount = this.#board.levelCount;
    const timeLeft = this.#startedAt + RevealPlayer.BUDGET_MS - Date.now();
    const scales = RevealPlayer.plan(
      this.#nextLevel,
      levelCount,
      timeLeft,
      this.#board.dropoutLevels,
      this.#finalFromLevel,
    );

    if (scales[0] === 0) {
      const count = scales.findIndex((scale) => scale > 0);
      const run = count === -1 ? scales.length : count; // 並んでいる分を、まとめて積む
      this.#board.skipLevels(this.#nextLevel, this.#nextLevel + run);
      this.#nextLevel += run;
      this.#timer = setTimeout(() => this.#step(), RevealPlayer.BATCH_PAUSE_MS);
      return;
    }

    // 着地やスクロールが終わるまで、次の段(や結果)は出さない
    const scale = scales[0];
    const busyMs = this.#board.playLevel(this.#nextLevel, scale) + RevealPlayer.SETTLE_MS * scale;
    this.#nextLevel += 1;

    if (this.#nextLevel >= levelCount) {
      this.#timer = setTimeout(() => this.#finish(), Math.max(RevealPlayer.FINISH_DELAY_MS, busyMs));
      return;
    }
    this.#timer = setTimeout(() => this.#step(), Math.max(this.#pace(levelCount) * scale, busyMs));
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
