import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildPaginatedResponse,
  cleanQueryString,
  escapeRegex,
  parsePagination,
} from '../lib/server/pagination.ts';

test('parsePagination uses safe defaults and clamps bounds', () => {
  const empty = parsePagination(new URLSearchParams());
  assert.deepEqual(empty, { page: 1, limit: 25, skip: 0, q: '' });

  const clamped = parsePagination(new URLSearchParams('page=-4&limit=9999&q=  hello  '));
  assert.deepEqual(clamped, { page: 1, limit: 100, skip: 0, q: 'hello' });

  const page3 = parsePagination(new URLSearchParams('page=3&limit=20&q=Roll12'));
  assert.deepEqual(page3, { page: 3, limit: 20, skip: 40, q: 'Roll12' });
});

test('escapeRegex neutralizes regex metacharacters', () => {
  const input = 'a.*+?^${}()|[]\\b';
  const escaped = escapeRegex(input);
  const re = new RegExp(escaped);
  assert.equal(re.test(input), true);
  assert.equal(re.test('axxxb'), false);
});

test('cleanQueryString trims and truncates long input', () => {
  assert.equal(cleanQueryString(null), '');
  assert.equal(cleanQueryString('  abc  '), 'abc');
  assert.equal(cleanQueryString('x'.repeat(200), 50).length, 50);
});

test('buildPaginatedResponse computes totalPages and hasMore accurately', () => {
  assert.deepEqual(buildPaginatedResponse([], 0, 1, 25), {
    items: [],
    page: 1,
    limit: 25,
    total: 0,
    totalPages: 1,
    hasMore: false,
  });

  const mid = buildPaginatedResponse(['a', 'b'], 52, 2, 25);
  assert.equal(mid.totalPages, 3);
  assert.equal(mid.hasMore, true);

  const last = buildPaginatedResponse(['z'], 52, 3, 25);
  assert.equal(last.totalPages, 3);
  assert.equal(last.hasMore, false);
});
