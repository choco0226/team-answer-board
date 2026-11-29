import os from 'node:os';

function isIPv4(info) {
  // Node のバージョンによって family が文字列または数値になる
  return info.family === 'IPv4' || info.family === 4;
}

function stripIPv4MappedPrefix(address) {
  return address.replace(/^::ffff:/i, '');
}

/** スマートフォンから開くための、このPCのLAN内IPv4アドレス一覧 */
export function getLanAddresses() {
  const addresses = [];
  for (const infos of Object.values(os.networkInterfaces())) {
    for (const info of infos || []) {
      if (isIPv4(info) && !info.internal) {
        addresses.push(info.address);
      }
    }
  }
  return addresses;
}

/**
 * リクエスト元が、このサーバー自身のアドレスか。
 * localhost だけでなく、PC自身のLAN内IPで開いた場合も「サーバー自身」とみなす。
 */
export function isServerAddress(address) {
  if (!address) {
    return false;
  }

  const target = stripIPv4MappedPrefix(address);
  if (target === '127.0.0.1' || target === '::1') {
    return true;
  }

  for (const infos of Object.values(os.networkInterfaces())) {
    for (const info of infos || []) {
      if (info.address === target) {
        return true;
      }
    }
  }
  return false;
}
