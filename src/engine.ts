import { normalizeAddress, normalizeStateCode } from './address.js';
import { prepareNormalizedRequest } from './math.js';
import {
  NormalizedTaxRequest,
  TaxAddress,
  TaxCalculationRequest,
  TaxCalculationResult,
  TaxError,
  TaxProvider,
} from './types.js';

export interface CacheOptions {
  /** Time-to-live in milliseconds. Defaults to 300_000 (5 minutes). */
  ttlMs?: number;
  /** Maximum cached entries before oldest entry is evicted. Defaults to 500. */
  maxEntries?: number;
}

export interface CachedTaxProvider extends TaxProvider {
  clearCache(): void;
}

interface CacheEntry {
  expiresAt: number;
  value: TaxCalculationResult;
}

function buildCacheKey(providerName: string, req: NormalizedTaxRequest): string {
  return JSON.stringify({
    p: providerName,
    c: req.currency,
    to: req.shippingAddress,
    from: req.originAddress,
    ship: req.shippingCents,
    ordDisc: req.orderDiscountCents,
    ex: req.customerTaxExempt,
    cert: req.exemptionCertificateId,
    items: req.items.map((i) => ({
      id: i.id,
      q: i.quantity,
      u: i.unitPriceCents,
      d: i.discountCents,
      t: i.taxable,
      tc: i.taxCode,
    })),
  });
}

/**
 * Wraps a TaxProvider with an in-memory TTL + LRU-style cache.
 */
export function withCache(provider: TaxProvider, options: CacheOptions = {}): CachedTaxProvider {
  const ttlMs = options.ttlMs ?? 300_000;
  const maxEntries = options.maxEntries ?? 500;
  const store = new Map<string, CacheEntry>();

  return {
    name: provider.name,

    clearCache(): void {
      store.clear();
    },

    async calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult> {
      const key = buildCacheKey(provider.name, request);
      const now = Date.now();
      const existing = store.get(key);

      if (existing) {
        if (existing.expiresAt > now) {
          // Refresh insertion order
          store.delete(key);
          store.set(key, existing);
          return { ...existing.value, cached: true };
        }
        store.delete(key);
      }

      const result = await provider.calculateTax(request);

      if (maxEntries > 0) {
        if (store.size >= maxEntries) {
          const oldestKey = store.keys().next().value;
          if (oldestKey !== undefined) {
            store.delete(oldestKey);
          }
        }
        store.set(key, {
          expiresAt: now + ttlMs,
          value: result,
        });
      }

      return { ...result, cached: false };
    },
  };
}

export interface FallbackProviderOptions {
  onError?: (error: unknown, providerName: string) => void;
}

/**
 * Tries providers in order, falling back to the next provider if one throws.
 */
export function createFallbackProvider(
  providers: TaxProvider[],
  options: FallbackProviderOptions = {}
): TaxProvider {
  if (providers.length === 0) {
    throw new TaxError('CONFIG_ERROR', 'createFallbackProvider requires at least one provider.');
  }

  return {
    name: providers.map((p) => p.name).join('>'),

    async calculateTax(request: NormalizedTaxRequest): Promise<TaxCalculationResult> {
      let lastError: unknown;
      for (const provider of providers) {
        try {
          return await provider.calculateTax(request);
        } catch (err) {
          lastError = err;
          options.onError?.(err, provider.name);
        }
      }
      if (lastError instanceof TaxError) {
        throw lastError;
      }
      throw new TaxError('PROVIDER_ERROR', 'All tax providers failed.', lastError);
    },
  };
}

export interface TaxPluginConfig {
  provider: TaxProvider;
  fallbackProvider?: TaxProvider;
  cache?: boolean | CacheOptions;
  nexusStates?: string[];
  defaultOriginAddress?: TaxAddress;
  onProviderError?: (error: unknown, providerName: string) => void;
}

export interface TaxPlugin {
  readonly providerName: string;
  calculateCartTax(request: TaxCalculationRequest): Promise<TaxCalculationResult>;
  clearCache(): void;
}

/**
 * Creates a configured sales tax plugin instance ready for server, API route,
 * or checkout calculation.
 */
export function createTaxPlugin(config: TaxPluginConfig): TaxPlugin {
  if (!config?.provider) {
    throw new TaxError('CONFIG_ERROR', 'createTaxPlugin requires a tax provider.');
  }

  const normalizedOrigin = config.defaultOriginAddress
    ? normalizeAddress(config.defaultOriginAddress)
    : undefined;

  const nexusSet = config.nexusStates
    ? new Set(
        config.nexusStates
          .map((s) => normalizeStateCode(s))
          .filter((s): s is string => Boolean(s))
      )
    : undefined;

  const activeProvider: TaxProvider = config.fallbackProvider
    ? createFallbackProvider([config.provider, config.fallbackProvider], {
        onError: config.onProviderError,
      })
    : config.provider;

  const cacheEnabled = config.cache !== false;
  const cachedProvider = cacheEnabled
    ? withCache(activeProvider, typeof config.cache === 'object' ? config.cache : undefined)
    : undefined;

  const finalProvider: TaxProvider = cachedProvider ?? activeProvider;

  return {
    providerName: activeProvider.name,

    clearCache(): void {
      cachedProvider?.clearCache();
    },

    async calculateCartTax(request: TaxCalculationRequest): Promise<TaxCalculationResult> {
      const withDefaults: TaxCalculationRequest = {
        ...request,
        ...(request.originAddress === undefined && normalizedOrigin !== undefined
          ? { originAddress: normalizedOrigin }
          : {}),
      };

      const normalized = prepareNormalizedRequest(withDefaults);

      if (
        nexusSet &&
        normalized.shippingAddress.country === 'US' &&
        (!normalized.shippingAddress.state || !nexusSet.has(normalized.shippingAddress.state))
      ) {
        return {
          currency: normalized.currency,
          subtotalCents: normalized.subtotalCents,
          discountCents: normalized.discountCents,
          taxableSubtotalCents: normalized.taxableSubtotalCents,
          shippingCents: normalized.shippingCents,
          shippingTaxCents: 0,
          taxCents: 0,
          totalCents: normalized.subtotalCents - normalized.discountCents + normalized.shippingCents,
          effectiveRate: 0,
          lineItems: normalized.items.map((item) => ({
            id: item.id,
            subtotalCents: item.subtotalCents,
            discountCents: item.discountCents,
            taxableAmountCents: item.taxableAmountCents,
            taxCents: 0,
            effectiveRate: 0,
            taxable: item.taxable,
          })),
          jurisdictions: [],
          provider: activeProvider.name,
          exemptReason: 'no_nexus',
          cached: false,
        };
      }

      return finalProvider.calculateTax(normalized);
    },
  };
}
