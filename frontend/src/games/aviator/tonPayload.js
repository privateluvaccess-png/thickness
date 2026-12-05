// Builds the base64 BOC of a TON text-comment cell (op 0x00000000 + UTF-8 text) with no
// external libraries. Layout follows the standard BOC format (single cell, CRC32C),
// identical to what @ton/core's beginCell().storeUint(0,32).storeStringTail(text) produces.
function crc32c(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (0x82f63b78 & -(crc & 1));
  }
  return (crc ^ 0xffffffff) >>> 0;
}

export function commentPayloadBase64(text) {
  const textBytes = new TextEncoder().encode(text);
  const data = new Uint8Array(4 + textBytes.length);      // 32-bit zero op, then the text
  data.set(textBytes, 4);
  if (data.length > 127) throw new Error('Comment too long');

  const cell = new Uint8Array(2 + data.length);
  cell[0] = 0;                    // d1: no references, ordinary cell
  cell[1] = data.length * 2;      // d2: whole bytes
  cell.set(data, 2);

  const head = [0xb5, 0xee, 0x9c, 0x72, 0x41,  // magic + flags (CRC32C present, 1-byte sizes)
    0x01,                          // bytes per offset
    0x01,                          // cells
    0x01,                          // roots
    0x00,                          // absent
    cell.length,                   // total cell size
    0x00];                         // root index
  const body = new Uint8Array(head.length + cell.length);
  body.set(head, 0); body.set(cell, head.length);
  const crc = crc32c(body);
  const out = new Uint8Array(body.length + 4);
  out.set(body, 0);
  out[body.length] = crc & 0xff; out[body.length + 1] = (crc >>> 8) & 0xff;
  out[body.length + 2] = (crc >>> 16) & 0xff; out[body.length + 3] = (crc >>> 24) & 0xff;

  let bin = '';
  for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
  return btoa(bin);
}

export { crc32c };
