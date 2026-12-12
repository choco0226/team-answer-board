import { PHASE } from './phases.js';

const DISCONNECTED = 'disconnected';
const CONNECTING = 'connecting';

const LABELS = {
  [CONNECTING]: '接続しています…',
  [PHASE.COLLECTING]: '回答を受け付けています',
  [PHASE.GRADING]: '回答の受付は終了しました(採点中です)',
  [PHASE.REVEALED]: '回答の受付は終了しました',
  [PHASE.STANDINGS]: '次の問題をお待ちください',
  [DISCONNECTED]: '再接続しています…',
};

/**
 * 受付状態の表示を担当する。
 */
export class PhaseBanner {
  #element;

  constructor(element) {
    this.#element = element;
    this.#show(CONNECTING);
  }

  showPhase(phase) {
    this.#show(phase);
  }

  showDisconnected() {
    this.#show(DISCONNECTED);
  }

  #show(state) {
    this.#element.dataset.state = state;
    this.#element.textContent = LABELS[state];
  }
}
