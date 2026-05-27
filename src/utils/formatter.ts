/**
 * Formatter utilities for Indonesian Rupiah (IDR) and percentage calculations
 */

/**
 * Format a number into standard Indonesian Rupiah (e.g. Rp 150.000)
 */
export function formatRupiah(value: number, includeSymbol = true): string {
  if (isNaN(value) || value === null || value === undefined) {
    return includeSymbol ? 'Rp 0' : '0';
  }
  
  const formatter = new Intl.NumberFormat('id-ID', {
    style: 'decimal',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  });

  return includeSymbol ? `Rp ${formatter.format(value)}` : formatter.format(value);
}

/**
 * Safe conversion of dynamic inputs to numbers
 */
export function parseInputNumber(value: string): number {
  if (!value) return 0;
  // Remove formatting characters if input is masked, although we'll use clean number inputs
  const clean = value.replace(/[^0-9.-]/g, '');
  const parsed = parseFloat(clean);
  return isNaN(parsed) ? 0 : parsed;
}

/**
 * Calculate Selling price based on desired margin or markup
 * HPP = Cost of Goods Sold
 * Method:
 * - 'margin' (Margin Keuntungan): Price = HPP / (1 - Margin%)
 * - 'markup' (Markup Harga): Price = HPP + (HPP * Markup%)
 */
export function calculateSellingPrice(hpp: number, percentage: number, method: 'margin' | 'markup'): number {
  if (hpp <= 0) return 0;
  if (method === 'margin') {
    const marginRatio = percentage / 100;
    if (marginRatio >= 1) return hpp; // Prevent division by zero or negative price
    return Math.round(hpp / (1 - marginRatio));
  } else {
    return Math.round(hpp * (1 + percentage / 100));
  }
}

/**
 * Format date nicely for history timestamps
 */
export function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}
