const VERDICT_LABELS = {
  correct: '正解',
  incorrect: '不正解',
  pending: '判定待ち',
};

const TABS = ['pending', 'decided', 'key'];

/**
 * 判定用の画面の表示を担当する。
 * 内容はすべて textContent で入れるので、入力された文字がHTMLとして解釈されることはない。
 */
export class JudgeView {
  static MESSAGE_MS = 5000;

  #elements;
  #onDecide;
  #busy = false;
  #messageTimer = null;

  /**
   * @param elements round, question, connection, notice, message, pendingCount,
   *                 tabs{pending,decided,key}, panels{pending,decided,key},
   *                 pendingList, pendingEmpty, decidedList, decidedEmpty, keyList, keyEmpty
   * @param options  onDecide(id, verdict) 判定ボタンが押されたとき
   */
  constructor(elements, { onDecide }) {
    this.#elements = elements;
    this.#onDecide = onDecide;

    for (const name of TABS) {
      elements.tabs[name].addEventListener('click', () => this.showTab(name));
    }
  }

  showTab(name) {
    for (const tab of TABS) {
      this.#elements.tabs[tab].setAttribute('aria-selected', String(tab === name));
      this.#elements.panels[tab].hidden = tab !== name;
    }
  }

  render(snapshot) {
    const { round, question, notice } = this.#elements;

    round.textContent = `第${snapshot.round}問`;
    this.#renderQuestion(snapshot.question);

    notice.hidden = !snapshot.closed;
    notice.textContent = '次の問題の準備中です。次の問題が始まると、判定待ちの回答がここに出ます。';

    this.#renderPending(snapshot.pending);
    this.#renderDecided(snapshot.decided);
    this.#renderKey(snapshot.keyList);
    this.#syncBusy();
  }

  showConnection(state) {
    const labels = {
      connecting: '接続しています…',
      connected: 'リアルタイム更新中',
      disconnected: '再接続しています…',
      denied: '認証できません',
    };
    this.#elements.connection.dataset.state = state;
    this.#elements.connection.textContent = labels[state];
  }

  /** 認証できなかったとき、理由と対処を案内する */
  showDenied() {
    this.showConnection('denied');
    this.#elements.notice.hidden = false;
    this.#elements.notice.textContent =
      'この端末は、判定用として認証されていません。サーバーの起動時に表示された「判定用の端末」のURL(…/judge/#key=…)で、開き直してください。';
  }

  /** 判定の送信中は、ボタンを押せないようにする(二重に送らないため) */
  setBusy(isBusy) {
    this.#busy = isBusy;
    this.#syncBusy();
  }

  /** 操作に失敗したときなどのメッセージを、しばらく出す */
  showMessage(text) {
    const { message } = this.#elements;
    message.textContent = text;
    message.hidden = false;
    clearTimeout(this.#messageTimer);
    this.#messageTimer = setTimeout(() => {
      message.hidden = true;
    }, JudgeView.MESSAGE_MS);
  }

  #renderQuestion(question) {
    const element = this.#elements.question;
    if (question === null || question.title === '') {
      element.hidden = true;
      return;
    }
    element.hidden = false;
    element.textContent = question.title;
  }

  #renderPending(pending) {
    const { pendingList, pendingEmpty, pendingCount } = this.#elements;
    pendingList.replaceChildren(...pending.map((item) => this.#createPendingCard(item)));
    pendingEmpty.hidden = pending.length > 0;

    pendingCount.hidden = pending.length === 0;
    pendingCount.textContent = String(pending.length);
  }

  #renderDecided(decided) {
    const { decidedList, decidedEmpty } = this.#elements;
    decidedList.replaceChildren(...decided.map((item) => this.#createDecidedCard(item)));
    decidedEmpty.hidden = decided.length > 0;
  }

  #renderKey(keyList) {
    const { keyList: list, keyEmpty } = this.#elements;
    list.replaceChildren(
      ...keyList.map((answer) => {
        const item = document.createElement('li');
        item.className = 'key-item';
        item.textContent = answer;
        return item;
      }),
    );
    keyEmpty.hidden = keyList.length > 0;
  }

  // 判定待ちの回答: 回答・同じチームのこれまでの回答・正誤のボタン
  #createPendingCard(item) {
    const card = document.createElement('li');
    card.className = 'card';

    const team = document.createElement('span');
    team.className = 'card-team';
    team.textContent = item.teamName;

    const answer = document.createElement('p');
    answer.className = 'card-answer';
    answer.textContent = item.text;

    const actions = document.createElement('div');
    actions.className = 'card-actions';
    actions.append(
      this.#createButton('不正解', 'btn btn-wrong', () => this.#onDecide(item.id, 'incorrect')),
      this.#createButton('正解', 'btn btn-right', () => this.#onDecide(item.id, 'correct')),
    );

    card.append(team, answer, this.#createHistory(item.history), actions);
    return card;
  }

  // 同じチームがこれまでに送った回答(重複した回答を、二重に正解にしないための手がかり)
  #createHistory(history) {
    const box = document.createElement('div');
    box.className = 'history';

    const title = document.createElement('p');
    title.className = 'history-title';
    title.textContent = 'このチームのこれまでの回答';
    box.append(title);

    if (history.length === 0) {
      const none = document.createElement('p');
      none.className = 'history-empty';
      none.textContent = 'ほかの回答はまだありません';
      box.append(none);
      return box;
    }

    const list = document.createElement('ul');
    list.className = 'history-list';
    list.append(...history.map((entry) => this.#createChip(entry)));
    box.append(list);
    return box;
  }

  #createChip(entry) {
    const chip = document.createElement('li');
    chip.className = `chip chip-${entry.verdict}`;

    const text = document.createElement('span');
    text.className = 'chip-text';
    text.textContent = this.#chipText(entry);

    const tag = document.createElement('span');
    tag.className = 'chip-tag';
    tag.textContent = VERDICT_LABELS[entry.verdict];

    chip.append(text, tag);
    return chip;
  }

  // 正解リストの表記が違うときは「送られた表記 → 正解リストの表記」と見せる
  #chipText(entry) {
    if (entry.canonical === null) {
      return entry.text;
    }
    return `${entry.text} → ${entry.canonical}`;
  }

  // 判定済みの回答: 取り消して、判定待ちに戻せる
  #createDecidedCard(item) {
    const card = document.createElement('li');
    card.className = 'card card-decided';

    const team = document.createElement('span');
    team.className = 'card-team';
    team.textContent = item.teamName;

    const answer = document.createElement('p');
    answer.className = 'card-answer';
    answer.textContent = item.text;

    const tag = document.createElement('span');
    tag.className = 'verdict-tag';
    tag.dataset.verdict = item.verdict;
    tag.textContent = VERDICT_LABELS[item.verdict];

    const undo = this.#createButton('取り消し', 'btn btn-undo', () =>
      this.#onDecide(item.id, 'pending'),
    );

    card.append(team, answer, tag, undo);
    return card;
  }

  #createButton(label, className, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = className;
    button.textContent = label;
    button.disabled = this.#busy;
    button.addEventListener('click', onClick);
    return button;
  }

  #syncBusy() {
    for (const button of document.querySelectorAll('.card button')) {
      button.disabled = this.#busy;
    }
  }
}
