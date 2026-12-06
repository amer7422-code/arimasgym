import { AuditService } from './audit.service';
import type { PrismaService } from '../prisma/prisma.service';

describe('AuditService payload safety', () => {
  const create = jest.fn().mockResolvedValue({});
  const prisma = { auditLog: { create } } as unknown as PrismaService;
  const service = new AuditService(prisma);

  beforeEach(() => create.mockClear());

  it.each([
    { password: 'do-not-log' },
    { passwordHash: 'do-not-log' },
    { nested: { otpCode: '123456' } },
    { session: { refreshToken: 'do-not-log' } },
    { auth: { authorization: 'Bearer secret' } },
  ])('rejects sensitive fields before writing an audit row', async (data) => {
    await expect(service.record({
      action: 'TEST',
      entity: 'test',
      data,
    })).rejects.toThrow('Sensitive audit field is prohibited');
    expect(create).not.toHaveBeenCalled();
  });

  it('allows safe operational metadata', async () => {
    await service.record({
      action: 'TEST',
      entity: 'member',
      entityId: 'member-id',
      branchId: 'branch-id',
      data: { changed: ['fullName'], before: { status: 'ACTIVE' }, after: { status: 'INACTIVE' } },
    });
    expect(create).toHaveBeenCalledTimes(1);
  });
});
