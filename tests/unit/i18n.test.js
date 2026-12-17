// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { checkI18n } from '../../scripts/check-i18n.mjs';

describe('translation files', () => {
  it('every key used in src exists in en, and en/hi/mr have identical keys and placeholders', () => {
    expect(checkI18n()).toEqual([]);
  });
});
