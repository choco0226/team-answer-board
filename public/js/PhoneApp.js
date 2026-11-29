import { PHASE } from './phases.js';

/**
 * スマホ画面全体の流れを担当する。
 *   登録していない端末 → チーム名の登録画面
 *   登録済みの端末     → 回答画面(チーム名は表示するだけで、変更できない)
 */
export class PhoneApp {
  #api;
  #session;
  #banner;
  #registrationForm;
  #answerForm;
  #joinLink;
  #registrationSection;
  #answerSection;
  #teamLabel;
  #lastRound = null;

  /**
   * @param parts api, session, banner, registrationForm, answerForm, joinLink(QRコードの「#code=」)
   * @param elements registrationSection, answerSection, teamLabel
   */
  constructor(
    { api, session, banner, registrationForm, answerForm, joinLink },
    { registrationSection, answerSection, teamLabel },
  ) {
    this.#api = api;
    this.#session = session;
    this.#banner = banner;
    this.#registrationForm = registrationForm;
    this.#answerForm = answerForm;
    this.#joinLink = joinLink;
    this.#registrationSection = registrationSection;
    this.#answerSection = answerSection;
    this.#teamLabel = teamLabel;
  }

  async start() {
    this.#api.subscribe({
      onPhase: (state) => this.#onPhase(state),
      onDisconnect: () => this.#banner.showDisconnected(),
    });

    this.#registrationForm.setJoinCode(this.#joinLink.consumeCode());
    await this.#prepareJoinCode();

    const saved = this.#session.load();
    if (saved === null) {
      this.#showRegistration();
      return;
    }
    await this.#confirmSavedTeam(saved);
  }

  /** 登録した直後に呼ばれる */
  onRegistered({ token, teamName }) {
    this.#session.save({ token, teamName });
    this.#showAnswer({ token, teamName });
  }

  /** 回答を送ったとき、サーバーが「この端末は未登録」と答えた場合(サーバーが再起動したときなど) */
  onUnregistered() {
    const saved = this.#session.load();
    this.#session.clear();
    this.#showRegistration();
    if (saved !== null) {
      this.#registrationForm.prefill(
        saved.teamName,
        '登録が見つかりません。もう一度、チーム名を登録してください',
      );
    }
  }

  // 参加コードが必要なサーバーなら、コードの入力欄を出す(確認できなければ、入力欄は出さない)
  async #prepareJoinCode() {
    try {
      const config = await this.#api.fetchConfig();
      this.#registrationForm.setJoinCodeRequired(config.joinCodeRequired);
    } catch {
      this.#registrationForm.setJoinCodeRequired(false);
    }
  }

  // 保存してある登録が、いまも有効か確認してから回答画面を出す
  async #confirmSavedTeam(saved) {
    try {
      const me = await this.#api.fetchMe(saved.token);
      this.#showAnswer({ token: saved.token, teamName: me.teamName });
    } catch (error) {
      if (error.status === 401) {
        this.onUnregistered();
        return;
      }
      // 通信できないだけなら、保存してある内容のまま回答画面を出す
      this.#showAnswer(saved);
    }
  }

  #showRegistration() {
    this.#answerSection.hidden = true;
    this.#registrationSection.hidden = false;
  }

  #showAnswer({ token, teamName }) {
    this.#teamLabel.textContent = teamName;
    this.#answerForm.setToken(token);
    this.#registrationSection.hidden = true;
    this.#answerSection.hidden = false;
  }

  #onPhase({ phase, round }) {
    // 次の問題に進んだら、入力中の回答を消す
    if (this.#lastRound !== null && this.#lastRound !== round) {
      this.#answerForm.reset();
    }
    this.#lastRound = round;

    this.#banner.showPhase(phase);
    this.#answerForm.setOpen(phase === PHASE.COLLECTING);
  }
}
