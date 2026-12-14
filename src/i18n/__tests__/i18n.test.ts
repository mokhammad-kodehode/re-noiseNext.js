import { greetingFor } from '..';
import { en } from '../en';
import { pluralRu, ru } from '../ru';

describe('i18n', () => {
  it('declines Russian nouns', () => {
    const forms = (n: number) => pluralRu(n, 'звук', 'звука', 'звуков');
    expect([1, 2, 5, 11, 12, 21, 22, 25, 111, 104].map(forms)).toEqual([
      'звук',
      'звука',
      'звуков',
      'звуков',
      'звуков',
      'звук',
      'звука',
      'звуков',
      'звуков',
      'звука',
    ]);
    expect(ru.dock.sounds(3)).toBe('3 звука');
    expect(en.dock.sounds(1)).toBe('1 sound');
  });

  it('formats timer options', () => {
    expect(en.timer.option(45)).toBe('45 min');
    expect(en.timer.option(60)).toBe('1 hour');
    expect(ru.timer.option(120)).toBe('2 часа');
  });

  it('greets by time of day', () => {
    expect(greetingFor(new Date(2026, 0, 1, 7), en)).toBe('Good morning');
    expect(greetingFor(new Date(2026, 0, 1, 23, 30), ru)).toBe('Доброй ночи');
  });
});

describe('skipped-sounds note', () => {
  it('agrees with the count', () => {
    expect(en.shared.skipped(1)).toBe('1 sound from the link is not available.');
    expect(en.shared.skipped(3)).toBe('3 sounds from the link are not available.');
    expect(ru.shared.skipped(1)).toBe('1 звук из ссылки недоступен.');
    expect(ru.shared.skipped(2)).toBe('2 звука из ссылки недоступны.');
    expect(ru.shared.skipped(11)).toBe('11 звуков из ссылки недоступны.');
  });
});
