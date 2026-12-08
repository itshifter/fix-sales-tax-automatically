import type { TaxPlugin } from '../engine.js';
import { TaxCalculationRequest, TaxError } from '../types.js';

export interface TaxRouteHandlerOptions {
  /** Optional hook to log or transform unexpected errors. */
  onError?: (error: unknown) => void;
}

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
    },
  });
}

/**
 * Creates a Web Standard `(req: Request) => Promise<Response>` handler
 * compatible with Next.js App Router (`export const POST = createTaxRouteHandler(taxPlugin)`).
 */
export function createTaxRouteHandler(
  plugin: TaxPlugin,
  options: TaxRouteHandlerOptions = {}
): (req: Request) => Promise<Response> {
  return async (req: Request): Promise<Response> => {
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return jsonResponse(
        { error: 'INVALID_JSON', message: 'Request body must be valid JSON.' },
        400
      );
    }

    try {
      const result = await plugin.calculateCartTax(body as TaxCalculationRequest);
      return jsonResponse(result, 200);
    } catch (err) {
      options.onError?.(err);

      if (err instanceof TaxError) {
        const status = err.code === 'PROVIDER_ERROR' ? 502 : 400;
        return jsonResponse({ error: err.code, message: err.message }, status);
      }

      return jsonResponse(
        { error: 'INTERNAL_ERROR', message: 'Failed to calculate sales tax.' },
        500
      );
    }
  };
}
