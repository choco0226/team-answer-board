/**
 * ブラウザに守りを固めてもらうためのヘッダ(ローカル版と、Cloudflare版で共通)。
 *  - 自分のサイトのスクリプト・スタイルしか実行しない(入力された文字が、万一HTMLとして入っても動かさない)
 *  - 他のサイトの中に埋め込ませない(ホスト・判定のボタンを、隠して押させる攻撃を防ぐ)
 *  - 他のサイトにリンクをたどったとき、URLを教えない
 */
export const SECURITY_HEADERS = Object.freeze({
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; " +
    "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
});
