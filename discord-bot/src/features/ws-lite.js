// 아주 작은 웹소켓 서버 (RFC 6455).
//
// 음성 통화는 0.02초마다 소리 조각을 양쪽으로 주고받아야 해서 보통 주소 요청으로는 못 한다.
// 새 패키지를 깔지 않으려고 node 의 http 'upgrade' 위에서 필요한 만큼만 직접 구현한다.
// 브라우저 한두 개가 이 PC 안에서 붙는 용도라 확장(압축 등)은 받지 않는다.
const crypto = require('node:crypto');
const { EventEmitter } = require('node:events');

const GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_MESSAGE = 1024 * 1024;
// 보내기가 이만큼 밀리면 소리 조각은 버린다 (늦은 소리는 들어봐야 소용없다)
const MAX_BACKLOG = 512 * 1024;

function frame(opcode, payload) {
  const len = payload.length;
  let head;
  if (len < 126) {
    head = Buffer.from([0x80 | opcode, len]);
  } else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, payload]);
}

/**
 * 'upgrade' 요청을 웹소켓으로 바꾼다.
 * 돌려주는 것: EventEmitter — 'text'(문자열), 'binary'(Buffer), 'close' 이벤트와
 * sendText(obj|string), sendBinary(buf), close() 를 가진다.
 */
function accept(req, socket) {
  const key = req.headers['sec-websocket-key'];
  if (!key || String(req.headers.upgrade).toLowerCase() !== 'websocket') {
    socket.destroy();
    return null;
  }
  const hash = crypto.createHash('sha1').update(key + GUID).digest('base64');
  socket.write(
    'HTTP/1.1 101 Switching Protocols\r\n' +
      'Upgrade: websocket\r\n' +
      'Connection: Upgrade\r\n' +
      `Sec-WebSocket-Accept: ${hash}\r\n\r\n`,
  );
  socket.setNoDelay(true);

  const ws = new EventEmitter();
  let buf = Buffer.alloc(0);
  let parts = [];
  let partOp = 0;
  let closed = false;

  const finish = () => {
    if (closed) return;
    closed = true;
    ws.emit('close');
  };

  ws.open = () => !closed;
  ws.sendText = (data) => {
    if (closed) return;
    socket.write(frame(0x1, Buffer.from(typeof data === 'string' ? data : JSON.stringify(data))));
  };
  ws.sendBinary = (data) => {
    if (closed || socket.writableLength > MAX_BACKLOG) return;
    socket.write(frame(0x2, data));
  };
  ws.close = () => {
    if (closed) return;
    try {
      socket.end(frame(0x8, Buffer.alloc(0)));
    } catch {
      socket.destroy();
    }
    finish();
  };

  function deliver(op, payload) {
    if (op === 0x1) ws.emit('text', payload.toString('utf8'));
    else if (op === 0x2) ws.emit('binary', payload);
  }

  socket.on('data', (chunk) => {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    while (buf.length >= 2) {
      const fin = (buf[0] & 0x80) !== 0;
      const op = buf[0] & 0x0f;
      const masked = (buf[1] & 0x80) !== 0;
      let len = buf[1] & 0x7f;
      let off = 2;
      if (len === 126) {
        if (buf.length < 4) return;
        len = buf.readUInt16BE(2);
        off = 4;
      } else if (len === 127) {
        if (buf.length < 10) return;
        len = Number(buf.readBigUInt64BE(2));
        off = 10;
      }
      if (len > MAX_MESSAGE) return ws.close();
      const maskAt = off;
      if (masked) off += 4;
      if (buf.length < off + len) return;

      const payload = Buffer.from(buf.subarray(off, off + len));
      if (masked) {
        for (let i = 0; i < payload.length; i++) payload[i] ^= buf[maskAt + (i & 3)];
      }
      buf = buf.subarray(off + len);

      if (op === 0x8) return ws.close();
      if (op === 0x9) {
        socket.write(frame(0xa, payload));
        continue;
      }
      if (op === 0xa) continue;
      if (op === 0x0) {
        parts.push(payload);
        if (fin) {
          deliver(partOp, Buffer.concat(parts));
          parts = [];
        }
        continue;
      }
      if (!fin) {
        partOp = op;
        parts = [payload];
        continue;
      }
      deliver(op, payload);
    }
  });
  socket.on('close', finish);
  socket.on('error', finish);
  return ws;
}

module.exports = { accept };
