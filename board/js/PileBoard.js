import { fitText } from './fitText.js';

/**
 * 回答発表の「見た目」を担当する。
 *
 *   ・左右のパネルに、チームごとの札(チーム名 + いま出す回答)を、左上から右上へ向かって並べる
 *     (1行に4枚 = 左2枚 + 右2枚。チームが少ないと下の行が空く)
 *   ・真ん中の黒い枠に、札の回答が飛んで行って、下から上へ積まれていく
 *   ・1段ぶん(全チームの回答)を全部置いてから、山の一番上の回答が画面の一番下に見えるまでスクロールして、
 *     画面の上を空けてから次の段を置く(積み上げがまだ画面に収まっているうちは、スクロールしない)
 *   ・最後の段のあとは、山が画面いっぱいに見える位置(山の一番上が画面の一番上)までスクロールして戻す
 *     (山が画面より低いときは、そのまま)
 *   ・全チームの1つ目を同時に積む → 全チームの2つ目を同時に積む → … の順。回答が尽きたチームは飛ばす
 *   ・飛ぶのは、回答の文字だけでなく、文字の入った枠ごと
 *   ・回答が尽きたチームの札は灰色にする。最後まで残ったチームの札は、灰色にせず、最後に黄色にする
 *   ・回答が尽きたチームの札には、回答の枠があった所に、そのチームの総回答数を出す
 *   ・長いチーム名や回答は、枠に収まるまで文字を小さくする(20pxより小さくなるときは、「…」で省略する)
 *   ・1位が出たあと、山の文字が消え、隙間が詰まって上下がつながり、角が四角くなって、赤と白の縞(ボーダー)になる
 *
 * 受付中も、同じ盤面を使う(showWaiting)。札はそのままで、回答の枠には「？？？」を入れ、山は空のまま。
 *
 * 進行(間隔)は RevealPlayer が担当し、ここは1段ぶん積む(playLevel)だけ。
 *
 * 内容はすべて textContent で入れるので、入力された文字がHTMLとして解釈されることはない。
 */
export class PileBoard {
  static COLUMNS = 4; // 1行に並べる札の数(左2 + 右2)
  static MIN_ROWS = 5; // 札の行数の下限(チームが少なくても、札を大きくしすぎない)
  static FLIGHT_MS = 480; // 回答が札から山へ飛ぶ時間
  static SCROLL_HOLD_MS = 250; // 全部着地してから、スクロールを始めるまでの間
  static SCROLL_MIN_MS = 600; // スクロールにかける時間の下限
  static SCROLL_MAX_MS = 1800; // スクロールにかける時間の上限
  static STRIPE_DELAY_MS = 1000; // 1位(黄色)が出てから、山の文字が消え始めるまで
  static STRIPE_FADE_MS = 400; // 文字が消える時間(CSSの .pile-item-text の transition に合わせる)
  static STRIPE_MS = 800; // 隙間が詰まって、角が四角くなる時間(CSSの .pile-item の transition に合わせる)
  static REFILL_DELAY_MS = 240; // 回答の枠が札を離れてから、次の回答の枠が札に出るまで
  static PLACEHOLDER = '？？？'; // 受付中、回答が入る場所に出す文字

  #elements;
  #entries = [];
  #cards = []; // { card, answerBox, answerText }
  #nextAnswer = []; // チームごとの、次に札へ出す回答の番号
  #survivors = new Set(); // 最後まで回答が残るチーム(灰色にしない)
  #levelCount = 0;
  #landingAudio = null; // 着地の音(den.mp3)。1つを使い回し、鳴っている間は次を鳴らさない
  #dropoutLevels = new Set(); // どこかのチームが脱落する段と、その1つ前の段(脱落する直前)
  #flights = new Set(); // 飛んでいる最中の { ghost, item, animation }
  #timers = new Set(); // 札の付け替えの待ち時間
  #lastPlayedLevel = -1;
  #shift = 0; // 山を下へずらしている量(px)
  #shiftMode = 'none'; // none(ずらさない) / bottom(一番上の回答が画面の一番下) / top(山の一番上が画面の一番上)
  #scrollTimer = null;
  #refitFrame = null;
  #stripeTimers = new Set(); // 1位が出たあとの演出の、待ち時間
  #waitingTeams = null; // 受付中の札を出しているときの { id, teamName } の並び(出していなければ null)

