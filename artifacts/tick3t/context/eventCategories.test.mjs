import { test } from 'node:test';
import assert from 'node:assert/strict';
import { categoryLabel, categoryTiles } from './eventCategories.ts';

test('backend categories retain their meaning on mobile', () => {
  const slugs = ['music', 'arts', 'tech', 'sports', 'food', 'business', 'education', 'charity', 'other'];
  assert.equal(new Set(slugs.map(categoryLabel)).size, slugs.length);
  for (const slug of [undefined, null, '', 'constructor', 'unknown']) assert.equal(categoryLabel(slug), 'Other');
});

test('category tiles count real events and use only artwork from the same category', () => {
  assert.deepEqual(categoryTiles([]), []);
  assert.deepEqual(categoryTiles([{ category: 'Sports' }, { category: 'Business' },
    { category: 'Business', image: 'cover' }]), [
    { label: 'Business', count: 2, image: 'cover' }, { label: 'Sports', count: 1, image: undefined },
  ]);
});
