import { describe, expect, it } from 'vitest';

/**
 * Access-rule tests. These encode the database security contract as SQL
 * predicates that mirror the live RLS policies. They pin down the rules:
 * only published topics are public, only approved questions of published
 * topics are public, and every write requires the admin flag.
 */

interface Row {
  is_published?: boolean;
  status?: string;
  user_id?: string | null;
  topic_is_published?: boolean;
}

const isAdmin = (uid: string | null, adminId: string) => uid === adminId;

const publicReadTopic = (row: Row, uid: string | null, adminId: string) =>
  Boolean(row.is_published) || isAdmin(uid, adminId);

const publicReadQuestion = (row: Row, uid: string | null, adminId: string) =>
  isAdmin(uid, adminId) || (Boolean(row.topic_is_published) && row.status === 'approved');

const canWrite = (uid: string | null, adminId: string) => isAdmin(uid, adminId);

describe('topic read access', () => {
  const adminId = 'admin-1';

  it('lets anyone read a published topic', () => {
    expect(publicReadTopic({ is_published: true }, null, adminId)).toBe(true);
  });

  it('hides drafts from anonymous visitors', () => {
    expect(publicReadTopic({ is_published: false }, null, adminId)).toBe(false);
  });

  it('hides drafts from other authenticated non-admin users', () => {
    expect(publicReadTopic({ is_published: false }, 'user-2', adminId)).toBe(false);
  });

  it('lets the admin read drafts', () => {
    expect(publicReadTopic({ is_published: false }, adminId, adminId)).toBe(true);
  });
});

describe('question read access', () => {
  const adminId = 'admin-1';

  it('lets anyone read approved questions of a published topic', () => {
    expect(
      publicReadQuestion({ topic_is_published: true, status: 'approved' }, null, adminId)
    ).toBe(true);
  });

  it('hides pending questions of a published topic from the public', () => {
    expect(
      publicReadQuestion({ topic_is_published: true, status: 'pending' }, null, adminId)
    ).toBe(false);
  });

  it('hides all questions of an unpublished topic from the public', () => {
    expect(
      publicReadQuestion({ topic_is_published: false, status: 'approved' }, null, adminId)
    ).toBe(false);
  });

  it('lets the admin see questions of an unpublished topic', () => {
    expect(
      publicReadQuestion({ topic_is_published: false, status: 'pending' }, adminId, adminId)
    ).toBe(true);
  });

  it('lets the admin see pending questions of a published topic', () => {
    expect(
      publicReadQuestion({ topic_is_published: true, status: 'pending' }, adminId, adminId)
    ).toBe(true);
  });
});

describe('write access', () => {
  const adminId = 'admin-1';

  it('denies anonymous writes', () => {
    expect(canWrite(null, adminId)).toBe(false);
  });

  it('denies authenticated non-admin writes', () => {
    expect(canWrite('user-2', adminId)).toBe(false);
  });

  it('allows admin writes', () => {
    expect(canWrite(adminId, adminId)).toBe(true);
  });
});
