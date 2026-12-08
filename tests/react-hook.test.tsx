// @vitest-environment happy-dom
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTaxPlugin } from '../src/index.js';
import { createLocalRateProvider } from '../src/providers/index.js';
import { SalesTaxProvider, useCartTax } from '../src/react/index.js';

afterEach(() => {
  cleanup();
});

function TaxPreview({ state }: { state: string }) {
  const { result, loading, error } = useCartTax(
    {
      items: [{ id: 'sku-1', quantity: 1, unitPriceCents: 1000 }],
      shippingAddress: { country: 'US', state },
    },
    { debounceMs: 20 }
  );

  if (loading) return React.createElement('div', null, 'loading');
  if (error) return React.createElement('div', null, `error:${error.message}`);
  if (!result) return React.createElement('div', null, 'empty');
  return React.createElement('div', null, `tax:${result.taxCents}`);
}

describe('useCartTax & SalesTaxProvider', () => {
  it('automatically calculates and updates tax when address changes', async () => {
    const plugin = createTaxPlugin({ provider: createLocalRateProvider() });
    const calculateSpy = vi.fn((req) => plugin.calculateCartTax(req));

    const { rerender } = render(
      <SalesTaxProvider calculate={calculateSpy}>
        <TaxPreview state="CA" />
      </SalesTaxProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('tax:73')).toBeTruthy();
    });

    rerender(
      <SalesTaxProvider calculate={calculateSpy}>
        <TaxPreview state="OR" />
      </SalesTaxProvider>
    );

    await waitFor(() => {
      expect(screen.getByText('tax:0')).toBeTruthy();
    });

    expect(calculateSpy).toHaveBeenCalledTimes(2);
  });
});
