import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const read = (dir: string, match: RegExp) =>
  readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter((file) => match.test(file) && !file.startsWith('test'))
    .map((file) => readFileSync(join(dir, file), 'utf8'))
    .join('\n');

describe('database functions', () => {
  it('has a migration for every function the app calls', () => {
    const sql = read('supabase/migrations', /\.sql$/);
    const created = new Set([...sql.matchAll(/create (?:or replace )?function (?:public\.)?(\w+)/gi)].map((m) => m[1]));
    const calls = [...read('src', /\.tsx?$/).matchAll(/\b(?:rpc|act)(?:<[^(]*>)?\(([^{)]*)/g)]
      .flatMap((m) => [...(m[1] ?? '').matchAll(/'([a-z]+(?:_[a-z]+)+)'/g)].map((name) => name[1]));

    expect(calls).toEqual(expect.arrayContaining(['save_deal', 'mark_deal_paid', 'review_submission', 'portal_logins']));
    expect([...new Set(calls)].filter((name) => !created.has(name))).toEqual([]);
  });
});
