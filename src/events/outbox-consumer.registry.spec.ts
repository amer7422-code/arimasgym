import { OutboxConsumerRegistry, type OutboxConsumer } from './outbox-consumer.registry';

describe('OutboxConsumerRegistry', () => {
  const consumer = (eventTypes: string[]): OutboxConsumer => ({
    eventTypes,
    handle: jest.fn().mockResolvedValue(undefined),
  });

  it('registers only declared event types', () => {
    const registry = new OutboxConsumerRegistry([consumer(['member.created', 'member.updated'])]);
    expect(registry.eventTypes()).toEqual(['member.created', 'member.updated']);
    expect(registry.get('member.created')).toBeDefined();
    expect(registry.get('finance.payment.collected')).toBeUndefined();
  });

  it('rejects duplicate event handlers instead of choosing nondeterministically', () => {
    expect(() => new OutboxConsumerRegistry([
      consumer(['member.created']),
      consumer(['member.created']),
    ])).toThrow('Multiple outbox consumers registered');
  });

  it('rejects invalid event type declarations', () => {
    expect(() => new OutboxConsumerRegistry([consumer(['MEMBER_CREATED'])]))
      .toThrow('invalid event type');
  });

  it('allows an empty registry but exposes no claimable event types', () => {
    const registry = new OutboxConsumerRegistry([]);
    expect(registry.eventTypes()).toEqual([]);
  });
});
