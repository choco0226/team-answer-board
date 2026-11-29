// 公開版に登録する「合言葉」を作る(推測できない、128ビットの乱数)。
import { randomBytes } from 'node:crypto';

const key = () => randomBytes(16).toString('hex');

console.log('次の2つを、Cloudflare の secret として登録してください(他の人に見せないこと)。\n');
console.log(`HOST_KEY=${key()}`);
console.log(`JUDGE_KEY=${key()}`);
console.log('\n登録の手順:');
console.log('  npx wrangler secret put HOST_KEY    (聞かれたら、上の HOST_KEY の値を貼る)');
console.log('  npx wrangler secret put JUDGE_KEY   (聞かれたら、上の JUDGE_KEY の値を貼る)');
console.log('\n手元で試すときは、.dev.vars というファイルに、上の2行をそのまま書きます。');
