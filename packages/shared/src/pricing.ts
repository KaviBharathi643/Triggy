export interface PricingConfig {
  deliveryFeeInr: number;
  taxRatePercent: number;
}

export const DEFAULT_PRICING_CONFIG: PricingConfig = {
  deliveryFeeInr: 0,
  taxRatePercent: 0,
};

export interface PricedLineItem {
  unitPrice: number;
  quantity: number;
}

export interface OrderPricingBreakdown {
  subtotal: number;
  deliveryFee: number;
  tax: number;
  total: number;
  requiresHighValueConfirm: boolean;
}

export function calculateOrderPricing(
  items: readonly PricedLineItem[],
  config: PricingConfig = DEFAULT_PRICING_CONFIG
): OrderPricingBreakdown {
  const subtotal = items.reduce(
    (sum, item) => sum + item.unitPrice * item.quantity,
    0
  );
  const deliveryFee = subtotal > 0 ? Math.max(0, Math.round(config.deliveryFeeInr)) : 0;
  const tax =
    subtotal > 0
      ? Math.max(0, Math.round((subtotal * config.taxRatePercent) / 100))
      : 0;
  const total = subtotal + deliveryFee + tax;

  return {
    subtotal,
    deliveryFee,
    tax,
    total,
    requiresHighValueConfirm: total > 2000,
  };
}
