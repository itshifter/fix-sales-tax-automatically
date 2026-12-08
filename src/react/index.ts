'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { TaxCalculationRequest, TaxCalculationResult } from '../types.js';

export type CalculateTaxFn = (
  request: TaxCalculationRequest,
  signal?: AbortSignal
) => Promise<TaxCalculationResult>;

export interface SalesTaxProviderProps {
  /** API endpoint URL (e.g. `'/api/tax/calculate'`) to POST requests to. */
  endpoint?: string;
  /** Custom calculation function (used instead of `endpoint` if provided). */
  calculate?: CalculateTaxFn;
  children: React.ReactNode;
}

interface SalesTaxContextValue {
  calculateTax: CalculateTaxFn;
}

const SalesTaxContext = createContext<SalesTaxContextValue | null>(null);

export function SalesTaxProvider({
  endpoint = '/api/tax/calculate',
  calculate,
  children,
}: SalesTaxProviderProps): React.ReactElement {
  const calculateTax = useCallback<CalculateTaxFn>(
    async (request, signal) => {
      if (calculate) {
        return calculate(request, signal);
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
        signal,
      });

      if (!response.ok) {
        const errorBody = (await response.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(errorBody?.message ?? `Tax calculation failed (${response.status})`);
      }

      return (await response.json()) as TaxCalculationResult;
    },
    [calculate, endpoint]
  );

  const value = useMemo(() => ({ calculateTax }), [calculateTax]);

  return React.createElement(SalesTaxContext.Provider, { value }, children);
}

export function useSalesTax(): SalesTaxContextValue {
  const ctx = useContext(SalesTaxContext);
  if (!ctx) {
    throw new Error('useSalesTax must be used within a <SalesTaxProvider>.');
  }
  return ctx;
}

export interface UseCartTaxOptions {
  /** Debounce delay in ms before triggering calculation. Defaults to 250ms. */
  debounceMs?: number;
  /** Set to false to pause automatic calculation (e.g. until address is entered). Defaults to true. */
  enabled?: boolean;
}

export interface UseCartTaxState {
  result: TaxCalculationResult | null;
  loading: boolean;
  error: Error | null;
  recalculate: () => void;
}

/**
 * Automatically recalculates cart sales tax when items, discounts, shipping,
 * or address change, with debouncing and AbortController race-condition safety.
 */
export function useCartTax(
  request: TaxCalculationRequest | null | undefined,
  options: UseCartTaxOptions = {}
): UseCartTaxState {
  const { calculateTax } = useSalesTax();
  const debounceMs = options.debounceMs ?? 250;
  const enabled = options.enabled ?? true;

  const [result, setResult] = useState<TaxCalculationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [triggerCount, setTriggerCount] = useState(0);

  const requestKey = useMemo(() => (request ? JSON.stringify(request) : ''), [request]);
  const latestRequestRef = useRef(request);
  latestRequestRef.current = request;

  const recalculate = useCallback(() => {
    setTriggerCount((c) => c + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !latestRequestRef.current || !requestKey) {
      setLoading(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const currentReq = latestRequestRef.current;
      if (!currentReq) return;

      setLoading(true);
      setError(null);

      try {
        const res = await calculateTax(currentReq, controller.signal);
        if (!controller.signal.aborted) {
          setResult(res);
          setLoading(false);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err : new Error(String(err)));
        setLoading(false);
      }
    }, debounceMs);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [calculateTax, debounceMs, enabled, requestKey, triggerCount]);

  return { result, loading, error, recalculate };
}
