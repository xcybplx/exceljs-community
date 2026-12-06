const {PassThrough} = require('stream');

const StringBuf = require('../../utils/string-buf');

const BATCH_SIZE = 65536;

// One ZIP entry written by the streaming WorkbookWriter. It honours
// backpressure: write() returns false once the buffers fill, and 'drain'
// follows when the archive has taken the data. Small writes (one per row) are
// gathered into batches before they reach the stream machinery, which costs
// too much per call to see every row.
class EntryStream extends PassThrough {
  constructor() {
    super({highWaterMark: BATCH_SIZE});
    this._batch = [];
    this._batchLength = 0;
  }

  write(chunk, encoding, callback) {
    if (typeof encoding === 'function') {
      callback = encoding;
      encoding = undefined;
    }
    let buffer = chunk;
    if (chunk instanceof StringBuf) {
      buffer = chunk.toBuffer();
    } else if (!Buffer.isBuffer(chunk)) {
      buffer = Buffer.from(chunk, encoding);
    }
    this._batch.push(buffer);
    this._batchLength += buffer.length;
    if (this._batchLength >= BATCH_SIZE || callback) {
      return this._flushBatch(callback);
    }
    return !this.writableNeedDrain;
  }

  end(...args) {
    this._flushBatch();
    return super.end(...args);
  }

  _flushBatch(callback) {
    if (!this._batchLength) {
      return !this.writableNeedDrain;
    }
    const batch = Buffer.concat(this._batch, this._batchLength);
    this._batch = [];
    this._batchLength = 0;
    return super.write(batch, callback);
  }
}

module.exports = EntryStream;
