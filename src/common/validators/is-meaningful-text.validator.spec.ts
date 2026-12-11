import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  IsMeaningfulText,
  meaningfulTextProblem,
} from './is-meaningful-text.validator';

describe('meaningfulTextProblem', () => {
  it.each([
    [
      'English',
      'The iced latte was great but we waited twenty minutes for it.',
    ],
    ['Filipino', 'Masarap ang kape dito at mababait ang mga staff nila.'],
    ['Cebuano', 'Lami kaayo ang pagkaon diri ug barato pa gyud ang presyo.'],
    [
      'accents and apostrophes',
      "Café's ube champorado was niño-approved, salamat!",
    ],
    ['a few numbers', 'We paid 250 pesos for 2 drinks and a cake slice.'],
  ])('accepts %s text', (_label, text) => {
    expect(meaningfulTextProblem(text, 4)).toBeNull();
  });

  it('needs the minimum number of words (numbers alone are not words)', () => {
    expect(meaningfulTextProblem('Nice place', 4)).toBe(
      'must contain at least 4 word(s)',
    );
    expect(meaningfulTextProblem('100 200 300 400 good', 4)).toBe(
      'must contain at least 4 word(s)',
    );
    expect(meaningfulTextProblem('Great', 1)).toBeNull();
  });

  it('rejects symbol, number and emoji spam', () => {
    expect(
      meaningfulTextProblem('good food here ok 🔥🔥🔥🔥🔥🔥🔥🔥🔥🔥 !!!!', 4),
    ).toBe('must be mostly words, not symbols, numbers or emoji');
  });

  it('rejects a character repeated 6+ times (V18)', () => {
    expect(
      meaningfulTextProblem('This place was goooooood and very nice', 4),
    ).toBe('must not repeat a character 6 or more times in a row');
    // five in a row is still fine
    expect(
      meaningfulTextProblem('This place was goooood and very nice', 4),
    ).toBeNull();
  });

  it('rejects links and email addresses (V19)', () => {
    const link = 'Great deals for everyone at https://spam.example today';
    expect(meaningfulTextProblem(link, 4)).toBe(
      'must not contain links or email addresses',
    );
    expect(
      meaningfulTextProblem('Visit www.spam.example for great deals', 4),
    ).toBe('must not contain links or email addresses');
    expect(
      meaningfulTextProblem('Email me at someone@spam.example for deals', 4),
    ).toBe('must not contain links or email addresses');
  });

  it('rejects keyboard mashing (V17)', () => {
    expect(meaningfulTextProblem('asdfghjkl qwrtyp zxcvbnm lkjhgf', 4)).toBe(
      'looks like random typing',
    );
  });

  it('rejects copy-paste repetition', () => {
    expect(
      meaningfulTextProblem('good good good good good good place place', 4),
    ).toBe('repeats the same words too often');
  });
});

class Sample {
  @IsMeaningfulText({ minWords: 4 })
  review_text!: unknown;
}

describe('@IsMeaningfulText', () => {
  const errors = (review_text: unknown) =>
    validateSync(plainToInstance(Sample, { review_text }));

  it('passes good text and leaves non-strings to @IsString', () => {
    expect(errors('The staff were friendly and fast today.')).toHaveLength(0);
    expect(errors(42)).toHaveLength(0);
  });

  it('reports `${property} ${problem}`', () => {
    const [error] = errors('asdfghjkl qwrtyp zxcvbnm lkjhgf');
    expect(error.constraints).toStrictEqual({
      isMeaningfulText: 'review_text looks like random typing',
    });
  });
});
