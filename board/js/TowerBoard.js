/**
 * 班ごとの「塔」を横に並べて、回答を下から積み上げて見せる。
 *
 *   ・塔の下に班名(名札)を固定して置く。画面が上へスクロールしても班名は見える
 *   ・1段(level)ごとに、各班の塔の一番上へ回答を1つずつ積む(回答が足りない班は積まない)
 *   ・積むたびに、画面を一番上(いま積んだ段)へスクロールして追いかける
 *   ・最後に結果(順位と正解数)を名札に出す。それまでは、どの班が多いか決め手を出さない
 *
 * 内容はすべて textContent で入れるので、入力された文字がHTMLとして解釈されることはない。
 */
export class TowerBoard {
  static MIN_ROWS_PER_SCREEN = 5; // 画面に収まる段数の下限(段が少ないときも、塔を大きくしすぎない)
  static MAX_ROWS_PER_SCREEN = 9; // 画面に収まる段数の上限(これより高くなったらスクロールする)
  static MIN_ROW_PX = 40;

  #scroll;
  #towers;
  #names;
  #entries = [];
  #stacks = [];
  #nameElements = [];
  #towerElements = [];
  #levelCount = 0;

  /**
   * @param elements scroll(スクロールする枠), towers(塔の一覧), names(名札の一覧)
   */
  constructor({ scroll, towers, names }) {
    this.#scroll = scroll;
    this.#towers = towers;
    this.#names = names;
  }

  /** 一番多い班の回答数(=積み上げる段の数) */
  get levelCount() {
    return this.#levelCount;
  }

  /** 空の塔と名札を作る。表示中(hiddenでない)の状態で呼ぶこと(高さを測るため) */
  build(entries) {
    this.#entries = entries;
    this.#levelCount = entries.reduce((max, entry) => Math.max(max, entry.answers.length), 0);

    for (const container of [this.#towers, this.#names]) {
      container.style.setProperty('--cols', String(Math.max(entries.length, 1)));
    }

    this.#towerElements = entries.map((entry, index) => this.#createTower(index));
    this.#stacks = this.#towerElements.map((tower) => tower.querySelector('.tower-stack'));
    this.#nameElements = entries.map((entry) => this.#createName(entry));

    this.#towers.replaceChildren(...this.#towerElements);
    this.#names.replaceChildren(...this.#nameElements);
    this.#fitRowHeight();
    this.#jumpTo(0);
  }

  clear() {
    this.#entries = [];
    this.#stacks = [];
    this.#nameElements = [];
    this.#towerElements = [];
    this.#levelCount = 0;
    this.#towers.replaceChildren();
    this.#names.replaceChildren();
  }
  /**
   * level 段目(0が一番下)の回答を、各班の塔の一番上に積む。
   * 積んだあと、画面を一番上へスクロールして追いかける。
   */
  addLevel(level) {
    const heightBefore = this.#scroll.scrollHeight;
    const topBefore = this.#scroll.scrollTop;

    this.#stackLevel(level, false);
    this.#followTop(heightBefore, topBefore);
  }

  /** fromLevel 段目から最後までを、演出なしでまとめて積む */
  addRemainingLevels(fromLevel) {
    for (let level = fromLevel; level < this.#levelCount; level += 1) {
      this.#stackLevel(level, true);
    }
    this.#jumpTo(0);
  }

  /**
   * 結果を名札に出し、優勝した班の塔を強調する。
   * @param ranking ScoreRanking.rank() の結果
   */
  showResults(ranking) {
    this.#entries.forEach((entry, index) => {
      const result = ranking.get(entry.id);
      const name = this.#nameElements[index];
      const resultElement = name.querySelector('.tower-result');
      resultElement.textContent = `${result.rank}位・${result.score}個`;
      resultElement.hidden = false;

      name.classList.toggle('is-winner', result.isWinner);
      this.#towerElements[index].classList.toggle('is-winner', result.isWinner);
      const pachipachiSound = new Audio("./Audio/pachipachi.mp3");
      pachipachiSound.currentTime = 0;
      pachipachiSound.play();
    });
  }

  #stackLevel(level, instant) {
    const audio = new Audio("./Audio/den.mp3");

    this.#entries.forEach((entry, teamIndex) => {
      if (level < entry.answers.length) {
        this.#stacks[teamIndex].append(this.#createRow(entry.answers[level], teamIndex, instant));
        audio.currentTime = 0;
        audio.play();
      }
    });
  }

  #createTower(teamIndex) {
    const tower = document.createElement('li');
    tower.className = 'tower';
    tower.style.setProperty('--c', String(teamIndex));

    // 先頭の要素が一番下になる(CSSの column-reverse)。あとから積んだものが上に載る
    const stack = document.createElement('ul');
    stack.className = 'tower-stack';
    tower.append(stack);
    return tower;
  }

  #createRow(answer, teamIndex, instant) {
    const row = document.createElement('li');
    row.className = 'tower-row';
    row.style.setProperty('--c', String(teamIndex));
    if (instant) {
      row.classList.add('is-instant');
    }

    const text = document.createElement('span');
    text.className = 'tower-row-text';
    text.textContent = answer;
    row.append(text);
    return row;
  }

  #createName(entry) {
    const name = document.createElement('li');
    name.className = 'tower-name';

    const text = document.createElement('span');
    text.className = 'tower-name-text';
    text.textContent = entry.teamName;

    const result = document.createElement('span');
    result.className = 'tower-result';
    result.hidden = true;

    name.append(text, result);
    return name;
  }

  // 一番高い塔が、画面に収まる段数(5〜9段)で表示されるように、1段の高さを決める
  #fitRowHeight() {
    const rowsOnScreen = Math.min(
      Math.max(this.#levelCount + 1, TowerBoard.MIN_ROWS_PER_SCREEN),
      TowerBoard.MAX_ROWS_PER_SCREEN,
    );
    const available = this.#scroll.clientHeight;
    if (available <= 0) {
      return; // 高さを測れないときは、CSSの既定値を使う
    }
    const pitch = Math.max(Math.floor(available / rowsOnScreen), TowerBoard.MIN_ROW_PX);
    this.#towers.style.setProperty('--row-h', `${pitch}px`);
  }

  /**
   * 段を積んで内容が高くなった分だけ、いったん見た目の位置を保ち(古い段が動かない)、
   * そこから一番上までなめらかにスクロールする。
   */
  #followTop(heightBefore, topBefore) {
    const grew = this.#scroll.scrollHeight - heightBefore;
    if (grew <= 0) {
      return;
    }
    this.#scroll.scrollTop = topBefore + grew;
    this.#scrollToTop();
  }

  #scrollToTop() {
    if (typeof this.#scroll.scrollTo !== 'function') {
      this.#scroll.scrollTop = 0;
      return;
    }
    let behavior = 'smooth';
    if (this.#prefersReducedMotion()) {
      behavior = 'auto';
    }
    this.#scroll.scrollTo({ top: 0, behavior });
  }

  #jumpTo(top) {
    this.#scroll.scrollTop = top;
  }

  #prefersReducedMotion() {
    if (typeof window.matchMedia !== 'function') {
      return false;
    }
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
}