  /**
   * @param elements board(全体の枠), leftPanel, rightPanel(札を並べる所),
   *                 pileViewport(山を見せる窓), pile(山)
   */
  constructor(elements) {
    this.#elements = elements;
    window.addEventListener('resize', () => {
      this.#applyShift(this.#shiftFor(this.#shiftMode), { animate: false });
      this.#refitSoon();
    });
  }

  /** 何段(=一番多いチームの回答数)あるか */
  get levelCount() {
    return this.#levelCount;
  }

  /**
   * 脱落する直前の段の番号(ゆっくり見せたい段)。どこかのチームの回答が尽きて脱落する段と、その1つ前の段
   * (最後まで残るチームは脱落しない)
   */
  get dropoutLevels() {
    return this.#dropoutLevels;
  }

  /**
   * 回答を出せるチームが count 以下になる、最初の段の番号(そんな段が無ければ、段の数)。
   * 「残りが何チームになったか」の目印に使う
   */
  firstLevelWithAtMost(count) {
    for (let level = 0; level < this.#levelCount; level += 1) {
      if (this.#entries.filter((entry) => entry.answers.length > level).length <= count) {
        return level;
      }
    }
    return this.#levelCount;
  }

  /** 札と空の山を作る。表示中(hiddenでない)の状態で呼ぶこと */
  build(entries) {
    this.#abortAll();
    this.#entries = entries;
    this.#levelCount = entries.reduce((max, entry) => Math.max(max, entry.answers.length), 0);
    this.#survivors = this.#findSurvivors(entries, this.#levelCount);
    this.#dropoutLevels = this.#findDropoutLevels(entries, this.#levelCount);
    this.#nextAnswer = entries.map(() => 0);
    this.#lastPlayedLevel = -1;
    this.#waitingTeams = null;

    this.#cards = entries.map((entry, index) => this.#createCard(entry, index));
    this.#placeCards(entries.length);
    this.#elements.pile.replaceChildren();
    this.#resetStripes();
    this.#resetShift();
    this.#fitCards();
  }

