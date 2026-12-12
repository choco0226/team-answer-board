/**
 * 回答の入力フォーム(入力チェック・送信・結果メッセージ・受付状態への追従)を担当する。
 * 送信するたびに、登録したチームの回答が1つ追加される。チーム名は入力できない。
 */
export class AnswerForm {
  #answerInput;
  #button;
  #status;
  #api;
  #onUnregistered;
  #onAdded;
  #token = null;
  #isOpen = true;
  #pending = false;

  /**
   * @param options form, api, onUnregistered(サーバーが、この端末を未登録だと言ったとき),
   *                onAdded(回答が追加できたとき。追加した回答の文字を受け取る)
   */
  constructor({ form, api, onUnregistered, onAdded = () => {} }) {
    this.#answerInput = form.elements.answer;
    this.#button = form.querySelector('button[type="submit"]');
    this.#status = form.querySelector('.form-status');
    this.#api = api;
    this.#onUnregistered = onUnregistered;
    this.#onAdded = onAdded;

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.#submit();
    });
  }

  /** 登録したチームのトークンを受け取る(以後の回答は、このチームとして送られる) */
  setToken(token) {
    this.#token = token;
  }

  /** 受付中なら入力できる。締め切られたら入力欄と送信ボタンを無効にする */
  setOpen(isOpen) {
    this.#isOpen = isOpen;
    this.#syncDisabled();
  }

  /** 次の問題が始まったとき、入力中の回答とメッセージを消す */
  reset() {
    this.#answerInput.value = '';
    this.#showStatus('', '');
  }

  async #submit() {
    if (this.#pending || !this.#isOpen || this.#token === null) {
      return;
    }

    const answer = this.#answerInput.value.trim();
    if (answer === '') {
      this.#showStatus('error', '回答を入力してください');
      this.#answerInput.focus();
      return;
    }

    this.#setPending(true);
    try {
      const result = await this.#api.submitAnswer(this.#token, answer);
      this.#showResult(result, answer);
    } catch (error) {
      this.#handleError(error);
    } finally {
      this.#setPending(false);
    }
  }

  #showResult(result, answer) {
    if (result.status === 'duplicate') {
      this.#showStatus('error', 'その回答は、すでに送信済みです');
      this.#answerInput.focus();
      return;
    }

    // 続けて次の回答を入力できるように、回答欄を空にして戻る
    this.#answerInput.value = '';
    this.#onAdded(answer);
    this.#showStatus('success', `回答を追加しました(${result.count}個目)`);
    this.#answerInput.focus();
  }

  #handleError(error) {
    if (error.status === 401) {
      this.#onUnregistered();
      return;
    }
    this.#showStatus('error', error.message);
  }

  #setPending(isPending) {
    this.#pending = isPending;
    this.#syncDisabled();
    if (isPending) {
      this.#showStatus('', '送信しています…');
    }
  }

  #syncDisabled() {
    this.#button.disabled = !this.#isOpen || this.#pending;
    this.#answerInput.disabled = !this.#isOpen;
  }

  #showStatus(state, message) {
    this.#status.dataset.state = state;
    this.#status.textContent = message;
  }
}
