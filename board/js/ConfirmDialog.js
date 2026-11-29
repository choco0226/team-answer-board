/**
 * 確認ダイアログを担当する(ブラウザ標準の confirm の代わり)。
 * ask() は、OKなら true、キャンセル(Esc・外側クリック含む)なら false で解決する Promise を返す。
 * 間違えて押しても取り返しがつかないので、最初のフォーカスは「キャンセル」に置く。
 */
export class ConfirmDialog {
  #root;
  #title;
  #message;
  #cancelButton;
  #confirmButton;
  #resolve = null;
  #previousFocus = null;

  constructor({ root, title, message, cancelButton, confirmButton }) {
    this.#root = root;
    this.#title = title;
    this.#message = message;
    this.#cancelButton = cancelButton;
    this.#confirmButton = confirmButton;

    cancelButton.addEventListener('click', () => this.#close(false));
    confirmButton.addEventListener('click', () => this.#close(true));
    root.addEventListener('keydown', (event) => this.#onKeydown(event));
    // 暗い背景の部分(ダイアログの外)を押したらキャンセル
    root.addEventListener('pointerdown', (event) => {
      if (event.target === root) {
        this.#close(false);
      }
    });
  }

  get isOpen() {
    return !this.#root.hidden;
  }

  /**
   * @param {{ title: string, message: string, confirmLabel: string, cancelLabel: string }} options
   * @returns {Promise<boolean>}
   */
  ask({ title, message, confirmLabel, cancelLabel }) {
    if (this.isOpen) {
      return Promise.resolve(false);
    }

    this.#title.textContent = title;
    this.#message.textContent = message;
    this.#confirmButton.textContent = confirmLabel;
    this.#cancelButton.textContent = cancelLabel;

    this.#previousFocus = document.activeElement;
    this.#root.hidden = false;
    this.#cancelButton.focus();

    return new Promise((resolve) => {
      this.#resolve = resolve;
    });
  }

  #onKeydown(event) {
    if (event.key === 'Escape') {
      event.preventDefault();
      this.#close(false);
      return;
    }
    if (event.key === 'Tab') {
      this.#keepFocusInside(event);
    }
  }

  // Tabキーでダイアログの外に出ないよう、2つのボタンの間を行き来させる
  #keepFocusInside(event) {
    const active = document.activeElement;
    if (event.shiftKey && active === this.#cancelButton) {
      event.preventDefault();
      this.#confirmButton.focus();
      return;
    }
    if (!event.shiftKey && active === this.#confirmButton) {
      event.preventDefault();
      this.#cancelButton.focus();
    }
  }

  #close(result) {
    this.#root.hidden = true;
    if (this.#previousFocus) {
      this.#previousFocus.focus();
    }
    const resolve = this.#resolve;
    this.#resolve = null;
    if (resolve) {
      resolve(result);
    }
  }
}
