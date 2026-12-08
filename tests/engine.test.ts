import { describe, expect, it, vi } from 'vitest';
import {
  TaxError,
  TaxProvider,
  createFallbackProvider,
  createTaxPlugin,
} from '../src/index.js';
import { createLocalRateProvider } from '../src/providers/index.js';

describe('Tax Engine (createTaxPlugin, cache, fallback)', () => {
  it('caches identical requests and clears cache on demand', async () => {
    const inner = createLocalRateProvider();
    const spy = vi.spyOn(inner, 'calculateTax');

    const plugin = createTaxPlugin({
      provider: inner,
      cache: { ttlMs: 60_000, maxEntries: 10 },
    });

    const req = {
      items: [{ id: 'item-1', quantity: 1, unitPriceCents: 2000 }],
      shippingAddress: { country: 'US', state: 'CA' },
    };

    const first = await plugin.calculateCartTax(req);
    const second = await plugin.calculateCartTax(req);

    expect(first.cached).toBe(false);
    expect(second.cached).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

    plugin.clearCache();
    const third = await plugin.calculateCartTax(req);
    expect(third.cached).toBe(false);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('falls back to secondary provider when primary fails', async () => {
    const failingPrimary: TaxProvider = {
      name: 'primary',
      async calculateTax() {
        throw new TaxError('PROVIDER_ERROR', 'Primary down');
      },
    };
    const onError = vi.fn();
    const fallback = createFallbackProvider(
      [failingPrimary, createLocalRateProvider()],
      { onError }
    );

    const plugin = createTaxPlugin({ provider: fallback, cache: false });
    const res = await plugin.calculateCartTax({
      items: [{ id: 'item-1', quantity: 1, unitPriceCents: 1000 }],
      shippingAddress: { country: 'US', state: 'CA' },
    });

    expect(onError).toHaveBeenCalledTimes(1);
    expect(res.provider).toBe('local');
    expect(res.taxCents).toBe(73);
  });

  it('enforces nexusStates at the plugin level', async () => {
    const plugin = createTaxPlugin({
      provider: createLocalRateProvider(),
      nexusStates: ['TX'],
    });

    const res = await plugin.calculateCartTax({
      items: [{ id: 'item-1', quantity: 1, unitPriceCents: 1000 }],
      shippingAddress: { country: 'US', state: 'CA' },
    });

    expect(res.taxCents).toBe(0);
    expect(res.exemptReason).toBe('no_nexus');
  });
});
