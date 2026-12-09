/* QR code matrix for the rate link on the card. Uses qrcode-generator (small, no dependencies, MIT). */
import qrcode from 'qrcode-generator';

/** Rows of dark (true) and light (false) modules, quiet zone not included. Error correction L keeps the code small on a 15 mm print. */
export function qrMatrix(text: string): boolean[][] {
  const qr = qrcode(0, 'L');
  qr.addData(text);
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}
