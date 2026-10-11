/* eslint-env node */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {test} = require('node:test');
const {createTransferTracing} = require('./transfer-trace-fixture.cjs');

const readSource = file => fs.readFileSync(path.join(__dirname, '..', file), 'utf8')
    .replace(/^import .*;\n/gm, '').replace(/^export \{.*\};\n/gm, '').replace(/^export /gm, '');

function readerFixture() {
    const tracing = createTransferTracing();
    const WebUtils = vm.runInNewContext(`${readSource('app/utils/webutils.js')}\n({decodeText})`, {TextDecoder});
    const cancellable = {
        cancelled: false, is_cancelled() {
            return this.cancelled;
        },
    };
    const streams = [];
    const source = {
        reads: [],
        read_async(mimes) {
            this.reads.push(mimes[0]);
            if (mimes[0] === 'broken/type')
                return Promise.reject(new Error('unavailable representation'));
            const stream = {bytes: new TextEncoder().encode('decoded payload'), closed: false};
            streams.push(stream);
            return Promise.resolve([stream, 'text/plain;charset=utf-8']);
        },
    };
    const Reader = vm.runInNewContext(`${readSource('app/contentReader.js')}\nContentReader`, {
        ...tracing, WebUtils, Gdk: {}, GdkPixbuf: {},
        Enums: {DND_DATA_TRANSFER_TIMEOUT: 1000},
        GLib: {timeout_add: () => 1, source_remove() {}},
        Gio: {
            BufferedInputStream: {
                new_sized: stream => ({
                    get_available: () => stream.bytes.length,
                    fill_async: () => Promise.resolve(0),
                    peek_buffer: () => stream.bytes,
                    close_async: () => {
                        stream.closed = true;
                        return Promise.resolve();
                    },
                }),
            },
        },
    });
    const reader = new Reader(source, {
        cancellable, mimeTypes: ['text/plain', 'broken/type'],
    });
    return {reader, source, streams, cancellable, ...tracing};
}

test('representation traces correlate offer, actual MIME, byte read, decode and cache without rereading', async () => {
    const f = readerFixture();
    assert.equal(await f.reader._readText('text/plain'), 'decoded payload');
    assert.equal(await f.reader._readText('text/plain'), 'decoded payload');
    assert.deepEqual(f.source.reads, ['text/plain']);
    assert.equal(f.streams[0].closed, true);
    const offered = f.records.find(r => r.stage === 'content.offered');
    const read = f.records.find(r => r.stage === 'content.bytes.read' && r.result === 'complete');
    const decoded = f.records.find(r => r.stage === 'content.text.decoded');
    assert.equal(read.actualMime, 'text/plain;charset=utf-8');
    assert.equal(read.bytes, 15);
    assert.equal(read.streamClosed, true);
    assert.equal(decoded.encoding, 'utf-8');
    assert.equal(decoded.text, 'decoded payload');
    assert.equal(read.transferId, offered.transferId);
    assert.equal(decoded.transferId, offered.transferId);
    assert.ok(f.records.some(r => r.stage === 'content.text.cached'));
});

test('failed representations explain fallback and cancellation still propagates', async () => {
    const f = readerFixture();
    assert.equal(await f.reader._readText('broken/type'), '');
    assert.ok(f.records.some(r => r.stage === 'content.bytes.read' && r.result === 'error'));
    const fallback = f.records.find(r => r.stage === 'content.representation.failed');
    assert.equal(fallback.cancelled, false);
    assert.match(fallback.error, /unavailable representation/);
    const cancelled = readerFixture();
    cancelled.cancellable.cancelled = true;
    await assert.rejects(cancelled.reader._readText('broken/type'), /unavailable representation/);
    assert.equal(cancelled.records.at(-1).cancelled, true);
});

test('payload previews are bounded and binary bodies are omitted', () => {
    const f = createTransferTracing();
    const preview = f.payloadSummary({type: 'text', text: 'x'.repeat(4096)});
    assert.equal(preview.payload.text.length, 1024);
    assert.equal(preview.payload.characters, 4096);
    assert.equal(preview.payload.truncated, true);
    const files = f.listPreview(Array.from({length: 50}, () => 'file:///example'));
    assert.equal(files.count, 50);
    assert.equal(files.values.length, 20);
    assert.equal(files.truncated, true);
    const binary = f.payloadSummary({type: 'file-content', name: 'image.png', bytes: {get_size: () => 32}});
    assert.equal(binary.bytes, 32);
    assert.equal(binary.data, undefined);
});

test('trace observation preserves return values, rejections and broken summary getters', async () => {
    const f = createTransferTracing();
    const value = {};
    assert.equal(f.observeTransfer('sync', () => value), value);
    assert.equal(await f.observeTransfer('async', () => Promise.resolve(value)), value);
    const error = new Error('original failure');
    await assert.rejects(f.observeTransfer('failed', () => Promise.reject(error)), actual => actual === error);
    assert.throws(() => f.observeTransfer('throw', () => {
        throw error;
    }), actual => actual === error);
    assert.equal(f.observeTransfer('summary', () => value, {}, () => {
        throw error;
    }), value);
    assert.match(f.records.at(-1).summaryError, /original failure/);
});
