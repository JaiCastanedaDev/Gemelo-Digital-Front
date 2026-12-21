import { describe, expect, it } from 'vitest';
import { twinLink } from './twinLink';

describe('twinLink', () => {
  it('incluye la torre del sensor', () => {
    expect(twinLink('acc-t1-sotano', 'tower-1', true)).toBe('/gemelo?sensor=acc-t1-sotano&torre=tower-1');
  });
  it('un sensor sin torre va a zonas comunes', () => {
    expect(twinLink('co2-gym', null, true)).toBe('/gemelo?sensor=co2-gym&torre=common');
  });
  it('sin torres en el conjunto o sin dato de torre no añade torre', () => {
    expect(twinLink('co2-gym', null, false)).toBe('/gemelo?sensor=co2-gym');
    expect(twinLink('co2-gym', undefined, true)).toBe('/gemelo?sensor=co2-gym');
  });
});
