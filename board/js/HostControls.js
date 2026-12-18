import { PHASE } from './phases.js';

// 状態ごとに出すボタン
const VISIBLE_BUTTONS = {
  [PHASE.COLLECTING]: ['reveal', 'next', 'wipe'],
  [PHASE.GRADING]: ['reveal', 'hide', 'next', 'wipe'],
  [PHASE.REVEALED]: ['hide', 'next', 'wipe'],
  [PHASE.STANDINGS]: ['start', 'wipe'], // 最終問の上位を伏せている間は、start の代わりに top を出す
};
const ALL_BUTTONS = ['reveal', 'hide', 'skip', 'top', 'next', 'start', 'wipe'];

/**
 * 進行の操作を担当する。
 *
 *   受付を締め切る → 採点中 / 採点完了 → 回答を表示 → (積み上げ発表) → 次の問題へ(ここまでの得点) → 次の問題を始める
 *
 * スペースキーは「次に進む」操作になる。
 *   受付中 = 受付を締め切る / 採点完了 = 回答を表示 / 発表中 = 最後まで表示 /
 *   発表のあと = 得点へ / 得点の表示中 = 次の問題を始める
 * 押し間違い(連打)で一気に進んでしまわないよう、状態が変わった直後のスペースキーは無視する。
 * 採点中(判定待ちが残っている)のまま回答を表示するときや、回答が失われる(得点に入らない)ときは、確認ダイアログを出す。
 * 「全データを消す」は、リハーサルのあとなど、最初からやり直すためのもの(確認ダイアログを出す)。
 * 操作バーは、しばらく操作しないと隠れる。また、積み上げの発表中は出さず、全部終わってから出す
 * (発表中も、スペースキーで最後まで表示できる)。
 */
export class HostControls {
  static IDLE_MS = 3000;
  static KEY_GUARD_MS = 700;

  #body;
  #hint;
  #buttons;
  #api;
  #dialog;
  #onSkip;
  #onRevealTop;
  #onWiped;
  #topHold = null; // 最終問の上位の発表: 'playing' / 'ready' / null
  #phase = PHASE.COLLECTING;
  #round = 1;
  #pendingCount = 0;
  #playing = false;
  #busy = false;
  #lastChangeAt = 0;
  #idleTimer = null;

