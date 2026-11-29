/**
 * チーム名の登録(入力 → 確認 → 登録)を担当する。
 * 登録するとこの端末ではチーム名を変えられないので、登録前に必ず確認を挟む。
 */
export class RegistrationForm {
  #form;
  #input;
  #joinCodeField;
  #joinCodeInput;
  #joinCodeRequired = false;
  #confirmPanel;
  #confirmName;
  #backButton;
  #joinButton;
  #status;
  #api;
  #onRegistered;
  #pending = false;

  /**
   * @param elements form, joinCodeField(参加コード欄を囲む要素), confirmPanel, confirmName,
   *                 backButton, joinButton, status
   * @param options  api, onRegistered({ token, teamName })
   */
  constructor(
    { form, joinCodeField, confirmPanel, confirmName, backButton, joinButton, status },
    { api, onRegistered },
  ) {
    this.#form = form;
    this.#input = form.elements.teamName;
    this.#joinCodeField = joinCodeField;
    this.#joinCodeInput = form.elements.joinCode;
    this.#confirmPanel = confirmPanel;
    this.#confirmName = confirmName;
    this.#backButton = backButton;
    this.#joinButton = joinButton;
    this.#status = status;
    this.#api = api;
    this.#onRegistered = onRegistered;

    form.addEventListener('submit', (event) => {
      event.preventDefault();
      this.#askConfirmation();
    });
    backButton.addEventListener('click', () => this.#backToInput());
    joinButton.addEventListener('click', () => this.#register());
  }

  /** 参加コードの入力欄を出すかどうか(サーバーが、コードを必要としているとき) */
  setJoinCodeRequired(isRequired) {
    this.#joinCodeRequired = isRequired;
    this.#joinCodeField.hidden = !isRequired;
  }

  /** QRコードから開いたとき、コードを入れておく */
  setJoinCode(code) {
    this.#joinCodeInput.value = code;
  }

  /** 入力欄に、前に使っていたチーム名を入れておく(サーバーが再起動して登録が消えたときなど) */
  prefill(teamName, message = '') {
    this.#input.value = teamName;
    if (message === '') {
      this.#showStatus('', '');
    } else {
      this.#showStatus('error', message);
    }
    this.#backToInput();
  }

  #askConfirmation() {
    const teamName = this.#input.value.trim();
    if (teamName === '') {
      this.#showStatus('error', 'チーム名を入力してください');
      this.#input.focus();
      return;
    }

    if (this.#joinCodeRequired && this.#joinCodeInput.value.trim() === '') {
      this.#showStatus('error', '参加コードを入力してください');
      this.#joinCodeInput.focus();
      return;
    }

    this.#showStatus('', '');
    this.#confirmName.textContent = teamName;
    this.#form.hidden = true;
    this.#confirmPanel.hidden = false;
    this.#backButton.focus();
  }

  #backToInput() {
    this.#confirmPanel.hidden = true;
    this.#form.hidden = false;
    this.#input.focus();
  }

  async #register() {
    if (this.#pending) {
      return;
    }
    this.#setPending(true);
    try {
      const result = await this.#api.register(
        this.#confirmName.textContent,
        this.#joinCodeInput.value.trim(),
      );
      this.#onRegistered({ token: result.token, teamName: result.teamName });
    } catch (error) {
      this.#showStatus('error', error.message);
      this.#backToInput();
      if (error.code === 'bad-join-code') {
        this.#joinCodeInput.focus();
      }
    } finally {
      this.#setPending(false);
    }
  }

  #setPending(isPending) {
    this.#pending = isPending;
    this.#joinButton.disabled = isPending;
    this.#backButton.disabled = isPending;
  }

  #showStatus(state, message) {
    this.#status.dataset.state = state;
    this.#status.textContent = message;
  }
}