  /**
   * 受付中の札を並べる。回答発表と同じ盤面で、回答の枠には「？？？」を入れ、山は空のまま。
   * 回答の中身は届いていないので、回答済みかどうか(answered)だけを札の濃さで表す。
   * チームの並びが変わらないあいだは、札を作り直さず、濃さだけを更新する(新しく登録されたチームの札は、ポンと現れる)。
   * 表示中(hiddenでない)の状態で呼ぶこと。
   * @param entries { id, teamName, answered }[]
   */
  showWaiting(entries) {
    const previous = this.#waitingTeams;
    const sameTeams =
      previous !== null &&
      previous.length === entries.length &&
      entries.every((entry, index) => entry.id === previous[index].id && entry.teamName === previous[index].teamName);
    if (sameTeams) {
      this.#cards.forEach(({ card }, index) => card.classList.toggle('is-waiting', !entries[index].answered));
      return;
    }

    this.#abortAll();
    this.#entries = [];
    this.#levelCount = 0;
    this.#survivors = new Set();
    this.#dropoutLevels = new Set();
    this.#nextAnswer = [];
    this.#lastPlayedLevel = -1;

    const known = new Set((previous ?? []).map((team) => team.id));
    this.#waitingTeams = entries.map(({ id, teamName }) => ({ id, teamName }));
    this.#cards = entries.map((entry, index) => this.#createWaitingCard(entry, index));
    if (previous !== null) {
      this.#cards.forEach(({ card }, index) => {
        card.classList.toggle('is-joining', !known.has(entries[index].id));
      });
    }
    this.#placeCards(entries.length);
    this.#elements.pile.replaceChildren();
    this.#resetStripes();
    this.#resetShift();
    this.#fitCards();
  }

  // 札を、1行に4枚(その行の前半2枚が左、後半2枚が右)で並べる。行数は札の数に合わせる
  #placeCards(count) {
    const rows = Math.max(PileBoard.MIN_ROWS, Math.ceil(count / PileBoard.COLUMNS));
    this.#elements.board.style.setProperty('--rows', String(rows));

    const left = [];
    const right = [];
    this.#cards.forEach(({ card }, index) => {
      // 左上から右上へ向かって埋まる
      if (index % PileBoard.COLUMNS < PileBoard.COLUMNS / 2) {
        left.push(card);
      } else {
        right.push(card);
      }
    });
    this.#elements.leftPanel.replaceChildren(...left);
    this.#elements.rightPanel.replaceChildren(...right);
  }

  clear() {
    this.#abortAll();
    this.#entries = [];
    this.#cards = [];
    this.#nextAnswer = [];
    this.#survivors = new Set();
    this.#dropoutLevels = new Set();
    this.#levelCount = 0;
    this.#lastPlayedLevel = -1;
    this.#waitingTeams = null;
    this.#elements.leftPanel.replaceChildren();
    this.#elements.rightPanel.replaceChildren();
    this.#elements.pile.replaceChildren();
    this.#resetStripes();
    this.#resetShift();
  }

  /**
   * level 段目(0が最初)の回答を、全チーム同時に山へ送る。
   * 各チームの札から、回答の枠ごと山へ飛び、山の一番上に載る。
   * 札には次の回答の枠が出る(もう無ければ、灰色になる。最後まで残るチームは灰色にしない)。
   * 全部着地したあと、必要なら山をスクロールする。
   * @param scale 動きの長さの倍率(1が通常。小さいほど、飛ぶのもスクロールも速い)
   * @returns 着地とスクロールが終わるまでの時間(ms)。次の段は、これより後に送ること
   */
  playLevel(level, scale = 1) {
    this.#lastPlayedLevel = level;
    const canFly = !this.#prefersReducedMotion() && typeof Element.prototype.animate === 'function';

    // 飛び立つ位置と見た目は、山を積む前に測っておく
    const launches = [];
    this.#entries.forEach((entry, team) => {
      if (level >= entry.answers.length) {
        return;
      }
      const { answerBox, answerText } = this.#cards[team];
      const boxStyle = getComputedStyle(answerBox);
      const textStyle = getComputedStyle(answerText);
      launches.push({
        team,
        text: entry.answers[level],
        from: this.#rectInBoard(answerBox),
        fromLook: {
          fontSize: textStyle.fontSize,
          color: textStyle.color,
          backgroundColor: boxStyle.backgroundColor, // 札の中の回答の面の色から飛び立つ
          borderRadius: boxStyle.borderTopLeftRadius,
        },
      });
    });
    if (launches.length === 0) {
      return 0;
    }

    // 山に、全チームぶんの置き場を先に作る(チームの順に、下から上へ)
    for (const launch of launches) {
      launch.item = this.#createPileItem(launch.text, this.#elements.pile.children.length);
      if (canFly) {
        launch.item.style.visibility = 'hidden'; // 着地するまでは、飛んでいる枠が代わりを務める
      }
      this.#elements.pile.append(launch.item);
      this.#fitItem(launch.item); // 飛び先の文字の大きさは、収まるように小さくしたあとのものにする
    }
    const shift = this.#shift; // 1段ぶん置き終わるまでは、山を動かさない

    for (const launch of launches) {
      this.#nextAnswer[launch.team] = level + 1;
      this.#releaseCard(launch.team, scale);
    }

    const isFinal = level >= this.#levelCount - 1;
    const wait = this.#scheduleScroll(isFinal, canFly, scale);

    if (!canFly) {
      this.#playLanding();
      return wait;
    }
    const landing = { played: false }; // 着地の音は、1段につき1回だけ
    for (const launch of launches) {
      const toStyle = getComputedStyle(launch.item);
      this.#fly({
        ...launch,
        landing,
        scale,
        to: this.#destinationRect(launch.item, shift),
        toLook: {
          fontSize: toStyle.fontSize,
          color: toStyle.color,
          backgroundColor: toStyle.backgroundColor,
          borderRadius: toStyle.borderTopLeftRadius,
        },
      });
    }
    return wait;
  }

  /**
   * from 段目から to 段目の手前までを、演出なしでまとめて積む(最初の方の段を、一気に進めるとき)。
   * 札には to 段目の回答の枠が出る(もう無ければ総回答数)。山は、次の段を置ける位置までずらす。
   */
  skipLevels(from, to) {
    const added = [];
    for (let level = from; level < to; level += 1) {
      this.#entries.forEach((entry) => {
        if (level < entry.answers.length) {
          const item = this.#createPileItem(entry.answers[level], this.#elements.pile.children.length);
          this.#elements.pile.append(item);
          added.push(item);
        }
      });
    }
    added.forEach((item) => this.#fitItem(item));
    this.#lastPlayedLevel = to - 1;

    this.#entries.forEach((entry, team) => {
      if (from < entry.answers.length) {
        this.#nextAnswer[team] = Math.min(to, entry.answers.length);
        this.#releaseCard(team, 1, true);
      }
    });
    this.#scheduleScroll(false, false, 1);
    this.#playLanding();
  }

  /** fromLevel 段目から最後までを、演出なしでまとめて積む(最後まで表示・途中から開いたとき) */
  finishInstantly(fromLevel) {
    this.#settleFlights();
    for (const timer of this.#timers) {
      clearTimeout(timer);
    }
    this.#timers.clear();
    clearTimeout(this.#scrollTimer);
    this.#scrollTimer = null;

    const start = Math.max(fromLevel, this.#lastPlayedLevel + 1);
    const added = [];
    for (let level = start; level < this.#levelCount; level += 1) {
      this.#entries.forEach((entry) => {
        if (level < entry.answers.length) {
          const position = this.#elements.pile.children.length;
          const item = this.#createPileItem(entry.answers[level], position);
          this.#elements.pile.append(item);
          added.push(item);
        }
      });
    }
    added.forEach((item) => this.#fitItem(item));
    this.#lastPlayedLevel = this.#levelCount - 1;

    // 全部積み終えたので、札に回答の枠は残らない。灰色になるのは、途中で尽きたチームだけ
    this.#cards.forEach((parts, team) => {
      const total = this.#entries[team].answers.length;
      this.#nextAnswer[team] = total;
      parts.answerText.textContent = '';
      parts.answerBox.classList.add('is-away');
      parts.card.classList.toggle('is-empty', !this.#survivors.has(team));
      this.#fillCount(parts, total);
    });
    this.#showTopOfPile();
  }

  /**
   * 結果を出す。最後まで残ったチーム(1位で、1つ以上回答したチーム)の札を黄色にする。
   * @param ranking ScoreRanking.rank() の結果
   */
  showResults(ranking) {
    this.#entries.forEach((entry, index) => {
      const result = ranking.get(entry.id);
      const { card } = this.#cards[index];
      if (result.isWinner) {
        card.classList.remove('is-empty');
        card.classList.add('is-winner');
      }
    });
    this.#play('./Audio/pachipachi.mp3');
    this.#scheduleStripes();
  }

  // ---------- 組み立て ----------

  // 回答が尽きて脱落する段(そのチームの最後の回答の段)と、その1つ前の段
  #findDropoutLevels(entries, levelCount) {
    const levels = new Set();
    for (const entry of entries) {
      const last = entry.answers.length - 1;
      if (last >= 0 && last < levelCount - 1) {
        levels.add(last);
        if (last > 0) {
          levels.add(last - 1);
        }
      }
    }
    return levels;
  }

  // 最後の段まで回答があるチーム(回答が1つも無いときは、該当なし)
  #findSurvivors(entries, levelCount) {
    const survivors = new Set();
    if (levelCount === 0) {
      return survivors;
    }
    entries.forEach((entry, team) => {
      if (entry.answers.length === levelCount) {
        survivors.add(team);
      }
    });
    return survivors;
  }

  #createCard(entry, index) {
    const card = document.createElement('li');
    card.className = 'team-card';
    card.style.setProperty('--i', String(index)); // 登場の順番(ポップアップの時間差に使う)

    const name = document.createElement('div');
    name.className = 'team-card-name';
    const nameText = document.createElement('span');
    nameText.textContent = entry.teamName;
    name.append(nameText);

    const body = document.createElement('div');
    body.className = 'team-card-body';
    const answerBox = document.createElement('div');
    answerBox.className = 'team-card-answer';
    const answerText = document.createElement('span');
    answerText.className = 'team-card-answer-text';
    answerText.textContent = entry.answers.length > 0 ? entry.answers[0] : '';
    answerBox.append(answerText);
    // 回答が尽きたあと、回答の枠の代わりに出す総回答数
    const countBox = document.createElement('div');
    countBox.className = 'team-card-count';
    body.append(answerBox, countBox);

    card.append(name, body);
    if (entry.answers.length === 0) {
      card.classList.add('is-empty'); // 最初から回答が無いチーム
      answerBox.classList.add('is-away');
    }
    const cardParts = { card, answerBox, answerText, countBox, nameBox: name, nameText };
    if (entry.answers.length === 0) {
      this.#fillCount(cardParts, 0);
    }
    return cardParts;
  }

  // 受付中の札: チーム名と、「？？？」の入った回答の枠(回答の中身は、まだ出さない)
  #createWaitingCard(entry, index) {
    const parts = this.#createCard({ teamName: entry.teamName, answers: [PileBoard.PLACEHOLDER] }, index);
    parts.card.classList.toggle('is-waiting', !entry.answered);
    return parts;
  }

  // 山の中の1つ。下から数えて偶数番目は赤、奇数番目は白(隣どうしが必ず違う色になる)
  #createPileItem(text, position) {
    const item = document.createElement('li');
    item.className = 'pile-item';
    item.classList.add(position % 2 === 0 ? 'is-red' : 'is-white');

    const label = document.createElement('span');
    label.className = 'pile-item-text';
    label.textContent = text;
    item.append(label);
    return item;
  }

  // ---------- 札の更新 ----------

  // 回答の枠が札を離れたあとの札: 枠ごと無くなり、次の回答があれば新しい枠が出る。
  // もう無ければ灰色にする(最後まで残るチームは、灰色にせず、結果の黄色を待つ)
  // scale: 動きの長さの倍率 / immediate: 待たずに、すぐ次の枠(か総回答数)を出す
  #releaseCard(team, scale = 1, immediate = false) {
    const parts = this.#cards[team];
    const { card, answerBox, answerText } = parts;
    const answers = this.#entries[team].answers;
    const next = this.#nextAnswer[team];

    answerBox.classList.add('is-away');
    answerText.textContent = '';
    if (next >= answers.length) {
      card.classList.toggle('is-empty', !this.#survivors.has(team));
      // 回答の枠が離れたあと、その場所に総回答数を出す
      if (this.#prefersReducedMotion() || immediate) {
        this.#fillCount(parts, answers.length);
        return;
      }
      const timer = setTimeout(() => {
        this.#timers.delete(timer);
        this.#fillCount(parts, answers.length);
        this.#popIn(parts.countBox);
      }, Math.round(PileBoard.REFILL_DELAY_MS * scale));
      this.#timers.add(timer);
      return;
    }
    const show = () => {
      answerText.textContent = answers[next];
      answerBox.classList.remove('is-away');
      fitText(answerBox, answerText);
    };
    if (this.#prefersReducedMotion() || immediate) {
      show();
      return;
    }
    const timer = setTimeout(() => {
      this.#timers.delete(timer);
      show();
      this.#popIn(answerBox);
    }, Math.round(PileBoard.REFILL_DELAY_MS * scale));
    this.#timers.add(timer);
  }

  // ---------- 1位が出たあと: 山が赤と白の縞になる ----------

  // 1位が出たあとの演出(順番に): 文字が消える → 隙間が詰まって縞になる
  #scheduleStripes() {
    if (this.#elements.pile.children.length === 0) {
      return;
    }
    this.#clearStripeTimers();
    if (this.#prefersReducedMotion()) {
      this.#applyStripes(false);
      return;
    }

    this.#later(PileBoard.STRIPE_DELAY_MS, () => this.#elements.pile.classList.add('is-fading'));
    this.#later(PileBoard.STRIPE_DELAY_MS + PileBoard.STRIPE_FADE_MS, () => this.#applyStripes(true));
  }

  #later(ms, action) {
    const timer = setTimeout(() => {
      this.#stripeTimers.delete(timer);
      action();
    }, ms);
    this.#stripeTimers.add(timer);
  }

  #clearStripeTimers() {
    for (const timer of this.#stripeTimers) {
      clearTimeout(timer);
    }
    this.#stripeTimers.clear();
  }

  /**
   * 隙間を0にして、角を四角くする(CSSの is-striped)。
   * 隙間が詰まると山が低くなるので、山の位置も同じ動きでずらして、
   * 山の一番上が画面の一番上についたまま、下から上へ向かって上下がつながるようにする。
   */
  #applyStripes(animate) {
    const { pile, pileViewport } = this.#elements;
    const first = pile.firstElementChild;
    if (!first) {
      return;
    }

    // 詰まったあとの山の高さから、ずらす量を決める(画面より低くなるなら、ずらさない)
    const itemHeight = Number.parseFloat(getComputedStyle(first).height); // offsetHeight は整数に丸まるので、使わない
    const packedHeight = pile.children.length * itemHeight;
    let target = this.#shift;
    if (this.#shiftMode === 'top') {
      target = Math.max(0, packedHeight - pileViewport.clientHeight);
      this.#shiftMode = target > 0 ? 'top' : 'none';
    }

    // 隙間・余白・位置は、同じ時間・同じ動きで変える
    const motion = `${PileBoard.STRIPE_MS}ms cubic-bezier(0.45, 0.05, 0.2, 1)`;
    pile.style.transition = animate ? `transform ${motion}, row-gap ${motion}, padding ${motion}` : 'none';
    pile.classList.add('is-fading', 'is-striped');
    this.#shift = target;
    pile.style.transform = target > 0 ? `translateY(${target}px)` : '';

    if (animate) {
      this.#later(PileBoard.STRIPE_MS + 50, () => {
        pile.style.transition = '';
      });
    } else {
      void pile.offsetHeight;
      pile.style.transition = '';
    }
  }

  #resetStripes() {
    const { pile } = this.#elements;
    this.#clearStripeTimers();
    pile.classList.remove('is-fading', 'is-striped');
    pile.style.transition = '';
  }

  // ---------- 長い文字を収める ----------

  #fitItem(item) {
    fitText(item, item.firstElementChild);
  }

  #fitCards() {
    for (const { answerBox, answerText, nameBox, nameText } of this.#cards) {
      fitText(nameBox, nameText);
      fitText(answerBox, answerText);
    }
  }

  // 画面の大きさが変わったとき: 大きさに合わせて、文字の大きさを取り直す
  #refitSoon() {
    if (this.#refitFrame !== null) {
      return;
    }
    this.#refitFrame = requestAnimationFrame(() => {
      this.#refitFrame = null;
      this.#fitCards();
      for (const item of this.#elements.pile.children) {
        this.#fitItem(item);
      }
    });
  }

  // 総回答数を札に入れて、回答の枠の代わりに見せる
  #fillCount({ card, countBox }, total) {
    const number = document.createElement('span');
    number.className = 'team-card-count-number';
    number.textContent = String(total);
    const unit = document.createElement('span');
    unit.className = 'team-card-count-unit';
    unit.textContent = '個';
    countBox.replaceChildren(number, unit);
    card.classList.add('has-count');
  }

  #popIn(element) {
    if (typeof element.animate !== 'function') {
      return;
    }
    element.animate(
      [
        { opacity: 0, transform: 'scale(0.82)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration: 260, easing: 'ease-out' },
    );
  }

  // ---------- 飛ばす ----------

  #fly({ item, text, from, to, fromLook, toLook, landing, scale }) {
    const ghost = document.createElement('div');
    ghost.className = 'fly-box';
    const label = document.createElement('span');
    label.className = 'fly-box-text';
    label.textContent = text;
    ghost.append(label);
    this.#elements.board.append(ghost);

    const frame = (rect, look) => ({
      left: `${rect.left}px`,
      top: `${rect.top}px`,
      width: `${rect.width}px`,
      height: `${rect.height}px`,
      fontSize: look.fontSize,
      color: look.color,
      backgroundColor: look.backgroundColor,
      borderRadius: look.borderRadius,
    });
    const animation = ghost.animate([frame(from, fromLook), frame(to, toLook)], {
      duration: Math.round(PileBoard.FLIGHT_MS * scale),
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      fill: 'forwards',
    });

    const flight = { ghost, item, animation };
    this.#flights.add(flight);
    animation.onfinish = () => {
      this.#land(flight);
      if (!landing.played) {
        landing.played = true;
        this.#playLanding();
      }
    };
    animation.oncancel = () => this.#land(flight);
  }

  // 着地: 飛んでいた札を消して、山の本物を見せる
  #land(flight) {
    if (!this.#flights.delete(flight)) {
      return;
    }
    flight.ghost.remove();
    flight.item.style.visibility = '';
    if (flight.item.isConnected) {
      flight.item.classList.add('is-landed');
    }
  }

  // 飛んでいる最中のものを、すぐ着地させる
  #settleFlights() {
    for (const flight of [...this.#flights]) {
      flight.animation.onfinish = null;
      flight.animation.oncancel = null;
      flight.animation.cancel();
      this.#land(flight);
    }
  }

  #abortAll() {
    this.#clearStripeTimers();
    clearTimeout(this.#scrollTimer);
    this.#scrollTimer = null;
    this.#settleFlights();
    for (const timer of this.#timers) {
      clearTimeout(timer);
    }
    this.#timers.clear();
  }

  // 着地の音。前の音が鳴り終わっていないときは、この段の音は鳴らさない(音が重ならないように)
  #playLanding() {
    const previous = this.#landingAudio;
    if (previous && !previous.paused && !previous.ended) {
      return;
    }
    const audio = previous ?? new Audio('./Audio/den.mp3');
    this.#landingAudio = audio;
    audio.currentTime = 0;
    this.#playAudio(audio);
  }

  // ---------- 山のスクロール ----------

  /**
   * 1段ぶん置いたあとのスクロールを予約する。
   *   ・途中の段: 山の一番上の回答に、次の1つを置く余白が無くなったら、
   *     その回答が画面の一番下に見えるまでスクロールする(画面の上が空いて、次の段を置ける)
   *   ・最後の段: 山が画面より高ければ、山が画面いっぱいに見える位置(山の一番上が画面の一番上)までスクロールする
   * scale は、動きの長さの倍率。
   * @returns 着地とスクロールが終わるまでの時間(ms)
   */
  #scheduleScroll(isFinal, canFly, scale) {
    const { pile, pileViewport } = this.#elements;
    const top = pile.lastElementChild;
    const flightMs = canFly ? Math.round(PileBoard.FLIGHT_MS * scale) : 0;
    const holdMs = Math.round(PileBoard.SCROLL_HOLD_MS * scale);
    if (!top) {
      return flightMs;
    }

    const viewportHeight = pileViewport.clientHeight;
    const topItemY = viewportHeight - pile.offsetHeight + this.#shift + top.offsetTop;
    const gap = parseFloat(getComputedStyle(pile).rowGap) || 0;
    let mode = null;
    if (isFinal) {
      if (pile.offsetHeight > viewportHeight) {
        mode = 'top';
      }
    } else if (topItemY < top.offsetHeight + gap) {
      mode = 'bottom';
    }
    if (mode === null) {
      return flightMs;
    }

    const target = this.#shiftFor(mode);
    if (Math.abs(target - this.#shift) < 1) {
      this.#shiftMode = mode;
      return flightMs;
    }
    if (!canFly) {
      this.#shiftMode = mode;
      this.#applyShift(target, { animate: false });
      return 0;
    }
    const distance = Math.abs(target - this.#shift);
    const duration = Math.round(
      Math.min(PileBoard.SCROLL_MAX_MS, Math.max(PileBoard.SCROLL_MIN_MS, (distance / viewportHeight) * 700)) * scale,
    );
    clearTimeout(this.#scrollTimer);
    this.#scrollTimer = setTimeout(() => {
      this.#scrollTimer = null;
      this.#shiftMode = mode;
      this.#applyShift(target, { animate: true, duration });
    }, flightMs + holdMs);
    return flightMs + holdMs + duration;
  }

  // mode ごとの、山を下へずらす量(px)
  #shiftFor(mode) {
    const { pile, pileViewport } = this.#elements;
    const top = pile.lastElementChild;
    if (mode === 'none' || !top) {
      return 0;
    }
    if (mode === 'top') {
      return Math.max(0, pile.offsetHeight - pileViewport.clientHeight);
    }
    // bottom: 一番上の回答の下端が、画面の一番下(山の下の余白の分だけ手前)に来る
    const bottomPadding = parseFloat(getComputedStyle(pile).paddingBottom) || 0;
    return Math.max(0, pile.offsetHeight - top.offsetTop - top.offsetHeight - bottomPadding);
  }

  // 演出なしで、山の一番上が見える位置にする(最後まで表示したとき)
  #showTopOfPile() {
    const { pile, pileViewport } = this.#elements;
    const overflows = pile.offsetHeight > pileViewport.clientHeight;
    this.#shiftMode = overflows ? 'top' : 'none';
    this.#applyShift(this.#shiftFor(this.#shiftMode), { animate: false });
  }

  #resetShift() {
    clearTimeout(this.#scrollTimer);
    this.#scrollTimer = null;
    this.#shiftMode = 'none';
    this.#applyShift(0, { animate: false });
  }

  #applyShift(px, { animate, duration = 0 }) {
    const { pile } = this.#elements;
    this.#shift = px;
    if (animate) {
      pile.style.transition = `transform ${duration}ms cubic-bezier(0.45, 0.05, 0.2, 1)`;
    } else {
      pile.style.transition = 'none';
    }
    pile.style.transform = px > 0 ? `translateY(${px}px)` : '';
    if (!animate) {
      void pile.offsetHeight; // 動かさずに反映させてから、元に戻す
      pile.style.transition = '';
    }
  }

  // 積んだ item が、ずらし終わったあとに来る位置(盤面の左上からの座標)
  #destinationRect(item, shift) {
    const { pile, pileViewport } = this.#elements;
    const viewport = this.#rectInBoard(pileViewport);
    return {
      left: viewport.left + pile.offsetLeft + item.offsetLeft,
      top: viewport.top + pileViewport.clientHeight - pile.offsetHeight + shift + item.offsetTop,
      width: item.offsetWidth,
      height: item.offsetHeight,
    };
  }

  #rectInBoard(element) {
    const board = this.#elements.board.getBoundingClientRect();
    const rect = element.getBoundingClientRect();
    return {
      left: rect.left - board.left,
      top: rect.top - board.top,
      width: rect.width,
      height: rect.height,
    };
  }

  // ---------- その他 ----------

  #play(src) {
    this.#playAudio(new Audio(src));
  }

  #playAudio(audio) {
    const result = audio.play();
    if (result && typeof result.catch === 'function') {
      result.catch(() => {}); // 自動再生が許可されていないときは、音なしで進める
    }
  }

  #prefersReducedMotion() {
    if (typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