  /**
   * @param parts body, hint, buttons{reveal,hide,skip,top,next,start,wipe}, api, dialog,
   *              onSkip(), onRevealTop(), onWiped()(全データを消したあと。省略可)
   */
  constructor({ body, hint, buttons, api, dialog, onSkip, onRevealTop, onWiped = () => {} }) {
    this.#body = body;
    this.#hint = hint;
    this.#buttons = buttons;
    this.#api = api;
    this.#dialog = dialog;
    this.#onSkip = onSkip;
    this.#onRevealTop = onRevealTop;
    this.#onWiped = onWiped;

    buttons.reveal.addEventListener('click', () => this.#requestReveal());
    buttons.hide.addEventListener('click', () => this.#run(() => this.#api.hide()));
    buttons.skip.addEventListener('click', () => this.#onSkip());
    buttons.top.addEventListener('click', () => this.#onRevealTop());
    buttons.next.addEventListener('click', () => this.#requestNext());
    buttons.start.addEventListener('click', () => this.#run(() => this.#api.start()));
    buttons.wipe.addEventListener('click', () => this.#confirmWipe());

    document.addEventListener('keydown', (event) => this.#onKeydown(event));
    for (const type of ['pointermove', 'pointerdown', 'keydown']) {
      document.addEventListener(type, () => this.#wake());
    }

    this.#refresh();
    this.#wake();
  }

  /** サーバーから最新の状態が届いたとき、ボタンとヒントを合わせる */
  update({ phase, round, pendingCount }) {
    if (phase !== this.#phase) {
      this.#lastChangeAt = Date.now();
    }
    // 採点が終わったとき: 操作バーを出し、直後のスペースキーは無視する(判定担当の操作と重なって、勢いで進まないため)
    const gradingDone =
      phase === PHASE.GRADING && this.#phase === PHASE.GRADING && this.#pendingCount > 0 && pendingCount === 0;
    if (gradingDone) {
      this.#lastChangeAt = Date.now();
      this.#wake();
    }
    this.#phase = phase;
    this.#round = round;
    this.#pendingCount = pendingCount;
    this.#refresh();
  }

  /** 積み上げの発表中かどうかが変わったとき */
  setPlaying(isPlaying) {
    if (isPlaying !== this.#playing) {
      this.#lastChangeAt = Date.now();
    }
    const finished = this.#playing && !isPlaying;
    this.#playing = isPlaying;
    this.#refresh();
    if (finished) {
      this.#wake(); // 発表が終わったら、操作バーを出す(しばらく操作しなければ、また隠れる)
    }
  }

  /** 最終問の上位の発表の状態が変わったとき */
  setTopHold(state) {
    if (state === this.#topHold) {
      return;
    }
    this.#topHold = state;
    this.#lastChangeAt = Date.now();
    this.#refresh();
    if (state === 'ready') {
      this.#wake();
    }
  }

  #refresh() {
    const visible = VISIBLE_BUTTONS[this.#phase];
    for (const name of ALL_BUTTONS) {
      this.#buttons[name].hidden = !visible.includes(name);
    }
    this.#buttons.skip.hidden = !this.#playing;
    const holding = this.#phase === PHASE.STANDINGS && this.#topHold !== null;
    this.#buttons.top.hidden = !(holding && this.#topHold === 'ready');
    if (holding) {
      this.#buttons.start.hidden = true;
    }
    this.#buttons.reveal.textContent = this.#revealLabel();
    this.#buttons.hide.textContent = this.#phase === PHASE.GRADING ? '受付に戻す' : '回答を隠す';
    this.#body.classList.toggle('is-playing', this.#playing);
    this.#buttons.start.textContent = `第${this.#round + 1}問を始める`;
    this.#showHint('', this.#hintText());
  }

  // 受付中は、回答を表示せず、受付を締め切って採点中(採点完了)になる
  #revealLabel() {
    if (this.#phase === PHASE.COLLECTING) {
      return '受付を締め切る';
    }
    return '回答を表示';
  }

  #hintText() {
    if (this.#playing) {
      return 'スペースキーで最後まで表示';
    }
    if (this.#phase === PHASE.STANDINGS && this.#topHold !== null) {
      return this.#topHold === 'ready' ? 'スペースキーで上位を発表' : '';
    }
    if (this.#phase === PHASE.STANDINGS) {
      return `スペースキーで第${this.#round + 1}問を始める`;
    }
    if (this.#phase === PHASE.GRADING) {
      if (this.#pendingCount > 0) {
        return `採点中: 判定待ち ${this.#pendingCount}件(スペースキーで、判定待ちを数えずに表示)`;
      }
      return '採点完了: スペースキーで回答を表示';
    }

    let text = 'スペースキーで受付を締め切る';
    if (this.#phase === PHASE.REVEALED) {
      text = 'スペースキーで得点を表示';
    }
    if (this.#pendingCount > 0) {
      text += ` / 判定待ち ${this.#pendingCount}件`;
    }
    return text;
  }

  #onKeydown(event) {
    // ダイアログが開いている間は、スペースキーで進行を動かさない
    if (this.#dialog.isOpen) {
      return;
    }
    if (event.code !== 'Space') {
      return;
    }
    // ボタンにフォーカスがあるときは、ボタン自身のクリック動作に任せる
    if (event.target instanceof HTMLButtonElement) {
      return;
    }
    event.preventDefault();

    if (Date.now() - this.#lastChangeAt < HostControls.KEY_GUARD_MS) {
      return;
    }
    this.#advance();
  }

  // スペースキーで「次に進む」
  #advance() {
    if (this.#playing) {
      this.#onSkip();
      return;
    }
    if (this.#phase === PHASE.COLLECTING || this.#phase === PHASE.GRADING) {
      this.#requestReveal();
      return;
    }
    if (this.#phase === PHASE.REVEALED) {
      this.#requestNext();
      return;
    }
    // 最終問の上位を伏せている間は、次の問題へ進まない
    if (this.#topHold !== null) {
      if (this.#topHold === 'ready') {
        this.#onRevealTop();
      }
      return;
    }
    this.#run(() => this.#api.start());
  }

  // 受付中は、そのまま送る(サーバーが採点中にする)。
  // 採点中に判定待ちが残ったまま表示すると、その回答は数えずに発表されるので、確認する
  async #requestReveal() {
    if (this.#phase !== PHASE.GRADING || this.#pendingCount === 0) {
      this.#run(() => this.#api.reveal());
      return;
    }
    const confirmed = await this.#dialog.ask({
      title: '判定待ちの回答があります',
      message: `判定待ちが${this.#pendingCount}件あります。このまま表示すると、その回答は数えずに発表されます。`,
      confirmLabel: 'このまま表示',
      cancelLabel: '採点を待つ',
    });
    if (confirmed) {
      this.#run(() => this.#api.reveal());
    }
  }

  // 回答を表示していないまま、または判定待ちを残したまま次へ進むと、その回答は得点に入らない
  async #requestNext() {
    const warning = this.#nextWarning();
    if (warning === null) {
      this.#run(() => this.#api.next());
      return;
    }
    const confirmed = await this.#dialog.ask({
      title: warning.title,
      message: warning.message,
      confirmLabel: 'このまま次へ',
      cancelLabel: 'キャンセル',
    });
    if (confirmed) {
      this.#run(() => this.#api.next());
    }
  }

  #nextWarning() {
    if (this.#phase === PHASE.COLLECTING || this.#phase === PHASE.GRADING) {
      return {
        title: 'まだ回答を表示していません',
        message: 'この問題の回答は、得点に入らないまま次へ進みます。',
      };
    }
    if (this.#pendingCount > 0) {
      return {
        title: '判定待ちの回答があります',
        message: `判定待ちが${this.#pendingCount}件あります。判定しないまま次へ進むと、その回答は数えません。`,
      };
    }
    return null;
  }

  // 登録・回答・得点がすべて消えるので、必ず確認する
  async #confirmWipe() {
    const confirmed = await this.#dialog.ask({
      title: '全データを消しますか?',
      message:
        'チームの登録・回答・得点がすべて消えます。参加者は、チーム名の登録からやり直しになります。この操作は元に戻せません。',
      confirmLabel: '全部消す',
      cancelLabel: 'キャンセル',
    });
    if (confirmed) {
      await this.#run(() => this.#api.wipe());
      this.#onWiped();
    }
  }

  async #run(action) {
    if (this.#busy) {
      return;
    }
    this.#setBusy(true);
    try {
      await action();
    } catch (error) {
      this.#showHint('error', error.message);
    } finally {
      this.#setBusy(false);
    }
  }

  #setBusy(isBusy) {
    this.#busy = isBusy;
    for (const name of ALL_BUTTONS) {
      this.#buttons[name].disabled = isBusy;
    }
  }

  #showHint(state, message) {
    this.#hint.dataset.state = state;
    this.#hint.textContent = message;
  }

  #wake() {
    this.#body.classList.remove('is-idle');
    clearTimeout(this.#idleTimer);
    this.#idleTimer = setTimeout(() => {
      // ダイアログを操作している間は、マウスカーソルを隠さない
      if (!this.#dialog.isOpen) {
        this.#body.classList.add('is-idle');
      }
    }, HostControls.IDLE_MS);
  }
}
