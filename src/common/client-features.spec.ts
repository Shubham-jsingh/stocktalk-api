import { supportsPolls } from './client-features';

describe('supportsPolls', () => {
  const from = (header?: string) =>
    supportsPolls({ headers: header ? { 'x-nabz-features': header } : {} });

  it('is only true for an app that says so', () => {
    expect(from('polls')).toBe(true);
    expect(from('hashtags, Polls')).toBe(true);
    expect(from()).toBe(false);
    expect(from('hashtags')).toBe(false);
    expect(from('pollsters')).toBe(false);
  });
});
