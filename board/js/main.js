import { AccessKey } from './AccessKey.js';
import { BoardApi } from './BoardApi.js';
import { BoardView } from './BoardView.js';
import { ConfirmDialog } from './ConfirmDialog.js';
import { HostControls } from './HostControls.js';
import { JoinPanel } from './JoinPanel.js';

const byId = (id) => document.getElementById(id);

const key = new AccessKey({ location, history, storage: sessionStorage }).resolve();
const api = new BoardApi({ key });

const view = new BoardView({
  body: document.body,
  roundLabel: byId('round-label'),
  questionTitle: byId('question-title'),
  keyNote: byId('key-note'),
  headline: byId('headline'),
  teamCount: byId('team-count'),
  empty: byId('empty'),
  chips: byId('team-chips'),
  towersView: byId('towers-view'),
  towerScroll: byId('towers-scroll'),
  towers: byId('towers'),
  towerNames: byId('tower-names'),
  standingsView: byId('standings-view'),
  standingsList: byId('standings-list'),
  connection: byId('connection'),
});

const joinPanel = new JoinPanel({
  panel: byId('join-panel'),
  qr: byId('join-qr'),
  url: byId('join-url'),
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
    next: byId('next-button'),
    start: byId('start-button'),
    wipe: byId('wipe-button'),
  },
  api,
  dialog,
  onSkip: () => view.skipAnimation(),
  onWiped: () => refreshJoinInfo(),
});

view.onPlayingChange((isPlaying) => controls.setPlaying(isPlaying));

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
