import { registerDecorator, ValidationOptions } from 'class-validator';

/**
 * Review content check R3 (SKILL.md section 7.3): rejects gibberish, keyboard
 * mashing, emoji/symbol spam, links and copy-paste repetition. Works on any
 * Unicode letters, so English, Filipino and Cebuano text all pass. Length
 * limits are separate @Length rules. Returns the problem, or null when fine.
 */
export function meaningfulTextProblem(
  value: string,
  minWords: number,
): string | null {
  const text = value.trim();
  const words = (text.toLowerCase().match(/[\p{L}\p{N}']+/gu) ?? []).filter(
    (w) => /\p{L}/u.test(w),
  );
  const nonSpace = text.replace(/\s/g, '');
  const letters = (nonSpace.match(/\p{L}/gu) ?? []).length;
  if (words.length < minWords) {
    return `must contain at least ${minWords} word(s)`;
  }
  if (nonSpace.length && letters / nonSpace.length < 0.6) {
    return 'must be mostly words, not symbols, numbers or emoji';
  }
  if (/(.)\1{5,}/u.test(text)) {
    return 'must not repeat a character 6 or more times in a row';
  }
  if (/(https?:\/\/|www\.)\S+/i.test(text) || /\S+@\S+\.\S+/.test(text)) {
    return 'must not contain links or email addresses';
  }
  if (words.some((w) => w.length >= 6 && !/[aeiouy]/.test(w))) {
    return 'looks like random typing';
  }
  if (words.length >= 8 && new Set(words).size / words.length < 0.4) {
    return 'repeats the same words too often';
  }
  return null;
}

/**
 * `@IsMeaningfulText({ minWords: 4 })`. Error message: `${property} ${problem}`.
 * Non-strings are left to @IsString.
 */
export function IsMeaningfulText(
  options: { minWords: number },
  validationOptions?: ValidationOptions,
): PropertyDecorator {
  return (target: object, propertyName: string | symbol) => {
    registerDecorator({
      name: 'isMeaningfulText',
      target: target.constructor,
      propertyName: propertyName as string,
      constraints: [options.minWords],
      options: validationOptions,
      validator: {
        validate: (value: unknown) =>
          typeof value !== 'string' ||
          meaningfulTextProblem(value, options.minWords) === null,
        defaultMessage: (args) =>
          `${args?.property} ${
            meaningfulTextProblem(String(args?.value), options.minWords) ??
            'is not meaningful text'
          }`,
      },
    });
  };
}
