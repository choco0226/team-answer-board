function fail(message) {
  return { value: null, error: message };
}

function countChars(text) {
  // 絵文字などのサロゲートペアを1文字として数える
  return [...text].length;
}

// 連続する空白や改行は、半角スペース1つにまとめる
function collapseWhitespace(text) {
  return text.replace(/\s+/g, ' ').trim();
}

/**
 * チーム名の登録リクエストを検証する。参加コードは、あれば文字列として受け取る(合っているかは別で調べる)。
 * @returns {{ value: { teamName: string, joinCode: string } | null, error: string | null }}
 */
export function validateRegistration(body, limits) {
  const raw = body?.teamName;
  if (typeof raw !== 'string') {
    return fail('チーム名を文字列で送信してください');
  }

  const teamName = collapseWhitespace(raw);
  if (teamName === '') {
    return fail('チーム名を入力してください');
  }
  if (countChars(teamName) > limits.teamNameMax) {
    return fail(`チーム名は${limits.teamNameMax}文字以内で入力してください`);
  }

  let joinCode = '';
  if (typeof body.joinCode === 'string') {
    joinCode = body.joinCode.slice(0, 64);
  }
  return { value: { teamName, joinCode }, error: null };
}

/**
 * 回答の送信リクエストを検証する(チームは、端末のトークンで決まるので受け取らない)。
 * @returns {{ value: { answer: string } | null, error: string | null }}
 */
export function validateAnswerText(body, limits) {
  const raw = body?.answer;
  if (typeof raw !== 'string') {
    return fail('回答を文字列で送信してください');
  }

  const answer = collapseWhitespace(raw);
  if (answer === '') {
    return fail('回答を入力してください');
  }
  if (countChars(answer) > limits.answerMax) {
    return fail(`回答は${limits.answerMax}文字以内で入力してください`);
  }
  return { value: { answer }, error: null };
}

/**
 * 判定の操作リクエストを検証する。
 * @returns {{ value: { id: number, verdict: string } | null, error: string | null }}
 */
export function validateDecision(body, verdicts) {
  const id = body?.id;
  const verdict = body?.verdict;

  if (!Number.isInteger(id) || id < 1) {
    return fail('回答の指定が正しくありません');
  }
  if (!verdicts.includes(verdict)) {
    return fail('判定の指定が正しくありません');
  }
  return { value: { id, verdict }, error: null };
}
