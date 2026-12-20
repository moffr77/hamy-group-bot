import test from 'node:test';
import assert from 'node:assert/strict';

import { makeEnv, uniqueChat, sent, textOf } from './fake.js';
import { DOWNLOAD_LIMIT, fileOf, humanSize, messageLink, tooBigNote, handleFileMessage } from '../src/files.js';

const MB = 1024 * 1024;

test('humanSize speaks Arabic digits', () => {
  assert.equal(humanSize(4.2 * MB), '4٫2 ميجا');
  assert.equal(humanSize(963 * 1024), '963 كيلو');
});

test('fileOf reads a document, a video and a photo', () => {
  assert.equal(fileOf({ document: { file_id: 'a', file_size: 30 * MB, file_name: 'x.mp4' } }).size, 30 * MB);
  assert.equal(fileOf({ video: { file_id: 'b', file_size: 3 * MB } }).kind, 'فيديو');
  assert.equal(fileOf({ photo: [{ file_id: 's' }, { file_id: 'l', file_size: 9 * MB }] }).file_id, 'l');
  assert.equal(fileOf({ text: 'مفيش ملف' }), null);
});

test('messageLink builds a public and a private-group link', () => {
  assert.equal(messageLink({ type: 'supergroup', username: 'ahagroup', id: -100123 }, 7), 'https://t.me/ahagroup/7');
  assert.equal(messageLink({ type: 'supergroup', id: -1005763170680 }, 9), 'https://t.me/c/5763170680/9');
});

test('tooBigNote carries the size, the limit and the direct link', () => {
  const note = tooBigNote({ kind: 'ملف', name: 'movie.mp4', size: 300 * MB }, { chat: { type: 'supergroup', username: 'g', id: -1001 }, messageId: 3 });
  assert.match(note, /movie\.mp4/);
  assert.match(note, /20 ميجا/);
  assert.match(note, /https:\/\/t\.me\/g\/3/);
});

test('a 30MB file in a group is answered with the link and never downloaded', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const message = {
    message_id: 11,
    chat: { id: chat, type: 'supergroup', title: 'احا', username: 'aha' },
    from: { id: 77, first_name: 'محمد' },
    caption: 'نزّل الملف ده',
    document: { file_id: 'f1', file_size: 30 * MB, file_name: 'big.mp4' },
  };
  assert.equal(await handleFileMessage(env, message, { settings: {} }), true);
  const out = textOf(sent(calls, 'sendMessage').at(-1));
  assert.match(out, /30 ميجا/);
  assert.match(out, /https:\/\/t\.me\/aha\/11/);
  assert.equal(sent(calls, 'getFile').length, 0);
});

test('a big file sent in a group without asking the bot stays quiet', async () => {
  const { env, calls } = makeEnv();
  const chat = uniqueChat();
  const message = {
    message_id: 12,
    chat: { id: chat, type: 'supergroup', title: 'احا' },
    from: { id: 77, first_name: 'محمد' },
    document: { file_id: 'f2', file_size: 30 * MB, file_name: 'big.mp4' },
  };
  assert.equal(await handleFileMessage(env, message, { settings: {} }), false);
  assert.equal(sent(calls, 'sendMessage').length, 0);
});
