import { AccessKey } from './AccessKey.js';
import { BoardApi } from './BoardApi.js';
import { BoardView } from './BoardView.js';
import { DebugBoardApi } from './DebugBoardApi.js';
import { DebugPanel } from './DebugPanel.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { HostControls } from './HostControls.js';
import { JoinPanel } from './JoinPanel.js';

const byId = (id) => document.getElementById(id);

// 「?debug」を付けて開くと、サーバーと通信せず、仮のデータ(回答の判定は終わった状態)で動く。見た目の確認用
const isDebug = new URLSearchParams(location.search).has('debug');

let api;
if (isDebug) {
  api = new DebugBoardApi(DebugBoardApi.optionsFromQuery(location.search));
  new DebugPanel({ api });
  document.title += '(デバッグ表示)';
} else {
  const key = new AccessKey({ location, history, storage: sessionStorage }).resolve();
  api = new BoardApi({ key });
}

const view = new BoardView({
  body: document.body,
  roundLabel: byId('round-label'),
  questionTitle: byId('question-title'),
  keyNote: byId('key-note'),
  headline: byId('headline'),
  teamCount: byId('team-count'),
  empty: byId('empty'),
  gradingView: byId('grading-view'),
  gradingTitle: byId('grading-title'),
  gradingNote: byId('grading-note'),
  revealView: byId('reveal-view'),
  board: byId('reveal-board'),
  leftPanel: byId('panel-left'),
  rightPanel: byId('panel-right'),
  pileViewport: byId('pile-viewport'),
  pile: byId('pile'),
  standingsView: byId('standings-view'),
  standingsList: byId('standings-list'),
  connection: byId('connection'),
});

const joinPanel = new JoinPanel({
  panel: byId('join-panel'),
  qr: byId('join-qr'),
  codeRow: byId('join-code-row'),
  code: byId('join-code'),
});

// 参加用のURLとコードを、サーバーから取ってくる(全データを消すと、コードが変わる)
async function refreshJoinInfo() {
  try {
    joinPanel.render(await api.fetchJoinInfo());
  } catch {
    // 取得できなければ、参加方法の表示は出さない
  }
}

const dialog = new ConfirmDialog({
  root: byId('confirm-dialog'),
  title: byId('dialog-title'),
  message: byId('dialog-message'),
  cancelButton: byId('dialog-cancel'),
  confirmButton: byId('dialog-confirm'),
});

const controls = new HostControls({
  body: document.body,
  hint: byId('controls-hint'),
  buttons: {
    reveal: byId('reveal-button'),
    hide: byId('hide-button'),
    skip: byId('skip-button'),
    top: byId('top-button'),
    next: byId('next-button'),
    start: byId('start-button'),
    wipe: byId('wipe-button'),
  },
  api,
  dialog,
  onSkip: () => view.skipAnimation(),
  onRevealTop: () => view.revealTopStandings(),
  onWiped: () => refreshJoinInfo(),
});

view.onPlayingChange((isPlaying) => controls.setPlaying(isPlaying));
view.onTopHoldChange((state) => controls.setTopHold(state));

api.subscribe({
  onBoard: (snapshot) => {
    view.render(snapshot);
    controls.update(snapshot);
    joinPanel.setVisible(snapshot.phase === 'collecting');
  },
  onConnectionChange: (isConnected) => {
    view.showConnection(isConnected);
    if (isConnected) {
      refreshJoinInfo();
    }
  },
  onDenied: () => view.showDenied(),
});
