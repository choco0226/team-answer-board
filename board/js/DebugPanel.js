/**
 * デバッグ表示のときだけ出す、小さな設定パネル(画面の左下)。
 *   ・チーム数 / 回答数の最大 / 判定待ちの件数 を変えると、データを作り直して第1問の受付中に戻る
 *   ・「判定を1件進める」で、採点中の画面を進められる
 * 進行の操作(回答を表示・次の問題へ など)は、いつもの操作バーとスペースキーで行う。
 */
export class DebugPanel {
  #api;
  #inputs = {};
  #resolveButton;
  #body;
  #toggle;

  /** @param options api(DebugBoardApi) */
  constructor({ api }) {
    this.#api = api;

    const root = document.createElement('aside');
    root.className = 'debug-panel';
    root.setAttribute('aria-label', 'デバッグ設定');

    this.#toggle = document.createElement('button');
    this.#toggle.type = 'button';
    this.#toggle.className = 'debug-toggle';
    this.#toggle.addEventListener('click', () => this.#setOpen(this.#body.hidden));

    this.#body = document.createElement('div');
    this.#body.className = 'debug-body';

    const lead = document.createElement('p');
    lead.className = 'debug-lead';
    lead.textContent = '仮のデータで表示しています(サーバーには何も送りません)';
    this.#body.append(lead);

    const config = api.config;
    this.#body.append(
      this.#field('teams', 'チーム数', 0, 30, config.teams),
      this.#field('answers', '回答数の最大', 0, 50, config.answers),
      this.#field('pending', '判定待ちの件数', 0, 20, config.pending),
    );

    const shuffle = this.#button('データを作り直す', () => api.shuffle());
    this.#resolveButton = this.#button('', () => api.resolveOnePending());
    const note = document.createElement('p');
    note.className = 'debug-note';
    note.textContent = '判定待ちが1件以上のとき、「回答を表示」は採点中の画面になります';
    this.#body.append(shuffle, this.#resolveButton, note);

    root.append(this.#toggle, this.#body);
    document.body.append(root);

    api.onChange(() => this.#sync());
    this.#setOpen(false);
    this.#sync();
  }

  #field(name, label, min, max, value) {
    const wrapper = document.createElement('label');
    wrapper.className = 'debug-field';
    wrapper.append(document.createTextNode(label));

    const input = document.createElement('input');
    input.type = 'number';
    input.min = String(min);
    input.max = String(max);
    input.value = String(value);
    input.addEventListener('change', () => this.#api.configure({ [name]: input.value }));
    wrapper.append(input);

    this.#inputs[name] = input;
    return wrapper;
  }

  #button(label, onClick) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'debug-button';
    button.textContent = label;
    button.addEventListener('click', onClick);
    return button;
  }

  #setOpen(isOpen) {
    this.#body.hidden = !isOpen;
    this.#toggle.textContent = isOpen ? 'DEBUG ▾' : 'DEBUG ▸';
    this.#toggle.setAttribute('aria-expanded', String(isOpen));
  }

  // 入力欄と、残りの判定待ちの表示を、いまのデータに合わせる
  #sync() {
    const config = this.#api.config;
    for (const [name, input] of Object.entries(this.#inputs)) {
      if (document.activeElement !== input) {
        input.value = String(config[name]);
      }
    }
    const pending = this.#api.pendingCount;
    this.#resolveButton.textContent = `判定を1件進める(残り ${pending}件)`;
    this.#resolveButton.disabled = pending === 0;
  }
}
