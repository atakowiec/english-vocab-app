import { Test, TestingModule } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { Repository, SelectQueryBuilder } from 'typeorm';
import { UserDataService } from './user-data.service';
import { User } from '../user/user.entity';
import LearnEntry from '../learn-status/entity/learn-entry.entity';
import { LearningProgressService } from '../learn-status/learning-progress.service';

// Helper to create a mock QueryBuilder with chainable methods
function createMockQb<T extends object>() {
  const qb: Partial<jest.Mocked<SelectQueryBuilder<T>>> = {
    where: jest.fn().mockReturnThis(),
    andWhere: jest.fn().mockReturnThis(),
    innerJoin: jest.fn().mockReturnThis(),
    orderBy: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    offset: jest.fn().mockReturnThis(),
    getOne: jest.fn(),
    getMany: jest.fn(),
    getCount: jest.fn(),
    select: jest.fn().mockReturnThis(),
    addSelect: jest.fn().mockReturnThis(),
    addOrderBy: jest.fn().mockReturnThis(),
    getRawMany: jest.fn(),
    getRawOne: jest.fn(),
    getQuery: jest.fn().mockReturnValue('SELECT 0'),
    clone: jest.fn(),
  };
  (qb.clone as jest.Mock).mockReturnValue(qb);
  return qb as jest.Mocked<SelectQueryBuilder<T>>;
}

