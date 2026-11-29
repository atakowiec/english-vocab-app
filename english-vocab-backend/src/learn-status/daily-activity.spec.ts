import { addDailyActivity, countByDay } from './daily-activity';

describe('daily activity', () => {
  it('counts answers per local day of the user', () => {
    const days = countByDay(
      [
        { date: new Date('2026-06-30T21:50:00Z'), correct: true }, // 23:50 in Warsaw
        { date: new Date('2026-06-30T22:10:00Z'), correct: false }, // 00:10 the next day
        { date: new Date('2026-07-01T10:00:00Z'), correct: true },
      ],
      'Europe/Warsaw',
    );
    expect([...days]).toEqual([
      ['2026-06-30', { answers: 1, correct: 1 }],
      ['2026-07-01', { answers: 2, correct: 1 }],
    ]);
  });

  it('adds to the rows in one upsert, and does nothing without answers', async () => {
    const manager = { query: jest.fn() };
    await addDailyActivity(manager as any, 7, 'UTC', []);
    expect(manager.query).not.toHaveBeenCalled();

    await addDailyActivity(manager as any, 7, 'UTC', [{ date: new Date('2026-07-01T10:00:00Z'), correct: true }]);
    const [sql, params] = manager.query.mock.calls[0] as [string, unknown[]];
    expect(sql).toContain('ON DUPLICATE KEY UPDATE');
    expect(params).toEqual([7, '2026-07-01', 1, 1]);
  });
});
