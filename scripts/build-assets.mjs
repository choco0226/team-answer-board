// Cloudflare に置く画面のファイルを、dist/ にまとめる。
//   public/ → dist/        (スマホ用)
//   board/  → dist/board/  (ホスト画面)
//   judge/  → dist/judge/  (判定用の端末)
// 正解リスト(data/)は、ここに含めない(参加者が取得できてしまうため。プログラムに同梱される)。
import { cpSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { SECURITY_HEADERS } from '../core/security/securityHeaders.js';

const root = fileURLToPath(new URL('..', import.meta.url));
const dist = `${root}dist`;

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

cpSync(`${root}public`, dist, { recursive: true });
cpSync(`${root}board`, `${dist}/board`, { recursive: true });
cpSync(`${root}judge`, `${dist}/judge`, { recursive: true });

// すべての画面に、守りのヘッダを付ける(Workers の静的アセットの _headers ファイル)
const headerLines = Object.entries(SECURITY_HEADERS).map(([name, value]) => `  ${name}: ${value}`);
writeFileSync(`${dist}/_headers`, `/*\n${headerLines.join('\n')}\n`);

console.log('dist/ を作りました');
