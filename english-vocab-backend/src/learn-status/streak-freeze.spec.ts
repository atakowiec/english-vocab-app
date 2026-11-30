import { applyStreakFreezes, awardStreakFreeze, MAX_STREAK_FREEZES } from './streak-freeze';
import { User } from '../user/user.entity';

// 10 Jul 2026, 12:00 in Warsaw.
const now = new Date('2026-07-10T10:00:00Z');
const TZ = 'Europe/Warsaw';

function mockManager(user: { streakFreezes: number; streakFreezeEarnedOn: string | null } | null, days: object[]) {
  const lockQb = {
    select: jest.fn().mockReturnThis(),
    where: jest.fn().mockReturnThis(),
    setLock: jest.fn().mockReturnThis(),
    getOne: jest.fn().mockResolvedValue(user),
  };
  const insertQb = {
    insert: jest.fn().mockReturnThis(),
    into: jest.fn().mockReturnThis(),
    values: jest.fn().mockReturnThis(),
    orIgnore: jest.fn().mockReturnThis(),
    execute: jest.fn(),
  };
  return {
    lockQb,
    insertQb,
    createQueryBuilder: jest.fn((entity?: unknown) => (entity === User ? lockQb : insertQb)),
    findOne: jest.fn().mockResolvedValue(days[0] ?? null),
    find: jest.fn().mockResolvedValue(days),
    update: jest.fn(),
  };
}

describe('applyStreakFreezes', () => {
  it('covers every missed day when there are enough freezes', async () => {
    const manager = mockManager({ streakFreezes: 2, streakFreezeEarnedOn: null }, [{ day: '2026-07-07' }]);
    await applyStreakFreezes(manager as any, 1, TZ, now);

    // Played on the 7th, today is the 10th: the 8th and 9th are covered, today stays open.
    const frozen = manager.insertQb.values.mock.calls[0][0] as { day: string; frozen: boolean }[];
    expect(frozen.map((row) => row.day)).toEqual(['2026-07-08', '2026-07-09']);
    expect(frozen.every((row) => row.frozen)).toBe(true);
    expect(manager.update).toHaveBeenCalledWith(User, { id: 1 }, { streakFreezes: 0 });
    expect(manager.lockQb.setLock).toHaveBeenCalledWith('pessimistic_write');
  });

  it('keeps the freezes when there are not enough for the gap', async () => {
    const manager = mockManager({ streakFreezes: 1, streakFreezeEarnedOn: null }, [{ day: '2026-07-07' }]);
    await applyStreakFreezes(manager as any, 1, TZ, now);
    expect(manager.insertQb.execute).not.toHaveBeenCalled();
    expect(manager.update).not.toHaveBeenCalled();
  });

  it('does nothing without a gap or without freezes', async () => {
    const yesterday = mockManager({ streakFreezes: 2, streakFreezeEarnedOn: null }, [{ day: '2026-07-09' }]);
    await applyStreakFreezes(yesterday as any, 1, TZ, now);
    expect(yesterday.update).not.toHaveBeenCalled();

    const none = mockManager({ streakFreezes: 0, streakFreezeEarnedOn: null }, [{ day: '2026-07-08' }]);
    await applyStreakFreezes(none as any, 1, TZ, now);
    expect(none.findOne).not.toHaveBeenCalled();
  });
});

describe('awardStreakFreeze', () => {
  // Newest first: today and the 6 days before, the 4th frozen (bridges, doesn't count).
  const week = ['10', '09', '08', '07', '06', '05', '04', '03'].map((d) => ({
    day: `2026-07-${d}`,
    frozen: d === '04',
  }));

  it('gives a freeze when the streak reaches 7 days', async () => {
    const manager = mockManager({ streakFreezes: 0, streakFreezeEarnedOn: null }, week);
    await expect(awardStreakFreeze(manager as any, 1, TZ, now)).resolves.toBe(true);
    expect(manager.update).toHaveBeenCalledWith(
      User,
      { id: 1 },
      { streakFreezes: 1, streakFreezeEarnedOn: '2026-07-10' },
    );
  });

  it('gives at most one a day and never more than the maximum', async () => {
    const sameDay = mockManager({ streakFreezes: 0, streakFreezeEarnedOn: '2026-07-10' }, week);
    await expect(awardStreakFreeze(sameDay as any, 1, TZ, now)).resolves.toBe(false);

    const full = mockManager({ streakFreezes: MAX_STREAK_FREEZES, streakFreezeEarnedOn: null }, week);
    await expect(awardStreakFreeze(full as any, 1, TZ, now)).resolves.toBe(false);
    expect(full.update).not.toHaveBeenCalled();
  });

  it('gives nothing on other streak lengths', async () => {
    const manager = mockManager({ streakFreezes: 0, streakFreezeEarnedOn: null }, week.slice(0, 5));
    await expect(awardStreakFreeze(manager as any, 1, TZ, now)).resolves.toBe(false);
  });
});
