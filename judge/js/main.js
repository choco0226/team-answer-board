import { AccessKey } from './AccessKey.js';
import { JudgeApi } from './JudgeApi.js';
import { JudgeView } from './JudgeView.js';

const byId = (id) => document.getElementById(id);

const key = new AccessKey({ location, history, storage: sessionStorage }).resolve();
const api = new JudgeApi({ key });

const view = new JudgeView(
  {
    round: byId('judge-round'),
    question: byId('judge-question'),
    connection: byId('judge-connection'),
    notice: byId('judge-notice'),
    message: byId('judge-message'),
    pendingCount: byId('pending-count'),
    tabs: { pending: byId('tab-pending'), decided: byId('tab-decided'), key: byId('tab-key') },
    panels: { pending: byId('panel-pending'), decided: byId('panel-decided'), key: byId('panel-key') },
    pendingList: byId('pending-list'),
    pendingEmpty: byId('pending-empty'),
    decidedList: byId('decided-list'),
    decidedEmpty: byId('decided-empty'),
    keyList: byId('key-list'),
    keyEmpty: byId('key-empty'),
  },
  { onDecide: decide },
);

async function decide(id, verdict) {
  view.setBusy(true);
  try {
    await api.decide(id, verdict);
  } catch (error) {
    view.showMessage(error.message);
  } finally {
    view.setBusy(false);
  }
}

async function start() {
  view.showConnection('connecting');

  const access = await api.check();
  if (access === 'denied') {
    view.showDenied();
    return;
  }

  api.subscribe({
    onDenied: () => view.showDenied(),
    onSnapshot: (snapshot) => view.render(snapshot),
    onConnectionChange: (isConnected) => {
      if (isConnected) {
        view.showConnection('connected');
        return;
      }
      view.showConnection('disconnected');
    },
  });
}

start();
