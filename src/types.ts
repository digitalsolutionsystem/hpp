/**
 * Types and interfaces for Kalkulator HPP (Harga Pokok Penjualan)
 */

export enum CalculationMode {
  MANUFACTURING = 'MANUFACTURING', // Manufaktur, Kuliner, Produksi Sendiri
}

export interface ManufacturingCost {
  id: string;
  name: string;
  amount: number;
}

export interface ManufacturingState {
  rawMaterials: ManufacturingCost[];
  directLabor: ManufacturingCost[];
  overheadCosts: ManufacturingCost[];
  producedUnits: number;
}

export interface MarkupState {
  method: 'margin' | 'markup'; // Margin (dari Harga Jual) vs Markup (dari HPP)
  percentage: number;
}

export interface SavedCalculation {
  id: string;
  productName: string;
  timestamp: number;
  mode: CalculationMode;
  producedUnits: number;
  totalHPP: number;
  hppPerUnit: number;
  sellingPrice: number;
  grossProfitPerUnit: number;
  grossProfitTotal: number;
  marginPercentage: number;
  costBreakdown: {
    category: string;
    amount: number;
    percentage: number;
  }[];
}
