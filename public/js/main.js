import { AnswerForm } from './AnswerForm.js';
import { AnswerHistory } from './AnswerHistory.js';
import { ApiClient } from './ApiClient.js';
import { JoinLink } from './JoinLink.js';
import { PhaseBanner } from './PhaseBanner.js';
import { PhoneApp } from './PhoneApp.js';
import { RegistrationForm } from './RegistrationForm.js';
import { TeamSession } from './TeamSession.js';

const byId = (id) => document.getElementById(id);

const api = new ApiClient();

// 画面の流れを担当する PhoneApp と、それぞれのフォームは、お互いを呼び合うため、あとで結びつける
const handlers = {
  onRegistered: (team) => app.onRegistered(team),
  onUnregistered: () => app.onUnregistered(),
};

const registrationForm = new RegistrationForm(
  {
    form: byId('registration-form'),
    joinCodeField: byId('join-code-field'),
    confirmPanel: byId('registration-confirm'),
    confirmName: byId('confirm-team-name'),
    backButton: byId('confirm-back'),
    joinButton: byId('confirm-join'),
    status: byId('registration-status'),
  },
  { api, onRegistered: (team) => handlers.onRegistered(team) },
);

const history = new AnswerHistory({
  list: byId('history-list'),
  empty: byId('history-empty'),
  count: byId('history-count'),
});

const answerForm = new AnswerForm({
  form: byId('answer-form'),
  api,
  onUnregistered: () => handlers.onUnregistered(),
  onAdded: (answer) => history.add(answer),
});

const app = new PhoneApp(
  {
    api,
    session: new TeamSession(),
    banner: new PhaseBanner(byId('phase-banner')),
    registrationForm,
    answerForm,
    history,
    joinLink: new JoinLink({ location, history }),
  },
  {
    registrationSection: byId('registration'),
    answerSection: byId('answer-section'),
    teamLabel: byId('team-label'),
  },
);

app.start();