describe('UserDataService', () => {
  let service: UserDataService;
  let userRepo: jest.Mocked<Repository<User>>;
  let entryRepo: jest.Mocked<Repository<LearnEntry>>;

  beforeEach(async () => {
    const userRepoMock: Partial<jest.Mocked<Repository<User>>> = {
      findOne: jest.fn(),
      save: jest.fn(),
      increment: jest.fn(),
    };

    const entryRepoMock: Partial<jest.Mocked<Repository<LearnEntry>>> = {
      find: jest.fn(),
      findOne: jest.fn(),
      createQueryBuilder: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        UserDataService,
        { provide: getRepositoryToken(User), useValue: userRepoMock },
        { provide: getRepositoryToken(LearnEntry), useValue: entryRepoMock },
        {
          provide: LearningProgressService,
          useValue: {
            getLearningProgress: jest
              .fn()
              .mockResolvedValue({ newAvailable: 0, dueToday: 0, inReview: 0, mastered: 0 }),
          },
        },
      ],
    }).compile();

    service = module.get(UserDataService);
    userRepo = module.get(getRepositoryToken(User));
    entryRepo = module.get(getRepositoryToken(LearnEntry));
  });

  it('should be defined', () => {
    expect(service).toBeDefined();
  });

  it('getExpData should compute level progression correctly', () => {
    expect(service.getExpData(0)).toEqual({ level: 1, currentExp: 0, requiredExp: 10 });
    // exactly threshold -> next level, currentExp resets
    expect(service.getExpData(10)).toEqual({ level: 2, currentExp: 0, requiredExp: Math.floor(10 * 1.2) });
    // across multiple levels
    const res = service.getExpData(10 + Math.floor(10 * 1.2) + 5);
    expect(res.level).toBe(3);
    expect(res.currentExp).toBe(5);
  });

  it('giveExpToUser should atomically increment exp', async () => {
    const user: User = { id: 1, exp: 7 } as any;

    await service.giveExpToUser(user, 2);

    expect(userRepo.increment).toHaveBeenCalledWith({ id: 1 }, 'exp', 2);
    expect(userRepo.save).not.toHaveBeenCalled();
  });

  it('giveExpToUser should skip the database when there is nothing to add', async () => {
    await service.giveExpToUser({ id: 1 } as any, 0);

    expect(userRepo.increment).not.toHaveBeenCalled();
  });

  it('handleWordLearnedEvent should count only strong correct answers and give exp', async () => {
    const user: User = { id: 2, exp: 0 } as any;
    const spy = jest.spyOn(service, 'giveExpToUser').mockResolvedValue();

    await service.handleWordLearnedEvent(user, [
      { correct: true, strong: true } as any,
      { correct: false, strong: false } as any,
      { correct: true, strong: false } as any, // used a lifebuoy
      { correct: true, strong: true } as any,
    ]);

    expect(spy).toHaveBeenCalledWith(user, 2);
  });

  it('getLastPlayedMode selects the session mode of the latest answer', async () => {
    const qb = createMockQb<LearnEntry>();
    (entryRepo.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    const user: User = { id: 10 } as any;

    qb.getRawOne.mockResolvedValueOnce({ mode: 'SPEED_TEST' });
    await expect(service.getLastPlayedMode(user)).resolves.toBe('SPEED_TEST');

    qb.getRawOne.mockResolvedValueOnce(undefined);
    await expect(service.getLastPlayedMode(user)).resolves.toBeNull();

    expect(qb.innerJoin).toHaveBeenCalledWith('entry.session', 'session');
    expect(qb.select).toHaveBeenCalledWith('session.mode', 'mode');
    expect(qb.limit).toHaveBeenCalledWith(1);
    expect(entryRepo.findOne).not.toHaveBeenCalled(); // no entity (and relation) loading
  });

  it('getStreak counts the answers after the latest wrong one with a single COUNT query', async () => {
    const qb = createMockQb<LearnEntry>();
    (entryRepo.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    qb.getRawOne.mockResolvedValue({ streak: '250' });

    await expect(service.getStreak('SPEED_TEST' as any, { id: 3 } as any)).resolves.toBe(250); // not capped at 100
    expect(qb.select).toHaveBeenCalledWith('COUNT(*)', 'streak');
    expect(entryRepo.find).not.toHaveBeenCalled();
  });

  it('getUserProgress uses COUNT/SUM instead of loading every answer', async () => {
    const qb = createMockQb<LearnEntry>();
    (entryRepo.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    qb.getRawOne.mockResolvedValue({ allAnswers: '3', correctAnswers: '2' });
    const streakSpy = jest.spyOn(service, 'getStreak').mockResolvedValue(4);
    const user: User = { id: 5 } as any;

    const res = await service.getUserProgress('SPEED_TEST' as any, user);

    expect(res).toEqual({ streak: 4, allAnswers: 3, correctAnswers: 2 });
    expect(streakSpy).toHaveBeenCalledWith('SPEED_TEST', user);
    expect(entryRepo.find).not.toHaveBeenCalled();
  });

  it('getLearningStats counts distinct words per period in one query, ISO weeks', async () => {
    const qb = createMockQb<LearnEntry>();
    (entryRepo.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    qb.getRawOne.mockResolvedValue({
      learnedToday: '1',
      learnedThisWeek: '7',
      learnedThisMonth: '20',
      learnedThisYear: null,
    });

    const res = await service.getLearningStats({ id: 9 } as any);

    expect(res).toEqual({ learnedToday: 1, learnedThisWeek: 7, learnedThisMonth: 20, learnedThisYear: 0 });
    expect(qb.where).toHaveBeenCalledWith('entry.userId = :userId', { userId: 9 });
    const selects = [...qb.select.mock.calls, ...qb.addSelect.mock.calls].map((call) => String(call[0]));
    expect(selects.every((sql) => sql.includes('COUNT(DISTINCT'))).toBe(true);
    expect(selects.some((sql) => sql.includes('YEARWEEK(entry.date, 3)'))).toBe(true);
    expect(qb.getRawOne).toHaveBeenCalledTimes(1);
  });

  it('getUserStreak computes consecutive days from distinct dates', async () => {
    const qb = createMockQb<LearnEntry>();
    (entryRepo.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    // today, yesterday, then a gap
    qb.getRawMany.mockResolvedValueOnce([{ day: day(0) }, { day: day(1) }, { day: day(3) }]);
    await expect(service.getUserStreak({ id: 11 } as any)).resolves.toBe(2);
    expect(qb.select).toHaveBeenCalledWith('DISTINCT DATE(entry.date)', 'day');

    // streak may end yesterday
    qb.getRawMany.mockResolvedValueOnce([{ day: day(1) }, { day: day(2) }, { day: day(3) }]);
    await expect(service.getUserStreak({ id: 11 } as any)).resolves.toBe(3);

    // Date objects (mysql2 default) work too
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    qb.getRawMany.mockResolvedValueOnce([{ day: d }]);
    await expect(service.getUserStreak({ id: 11 } as any)).resolves.toBe(1);

    // last activity 2+ days ago -> 0
    qb.getRawMany.mockResolvedValueOnce([{ day: day(4) }]);
    await expect(service.getUserStreak({ id: 11 } as any)).resolves.toBe(0);
  });

  it('getStreakInfo tells whether today already counts (streak at risk)', async () => {
    const qb = createMockQb<LearnEntry>();
    (entryRepo.createQueryBuilder as jest.Mock).mockReturnValue(qb);
    const day = (offset: number) => {
      const d = new Date();
      d.setDate(d.getDate() - offset);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    };

    qb.getRawMany.mockResolvedValueOnce([{ day: day(0) }, { day: day(1) }]);
    await expect(service.getStreakInfo({ id: 11 } as any)).resolves.toEqual({ streak: 2, playedToday: true });

    // played yesterday, not yet today: the streak is still alive but at risk
    qb.getRawMany.mockResolvedValueOnce([{ day: day(1) }, { day: day(2) }]);
    await expect(service.getStreakInfo({ id: 11 } as any)).resolves.toEqual({ streak: 2, playedToday: false });

    qb.getRawMany.mockResolvedValueOnce([]);
    await expect(service.getStreakInfo({ id: 11 } as any)).resolves.toEqual({ streak: 0, playedToday: false });
  });
});
