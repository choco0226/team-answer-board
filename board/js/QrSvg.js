import qrcode from './vendor/qrcode.mjs';

const SVG_NS = 'http://www.w3.org/2000/svg';
const QUIET_ZONE = 4; // QRコードの周りに空ける余白(マス数)

/**
 * 文字列から、QRコードのSVG要素を作る。
 * 文字列をHTMLとして解釈しないよう、SVGは1つずつ要素を作って組み立てる。
 */
export class QrSvg {
  /** @returns {SVGSVGElement} */
  static create(text) {
    const qr = qrcode(0, 'M'); // 大きさは、内容に合わせて自動で決まる
    qr.addData(text);
    qr.make();

    const count = qr.getModuleCount();
    const size = count + QUIET_ZONE * 2;

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${size} ${size}`);
    svg.setAttribute('shape-rendering', 'crispEdges');

    const background = document.createElementNS(SVG_NS, 'rect');
    background.setAttribute('width', String(size));
    background.setAttribute('height', String(size));
    background.setAttribute('fill', '#ffffff');

    const modules = document.createElementNS(SVG_NS, 'path');
    modules.setAttribute('d', QrSvg.#pathOf(qr, count));
    modules.setAttribute('fill', '#000000');

    svg.append(background, modules);
    return svg;
  }

  // 黒いマスを、1マスずつの四角形として、1つのパスにまとめる
  static #pathOf(qr, count) {
    let path = '';
    for (let row = 0; row < count; row += 1) {
      for (let col = 0; col < count; col += 1) {
        if (qr.isDark(row, col)) {
          path += `M${col + QUIET_ZONE},${row + QUIET_ZONE}h1v1h-1z`;
        }
      }
    }
    return path;
  }
}
