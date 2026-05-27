/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useState, useEffect, useMemo } from 'react';
import { 
  Calculator, 
  Plus, 
  Trash2, 
  Download, 
  Info, 
  Layers, 
  Store, 
  RefreshCw, 
  Search, 
  Share2, 
  ChevronRight, 
  ArrowRight,
  TrendingUp, 
  Package, 
  DollarSign, 
  CheckCircle,
  HelpCircle,
  AlertCircle,
  Users,
  Database,
  ExternalLink,
  LogIn,
  LogOut,
  FileSpreadsheet
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

import { CalculationMode, SavedCalculation } from './types';
import { formatRupiah, calculateSellingPrice, formatDate } from './utils/formatter';
import HPPBreakdownVisual from './components/HPPBreakdownVisual';
import { 
  initAuth, 
  googleSignIn, 
  logout, 
  checkSpreadsheetExists, 
  createSpreadsheet, 
  appendCalculationToSheet 
} from './utils/googleSheets';

interface RawMaterialItem {
  id: string;
  name: string;
  amount: string;
  isCalculated?: boolean;
  unitPrice?: string;
  unitYield?: string;
  unitName?: string;
  hasLabor?: boolean;
  laborDailyWage?: string;
  laborDailyOutput?: string;
}

interface OverheadItem {
  id: string;
  name: string;
  amount: string;
}

export default function App() {
  // 1. Core States
  const activeMode = CalculationMode.MANUFACTURING;
  const [productName, setProductName] = useState<string>('');
  const [searchHistoryQuery, setSearchHistoryQuery] = useState<string>('');

  // 1a. Manufacturing Inputs
  const [rawMaterialItems, setRawMaterialItems] = useState<RawMaterialItem[]>([
    { 
      id: '1', 
      name: 'Bahan Baku Kain (Katun)', 
      amount: '2000000',
      isCalculated: true,
      unitPrice: '20000',
      unitYield: '10',
      unitName: 'Meter',
      hasLabor: true,
      laborDailyWage: '150000',
      laborDailyOutput: '50'
    }
  ]);
  const [overheadItems, setOverheadItems] = useState<OverheadItem[]>([
    { id: '1', name: 'Biaya Listrik Pabrik & Air', amount: '1000000' },
    { id: '2', name: 'Biaya Sewa Tempat (Proporsional)', amount: '1000000' },
    { id: '3', name: 'Kuota Internet, Gas & Susut Alat', amount: '500000' }
  ]);
  const [mProducedUnits, setMProducedUnits] = useState<string>('1000');

  // 1c. Pricing Strategy
  const [markupPercentage, setMarkupPercentage] = useState<number>(30); // 30% Default

  // 1d. Notification & History state
  const [savedCalculations, setSavedCalculations] = useState<SavedCalculation[]>([]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Google Sheets integration state
  const [googleUser, setGoogleUser] = useState<any>(null);
  const [googleToken, setGoogleToken] = useState<string | null>(null);
  const [spreadsheetId, setSpreadsheetId] = useState<string | null>(null);
  const [isCheckingSheet, setIsCheckingSheet] = useState<boolean>(false);
  const [isLoggingIn, setIsLoggingIn] = useState<boolean>(false);
  const [isSyncingHistory, setIsSyncingHistory] = useState<boolean>(false);
  const [isSheetActive, setIsSheetActive] = useState<boolean>(false);

  // 2. Load Saved Calculations on Mount & Init Google Sheets Auth
  useEffect(() => {
    // a. Load local history
    const saved = localStorage.getItem('cogs_calculations_history');
    if (saved) {
      try {
        setSavedCalculations(JSON.parse(saved));
      } catch (e) {
        console.error("Error reading calculation history.", e);
      }
    }

    // b. Load stored spreadsheet ID
    const savedSheetId = localStorage.getItem('herp_spreadsheet_id');
    if (savedSheetId) {
      setSpreadsheetId(savedSheetId);
    }

    // c. Firebase Auth State Observer
    const unsubscribe = initAuth(
      async (user, token) => {
        setGoogleUser(user);
        setGoogleToken(token);
        
        // Check sheet validity if we already have one saved
        if (savedSheetId) {
          setIsCheckingSheet(true);
          const exists = await checkSpreadsheetExists(token, savedSheetId);
          setIsSheetActive(exists);
          setIsCheckingSheet(false);
        }
      },
      () => {
        setGoogleUser(null);
        setGoogleToken(null);
        setIsSheetActive(false);
      }
    );

    return () => unsubscribe();
  }, []);

  const handleGoogleLogin = async () => {
    setIsLoggingIn(true);
    try {
      const res = await googleSignIn();
      if (res) {
        setGoogleUser(res.user);
        setGoogleToken(res.accessToken);
        triggerToast("Akun Google berhasil dihubungkan!");

        const savedSheetId = localStorage.getItem('herp_spreadsheet_id');
        if (savedSheetId) {
          setIsCheckingSheet(true);
          const exists = await checkSpreadsheetExists(res.accessToken, savedSheetId);
          setIsSheetActive(exists);
          setIsCheckingSheet(false);
        }
      }
    } catch (e) {
      console.error("Google login failed:", e);
      triggerToast("Gagal masuk dengan Google.");
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleGoogleLogout = async () => {
    if (window.confirm("Apakah Anda yakin ingin memutuskan sambungan Google Sheets?")) {
      try {
        await logout();
        setGoogleUser(null);
        setGoogleToken(null);
        setIsSheetActive(false);
        triggerToast("Akun Google berhasil diputuskan.");
      } catch (e) {
        console.error("Google logout failed:", e);
      }
    }
  };

  const handleCreateNewSpreadsheet = async () => {
    if (!googleToken) {
      triggerToast("Silakan masuk dengan Google terlebih dahulu.");
      return;
    }

    setIsCheckingSheet(true);
    try {
      const newSheetId = await createSpreadsheet(googleToken);
      setSpreadsheetId(newSheetId);
      setIsSheetActive(true);
      localStorage.setItem('herp_spreadsheet_id', newSheetId);
      triggerToast("Spreadsheet Baru 'H-ERP Kalkulator HPP Data' berhasil dibuat!");
    } catch (e) {
      console.error("Failed to create spreadsheet:", e);
      triggerToast("Gagal membuat Spreadsheet Baru.");
    } finally {
      setIsCheckingSheet(false);
    }
  };

  const handleSyncAllHistory = async () => {
    if (!googleToken || !spreadsheetId || !isSheetActive) {
      triggerToast("Google Sheet belum aktif atau tersambung.");
      return;
    }

    if (savedCalculations.length === 0) {
      triggerToast("Tidak ada riwayat kalkulasi untuk disinkronisasi.");
      return;
    }

    if (!window.confirm(`Apakah Anda yakin ingin mengunggah ${savedCalculations.length} data riwayat ke Google Spreadsheet?`)) {
      return;
    }

    setIsSyncingHistory(true);
    let successCount = 0;
    try {
      const listToSync = [...savedCalculations].reverse(); // oldest first
      for (const calc of listToSync) {
        await appendCalculationToSheet(googleToken, spreadsheetId, calc);
        successCount++;
      }
      triggerToast(`✓ Berhasil menyinkronkan ${successCount} riwayat ke Google Spreadsheet!`);
    } catch (e) {
      console.error("Partial sync failed:", e);
      triggerToast(`Sinkronisasi terhenti. Berhasil mengunggah ${successCount} data.`);
    } finally {
      setIsSyncingHistory(false);
    }
  };

  // Show Toast Toast
  const triggerToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => {
      setToastMessage(null);
    }, 3500);
  };

  // Convert input string safely
  const parseNum = (val: string): number => {
    const num = parseFloat(val);
    return isNaN(num) ? 0 : num;
  };

  const totalRawMaterials = useMemo(() => {
    return rawMaterialItems.reduce((acc, item) => {
      if (item.isCalculated) {
        const uPrice = parseNum(item.unitPrice || '0');
        const uYield = Math.max(1, parseNum(item.unitYield || '1'));
        const produced = parseNum(mProducedUnits);
        const itemAmount = (uPrice / uYield) * produced;
        return acc + itemAmount;
      }
      return acc + parseNum(item.amount);
    }, 0);
  }, [rawMaterialItems, mProducedUnits]);

  const totalMaterialLabor = useMemo(() => {
    return rawMaterialItems.reduce((acc, item) => {
      if (item.hasLabor) {
        const uWage = parseNum(item.laborDailyWage || '0');
        const uOutput = Math.max(1, parseNum(item.laborDailyOutput || '1'));
        const produced = parseNum(mProducedUnits);
        const itemLaborAmount = (uWage / uOutput) * produced;
        return acc + itemLaborAmount;
      }
      return acc;
    }, 0);
  }, [rawMaterialItems, mProducedUnits]);

  const totalOverhead = useMemo(() => {
    return overheadItems.reduce((acc, item) => acc + parseNum(item.amount), 0);
  }, [overheadItems]);

  // 3. Computed Variables
  const computedValues = useMemo(() => {
    const raw = totalRawMaterials;
    const labor = totalMaterialLabor;
    const overhead = totalOverhead;
    const produced = Math.max(1, parseNum(mProducedUnits));

    const totalHPP = raw + labor + overhead;
    const hppPerUnit = totalHPP / produced;

    // Markup is calculated only from raw materials & labor costs (excluding overhead)
    const totalCostToMarkup = raw + labor;
    const costToMarkupPerUnit = totalCostToMarkup / produced;

    const profitPerUnit = Math.round(costToMarkupPerUnit * (markupPercentage / 100));
    const suggestedPrice = Math.round(hppPerUnit + profitPerUnit);
    const totalProfit = profitPerUnit * produced;

    const breakdown = [
      { name: 'Bahan Baku', amount: raw, color: 'bg-indigo-500' },
      { name: 'Tenaga Kerja', amount: labor, color: 'bg-emerald-500' },
      { name: 'Overhead Pabrik', amount: overhead, color: 'bg-amber-500' },
    ];

    return {
      totalHPP,
      hppPerUnit,
      suggestedPrice,
      profitPerUnit,
      totalProfit,
      breakdown,
      volume: produced,
      labelVolume: 'Pcs Produksi',
      isPricingStrategyEnabled: markupPercentage > 0,
    };
  }, [
    totalRawMaterials, totalMaterialLabor, totalOverhead, mProducedUnits,
    markupPercentage
  ]);

  // Handle saving the calculation 
  const handleSaveCalculation = async (e: React.FormEvent) => {
    e.preventDefault();
    const finalName = productName.trim() || 'Produk Baru';

    const newCalculation: SavedCalculation = {
      id: crypto.randomUUID(),
      productName: finalName,
      timestamp: Date.now(),
      mode: activeMode,
      producedUnits: computedValues.volume,
      totalHPP: computedValues.totalHPP,
      hppPerUnit: computedValues.hppPerUnit,
      sellingPrice: computedValues.suggestedPrice,
      grossProfitPerUnit: computedValues.profitPerUnit,
      grossProfitTotal: computedValues.totalProfit,
      marginPercentage: markupPercentage,
      costBreakdown: computedValues.breakdown.map(item => {
        const total = computedValues.totalHPP || 1;
        return {
          category: item.name,
          amount: item.amount,
          percentage: (item.amount / total) * 100
        };
      })
    };

    const updated = [newCalculation, ...savedCalculations];
    setSavedCalculations(updated);
    localStorage.setItem('cogs_calculations_history', JSON.stringify(updated));
    setProductName('');

    // Google Sheets Auto-append sync if connected
    if (googleToken && spreadsheetId && isSheetActive) {
      try {
        await appendCalculationToSheet(googleToken, spreadsheetId, newCalculation);
        triggerToast(`"${finalName}" berhasil disimpan & diunggah otomatis ke Google Sheets.`);
      } catch (sheetsErr) {
        console.error("Google Sheets automatic sync failed:", sheetsErr);
        triggerToast(`"${finalName}" disimpan lokal, tapi gagal sinkronisasi ke Google Sheets.`);
      }
    } else {
      triggerToast(`Harga Jual untuk "${finalName}" berhasil disimpan ke riwayat lokal.`);
    }
  };

  // Delete individual item from history
  const handleDeleteItem = (id: string) => {
    const updated = savedCalculations.filter(item => item.id !== id);
    setSavedCalculations(updated);
    localStorage.setItem('cogs_calculations_history', JSON.stringify(updated));
    triggerToast('Simulasi produk berhasil dihapus dari riwayat.');
  };

  // Clear all history
  const handleClearHistory = () => {
    if (window.confirm('Apakah Anda yakin ingin menghapus semua riwayat kalkulasi?')) {
      setSavedCalculations([]);
      localStorage.removeItem('cogs_calculations_history');
      triggerToast('Seluruh riwayat berhasil dibersihkan.');
    }
  };

  // Reset current form to zero or defaults
  const handleResetForm = () => {
    setRawMaterialItems([
      { 
        id: '1', 
        name: 'Bahan Baku Kain (Katun)', 
        amount: '2000000', 
        isCalculated: true, 
        unitPrice: '20000', 
        unitYield: '10', 
        unitName: 'Meter',
        hasLabor: true,
        laborDailyWage: '150000',
        laborDailyOutput: '50'
      }
    ]);
    setOverheadItems([
      { id: '1', name: 'Biaya Listrik Pabrik & Air', amount: '1000000' },
      { id: '2', name: 'Biaya Sewa Tempat (Proporsional)', amount: '1000000' },
      { id: '3', name: 'Kuota Internet, Gas & Susut Alat', amount: '500000' }
    ]);
    setMProducedUnits('1000');
    setMarkupPercentage(30);
    triggerToast('Formulir berhasil direset ke nilai sampel.');
  };

  // Export detailed HPP report to a highly polished HTML report file
  const handleDownloadDetailedReport = () => {
    const pName = productName.trim() || 'Produk Baru';
    const raw = totalRawMaterials;
    const labor = totalMaterialLabor;
    const overhead = totalOverhead;
    const produced = Math.max(1, parseNum(mProducedUnits));
    const totalHPP = raw + labor + overhead;
    const hppPerUnit = totalHPP / produced;

    const totalCostToMarkup = raw + labor;
    const costToMarkupPerUnit = totalCostToMarkup / produced;
    const profitPerUnit = Math.round(costToMarkupPerUnit * (markupPercentage / 100));
    const suggestedPrice = Math.round(hppPerUnit + profitPerUnit);
    const totalProfit = profitPerUnit * produced;

    const dateStr = new Date().toLocaleDateString('id-ID', {
      weekday: 'long',
      year: 'numeric',
      month: 'long',
      day: 'numeric'
    });
    const timeStr = new Date().toLocaleTimeString('id-ID', {
      hour: '2-digit',
      minute: '2-digit'
    });

    // Building table rows for materials
    const rawMaterialRows = rawMaterialItems.map((item, index) => {
      const isCalc = !!item.isCalculated;
      let calcFormula = '-';
      let batchCost = parseNum(item.amount);
      if (isCalc) {
        const uPrice = parseNum(item.unitPrice || '0');
        const uYield = Math.max(1, parseNum(item.unitYield || '1'));
        batchCost = (uPrice / uYield) * produced;
        calcFormula = `(${formatRupiah(uPrice)} / ${uYield} ${item.unitName || 'Unit'}) x ${produced} pcs`;
      }
      const unitCost = batchCost / produced;

      return `
        <tr>
          <td style="text-align: center; font-family: 'JetBrains Mono', monospace;">${index + 1}</td>
          <td style="font-weight: 600;">${item.name}</td>
          <td>
            <span class="badge ${isCalc ? 'badge-indigo' : 'badge-slate'}" style="white-space: nowrap;">
              ${isCalc ? 'Formula Bahan' : 'Input Manual'}
            </span>
          </td>
          <td style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #64748b;">${calcFormula}</td>
          <td style="text-align: right; font-family: 'JetBrains Mono', monospace; font-weight: 600; white-space: nowrap;">${formatRupiah(batchCost)}</td>
          <td style="text-align: right; font-family: 'JetBrains Mono', monospace; color: #4f46e5; font-weight: 700; white-space: nowrap;">${formatRupiah(unitCost)}</td>
        </tr>
      `;
    }).join('');

    // Building table rows for labor
    const laborItems = rawMaterialItems.filter(item => item.hasLabor);
    const laborRows = laborItems.length > 0 ? laborItems.map((item, index) => {
      const uWage = parseNum(item.laborDailyWage || '0');
      const uOutput = Math.max(1, parseNum(item.laborDailyOutput || '1'));
      const batchCost = (uWage / uOutput) * produced;
      const unitCost = batchCost / produced;
      const calcFormula = `(${formatRupiah(uWage)} per hari / ${uOutput} pcs output) x ${produced} pcs`;

      return `
        <tr>
          <td style="text-align: center; font-family: 'JetBrains Mono', monospace;">${index + 1}</td>
          <td style="font-weight: 600;">Pekerja: ${item.name}</td>
          <td style="font-family: 'JetBrains Mono', monospace; font-size: 11px; color: #64748b;">${calcFormula}</td>
          <td style="text-align: right; font-family: 'JetBrains Mono', monospace; font-weight: 600; white-space: nowrap;">${formatRupiah(batchCost)}</td>
          <td style="text-align: right; font-family: 'JetBrains Mono', monospace; color: #059669; font-weight: 700; white-space: nowrap;">${formatRupiah(unitCost)}</td>
        </tr>
      `;
    }).join('') : `<tr><td colspan="5" style="text-align: center; color: #94a3b8; padding: 1.5rem;">Tidak ada alokasi tenaga kerja langsung dalam daftar bahan baku.</td></tr>`;

    // Building table rows for overhead
    const overheadRows = overheadItems.map((item, index) => {
      const batchCost = parseNum(item.amount);
      const unitCost = batchCost / produced;

      return `
        <tr>
          <td style="text-align: center; font-family: 'JetBrains Mono', monospace;">${index + 1}</td>
          <td style="font-weight: 600;">${item.name}</td>
          <td style="text-align: right; font-family: 'JetBrains Mono', monospace; font-weight: 600; white-space: nowrap;">${formatRupiah(batchCost)}</td>
          <td style="text-align: right; font-family: 'JetBrains Mono', monospace; color: #d97706; font-weight: 700; white-space: nowrap;">${formatRupiah(unitCost)}</td>
        </tr>
      `;
    }).join('');

    const htmlContent = `<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Laporan Rincian HPP - ${pName}</title>
  <link href="https://fonts.googleapis.com/css2?family=Inter:wght@300;400;500;600;700;800;900&family=JetBrains+Mono:wght@400;500;700&display=swap" rel="stylesheet">
  <style>
    :root {
      --primary: #1e1b4b; /* Indigo-950 */
      --indigo-600: #4f46e5;
      --indigo-50: #e0e7ff;
      --emerald-600: #059669;
      --slate-50: #f8fafc;
      --slate-200: #e2e8f0;
      --slate-800: #1e293b;
      --slate-900: #0f172a;
    }
    
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: 'Inter', -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      background-color: #f1f5f9;
      color: var(--slate-800);
      line-height: 1.5;
      padding: 2.5rem 1rem;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .report-container {
      max-width: 900px;
      margin: 0 auto;
      background-color: #ffffff;
      border-radius: 16px;
      box-shadow: 0 10px 25px -5px rgba(0,0,0,0.05), 0 8px 10px -6px rgba(0,0,0,0.05);
      border: 1px solid var(--slate-200);
      overflow: hidden;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    /* Print utility header */
    .action-header {
      background-color: var(--primary);
      color: #ffffff;
      padding: 1rem 2rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 2px solid var(--indigo-600);
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .btn-print {
      background-color: var(--emerald-600);
      color: #ffffff;
      border: none;
      padding: 0.6rem 1.2rem;
      border-radius: 8px;
      font-weight: 700;
      font-size: 0.85rem;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      gap: 0.5rem;
      transition: background-color 0.2s;
    }

    .btn-print:hover {
      background-color: #047857;
    }

    /* Report Body */
    .report-body {
      padding: 2.5rem;
    }

    /* Title Block */
    .doc-header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      border-bottom: 2px solid var(--slate-200);
      padding-bottom: 1.5rem;
      margin-bottom: 2rem;
      gap: 1.5rem;
    }

    .doc-title-area {
      flex: 1;
    }

    .doc-title-area h1 {
      font-size: 1.75rem;
      font-weight: 800;
      letter-spacing: -0.025em;
      color: var(--primary);
      text-transform: uppercase;
      line-height: 1.2;
    }

    .doc-subtitle {
      font-size: 0.875rem;
      color: #64748b;
      font-weight: 500;
      margin-top: 0.25rem;
    }

    .metadata-grid {
      display: grid;
      grid-template-columns: repeat(2, auto);
      gap: 1.5rem;
      font-size: 0.825rem;
      color: var(--slate-900);
      flex-shrink: 0;
    }

    .meta-item {
      display: flex;
      flex-direction: column;
    }

    .meta-label {
      font-weight: 700;
      text-transform: uppercase;
      font-size: 0.65rem;
      color: #64748b;
      letter-spacing: 0.05em;
    }

    .meta-value {
      font-weight: 600;
      font-size: 0.95rem;
      white-space: nowrap;
    }

    /* Metrics Dashboard HUD */
    .dashboard-grid {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 1rem;
      margin-bottom: 2rem;
    }

    .dashboard-grid-4 {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 1rem;
      margin-bottom: 2rem;
    }

    .metric-card {
      background: var(--slate-50);
      border: 1px solid var(--slate-200);
      border-radius: 12px;
      padding: 1.25rem 1rem;
      display: flex;
      flex-direction: column;
      justify-content: space-between;
      gap: 0.4rem;
      min-height: 110px;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .metric-card.highlight {
      background-color: var(--primary);
      border-color: var(--primary);
      color: #ffffff;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .metric-card.success {
      background-color: #f0fdf4;
      border-color: #bbf7d0;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .metric-label {
      font-size: 0.70rem;
      font-weight: 700;
      letter-spacing: 0.05em;
      text-transform: uppercase;
      color: #64748b;
      line-height: 1.2;
    }

    .metric-card.highlight .metric-label {
      color: #a5b4fc;
    }

    .metric-card.success .metric-label {
      color: #15803d;
    }

    .metric-val {
      font-family: 'JetBrains Mono', monospace;
      font-size: 1.35rem;
      font-weight: 700;
      line-height: 1.2;
    }

    .metric-sub {
      font-size: 0.75rem;
      color: #64748b;
      line-height: 1.2;
    }

    .metric-card.highlight .metric-sub {
      color: #c7d2fe;
    }

    /* Table Section and Styling */
    .section-title {
      font-size: 1rem;
      font-weight: 750;
      color: var(--primary);
      text-transform: uppercase;
      letter-spacing: 0.025em;
      margin-top: 2rem;
      margin-bottom: 0.75rem;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1.5px solid var(--slate-200);
      padding-bottom: 0.5rem;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .table-responsive {
      width: 100%;
      overflow-x: auto;
      margin-bottom: 1.5rem;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 0.85rem;
      text-align: left;
    }

    th {
      background-color: var(--slate-50);
      color: #475569;
      font-weight: 700;
      padding: 0.75rem 1rem;
      border-bottom: 2px solid var(--slate-200);
      text-transform: uppercase;
      font-size: 0.7rem;
      letter-spacing: 0.05em;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    td {
      padding: 0.85rem 1rem;
      border-bottom: 1px solid var(--slate-200);
      color: var(--slate-900);
      vertical-align: middle;
    }

    tr:last-child td {
      border-bottom: none;
    }

    .text-center { text-align: center; }
    .text-right { text-align: right; }

    /* Badge system */
    .badge {
      display: inline-block;
      font-size: 0.65rem;
      font-weight: 750;
      text-transform: uppercase;
      padding: 0.2rem 0.5rem;
      border-radius: 4px;
      letter-spacing: 0.025em;
    }

    .badge-indigo {
      background-color: var(--indigo-50);
      color: var(--indigo-600);
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .badge-slate {
      background-color: #f1f5f9;
      color: #475569;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    /* Formula Explanation Banner */
    .explanation-box {
      background-color: #f8fafc;
      border: 1px dashed var(--slate-200);
      border-radius: 12px;
      padding: 1.25rem;
      font-size: 0.8rem;
      line-height: 1.6;
      margin-top: 2.5rem;
      color: #475569;
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
      color-adjust: exact !important;
    }

    .explanation-box h4 {
      color: var(--primary);
      font-weight: 700;
      font-size: 0.85rem;
      margin-bottom: 0.5rem;
    }

    .footer {
      text-align: center;
      margin-top: 3rem;
      font-size: 0.725rem;
      color: #94a3b8;
      border-top: 1px solid var(--slate-200);
      padding-top: 1.5rem;
    }

    /* Print Overrides to ensure the generated PDF is 100% identical and high contrast */
    @media print {
      body {
        background-color: #ffffff !important;
        padding: 0 !important;
        color: var(--slate-900) !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .report-container {
        border: none !important;
        box-shadow: none !important;
        max-width: 100% !important;
        margin: 0 !important;
        border-radius: 0 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .action-header {
        display: none !important;
      }
      .btn-print {
        display: none !important;
      }
      .dashboard-grid {
        grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
        gap: 0.75rem !important;
      }
      .dashboard-grid-4 {
        /* Print in 2x2 layout to prevent column squeeze and label overlap entirely */
        grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
        gap: 0.75rem !important;
      }
      /* Strongly force colors in PDF printing */
      .metric-card {
        background: var(--slate-50) !important;
        border: 1px solid var(--slate-200) !important;
        min-height: auto !important;
        gap: 0.4rem !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .metric-card.success {
        background-color: #f0fdf4 !important;
        border-color: #bbf7d0 !important;
        color: #15803d !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .metric-card.highlight {
        background-color: var(--primary) !important;
        border-color: var(--primary) !important;
        color: #ffffff !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .metric-card.highlight .metric-label {
        color: #c7d2fe !important;
      }
      .metric-card.highlight .metric-sub {
        color: #e0e7ff !important;
      }
      .badge-indigo {
        background-color: var(--indigo-50) !important;
        color: var(--indigo-600) !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      .badge-slate {
        background-color: #f1f5f9 !important;
        color: #475569 !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      th {
        background-color: var(--slate-50) !important;
        color: #475569 !important;
        border-bottom: 2px solid var(--slate-200) !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
      td {
        border-bottom: 1px solid var(--slate-200) !important;
      }
      .explanation-box {
        background-color: #f8fafc !important;
        border: 1px dashed var(--slate-200) !important;
        -webkit-print-color-adjust: exact !important;
        print-color-adjust: exact !important;
        color-adjust: exact !important;
      }
    }
  </style>
</head>
<body>

  <div class="report-container">
    
    <!-- Action Panel for browser utility -->
    <div class="action-header">
      <div style="display: flex; align-items: center; gap: 0.5rem;">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" style="color: #818cf8;"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg>
        <span style="font-weight: 800; font-size: 0.9rem; letter-spacing: 0.05em;">LAPORAN KHUSUS HPP</span>
      </div>
      <button class="btn-print" onclick="window.print()">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect></svg>
        Cetak PDF / Print Laporan
      </button>
    </div>

    <div class="report-body">
      
      <!-- Document title area -->
      <div class="doc-header">
        <div class="doc-title-area">
          <h1>Laporan Rincian HPP</h1>
          <div class="doc-subtitle">Analisis Biaya Pokok Produksi & Safety Buffer Toleransi</div>
        </div>
        
        <div class="metadata-grid">
          <div class="meta-item">
            <span class="meta-label">Nama Produk</span>
            <span class="meta-value" style="color: var(--indigo-600);">${pName}</span>
          </div>
          <div class="meta-item" style="text-align: right;">
            <span class="meta-label">Tanggal Estimasi</span>
            <span class="meta-value">${dateStr} - ${timeStr}</span>
          </div>
        </div>
      </div>

      <!-- Prime Key Indicators Table/Grid -->
      <div class="dashboard-grid">
        <div class="metric-card">
          <span class="metric-label">HPP Pokok (Murni)</span>
          <span class="metric-val" style="color: var(--slate-900);">${formatRupiah(hppPerUnit)}</span>
          <span class="metric-sub">Biaya murni dasar per unit</span>
        </div>
        
        <div class="metric-card success">
          <span class="metric-label">Safety Buffer (Markup)</span>
          <span class="metric-val" style="color: var(--emerald-600);">+${markupPercentage}%</span>
          <span class="metric-sub">+${formatRupiah(profitPerUnit)} / unit (Excl. Overhead)</span>
        </div>

        <div class="metric-card highlight">
          <span class="metric-label">HPP Aman Rekomendasi</span>
          <span class="metric-val">${formatRupiah(suggestedPrice)}</span>
          <span class="metric-sub">HPP Pokok + Buffer Toleransi</span>
        </div>
      </div>

      <!-- Secondary metrics row -->
      <div class="dashboard-grid-4">
        <div class="metric-card" style="padding: 1rem 1rem; min-height: 90px;">
          <span class="metric-label">Volume Batch</span>
          <span class="metric-val" style="font-size: 1.15rem; line-height: 1.2;">${produced.toLocaleString('id-ID')} pcs</span>
        </div>
        <div class="metric-card" style="padding: 1rem 1rem; min-height: 90px;">
          <span class="metric-label">HPP Batch Total</span>
          <span class="metric-val" style="font-size: 1.15rem; line-height: 1.2;">${formatRupiah(totalHPP)}</span>
        </div>
        <div class="metric-card" style="padding: 1rem 1rem; min-height: 90px;">
          <span class="metric-label">Buffer Toleransi Batch</span>
          <span class="metric-val" style="font-size: 1.15rem; line-height: 1.2; color: #10b981;">+${formatRupiah(totalProfit)}</span>
        </div>
        <div class="metric-card" style="padding: 1rem 1rem; min-height: 90px;">
          <span class="metric-label">Proyeksi HPP Aman Total</span>
          <span class="metric-val" style="font-size: 1.15rem; line-height: 1.2; color: var(--indigo-600);">${formatRupiah(totalHPP + totalProfit)}</span>
        </div>
      </div>

      <!-- Part 1: Raw Materials details -->
      <div class="section-title">
        <span>A. Rincian Biaya Bahan Baku Pokok</span>
        <span class="badge badge-indigo">Total: ${formatRupiah(raw)}</span>
      </div>
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th style="width: 50px; text-align: center;">No</th>
              <th>Nama Komponen Bahan</th>
              <th style="width: 130px;">Jenis Entry</th>
              <th>Detail Penghitungan Formula (Rasio)</th>
              <th style="width: 140px; text-align: right;">Biaya Batch</th>
              <th style="width: 140px; text-align: right;">Biaya / Unit</th>
            </tr>
          </thead>
          <tbody>
            ${rawMaterialRows}
            <tr style="background-color: var(--slate-50); font-weight: 700;">
              <td colspan="4" style="text-align: right; text-transform: uppercase; font-size: 0.75rem; color: #475569;">Subtotal Biaya Bahan Baku:</td>
              <td style="text-align: right; font-family: 'JetBrains Mono', monospace; white-space: nowrap;">${formatRupiah(raw)}</td>
              <td style="text-align: right; font-family: 'JetBrains Mono', monospace; color: #4f46e5; white-space: nowrap;">${formatRupiah(raw / produced)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Part 2: Labor Cost Allocation -->
      <div class="section-title">
        <span>B. Alokasi Tenaga Kerja Langsung (Pekerja)</span>
        <span class="badge badge-indigo">Total: ${formatRupiah(labor)}</span>
      </div>
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th style="width: 50px; text-align: center;">No</th>
              <th>Alokasi Penugasan / Bahan Kerja</th>
              <th>Kalkulasi Alokasi Upah Terhadap Unit</th>
              <th style="width: 140px; text-align: right;">Biaya Batch</th>
              <th style="width: 140px; text-align: right;">Biaya / Unit</th>
            </tr>
          </thead>
          <tbody>
            ${laborRows}
            <tr style="background-color: var(--slate-50); font-weight: 700;">
              <td colspan="3" style="text-align: right; text-transform: uppercase; font-size: 0.75rem; color: #475569;">Subtotal Tenaga Kerja:</td>
              <td style="text-align: right; font-family: 'JetBrains Mono', monospace; white-space: nowrap;">${formatRupiah(labor)}</td>
              <td style="text-align: right; font-family: 'JetBrains Mono', monospace; color: #059669; white-space: nowrap;">${formatRupiah(labor / produced)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Part 3: Factory Overhead costs -->
      <div class="section-title">
        <span>C. Rincian Beban Overhead Pabrik (Operasional)</span>
        <span class="badge badge-indigo">Total: ${formatRupiah(overhead)}</span>
      </div>
      <div class="table-responsive">
        <table>
          <thead>
            <tr>
              <th style="width: 50px; text-align: center;">No</th>
              <th>Deskripsi Biaya Operasional / Non-Produksi Langsung</th>
              <th style="width: 140px; text-align: right;">Biaya Batch</th>
              <th style="width: 140px; text-align: right;">Proporsi / Unit</th>
            </tr>
          </thead>
          <tbody>
            ${overheadRows || '<tr><td colspan="4" style="text-align: center; color: #94a3b8; padding: 1.5rem;">Tidak ada beban biaya overhead pabrik dimasukkan.</td></tr>'}
            <tr style="background-color: var(--slate-50); font-weight: 700;">
              <td colspan="2" style="text-align: right; text-transform: uppercase; font-size: 0.75rem; color: #475569;">Subtotal Biaya Overhead:</td>
              <td style="text-align: right; font-family: 'JetBrains Mono', monospace; white-space: nowrap;">${formatRupiah(overhead)}</td>
              <td style="text-align: right; font-family: 'JetBrains Mono', monospace; color: #d97706; white-space: nowrap;">${formatRupiah(overhead / produced)}</td>
            </tr>
          </tbody>
        </table>
      </div>

      <!-- Formula and Markup Explanations boxes -->
      <div class="explanation-box">
        <h4>Catatan Metodologi & Toleransi Risiko (Markup HPP)</h4>
        <p>1. <strong>Tujuan Safety Buffer:</strong> Penambahan Markup HPP ditujukan eksklusif untuk menghindari kerugian akibat potensi lonjakan mendadak harga bahan baku di pasar, salah estimasi susut bahan, ataupun human-error dalam perhitungan kuantitas pemakaian.</p>
        <p style="margin-top: 0.4rem;">2. <strong>Pengecualian Biaya Overhead:</strong> Sesuai standar akuntansi aman, markup persentase <strong>hanya diaplikasikan ke komponen variabel utama (Biaya Bahan Baku + Tenaga Kerja) sebesar ${markupPercentage}%</strong>. Overhead bersifat tetap/semi-tetap sehingga dikecualikan dari faktor pengali risiko ini.</p>
        <p style="margin-top: 0.4rem;">3. <strong>Rumus Perhitungan:</strong> 
          <span style="font-family: 'JetBrains Mono', monospace; font-size: 11px; background:#e2e8f0; padding: 2px 6px; border-radius:4px; display:inline-block; margin-top:2px;">
            HPP Aman = HPP Pokok Murni + Markup ((${markupPercentage}% x (Total Bahan Baku + Total Tenaga Kerja)) / Volume Produksi)
          </span>
        </p>
      </div>

      <div class="footer">
        Dihasilkan secara otomatis oleh Kalkulator HPP Manufaktur Profesional &copy; ${new Date().getFullYear()} - Hak Cipta Dilindungi Undang-Undang.
      </div>

    </div>
  </div>
</body>
</html>`;

    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Laporan_Rincian_HPP_${pName.replace(/\s+/g, '_')}_${Date.now()}.html`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast('Laporan detail HPP berhasil diunduh. Buka file untuk mencetak PDF.');
  };

  // Export history to CSV
  const handleExportCSV = () => {
    if (savedCalculations.length === 0) {
      triggerToast('Tidak ada data riwayat untuk diekspor.');
      return;
    }

    const headers = ['Nama Produk', 'Tanggal', 'Tipe Bisnis', 'Volume Unit', 'Total HPP', 'HPP per Unit', 'Harga Jual Rekomendasi', 'Laba per Unit', 'Estimasi Total Laba'];
    const rows = savedCalculations.map(item => [
      item.productName,
      new Date(item.timestamp).toLocaleDateString('id-ID'),
      'Manufaktur/Produksi',
      item.producedUnits,
      item.totalHPP,
      Math.round(item.hppPerUnit),
      item.sellingPrice,
      Math.round(item.grossProfitPerUnit),
      Math.round(item.grossProfitTotal)
    ]);

    const csvContent = [
      headers.join(','),
      ...rows.map(e => e.map(val => `"${val}"`).join(','))
    ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    link.setAttribute('download', `Kalkulasi_HPP_Ekspor_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    triggerToast('File CSV berhasil diunduh.');
  };

  // Filter history based on search query
  const filteredHistory = useMemo(() => {
    if (!searchHistoryQuery.trim()) return savedCalculations;
    const query = searchHistoryQuery.toLowerCase();
    return savedCalculations.filter(item => 
      item.productName.toLowerCase().includes(query)
    );
  }, [savedCalculations, searchHistoryQuery]);

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      
      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: -50, scale: 0.9 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -20, scale: 0.95 }}
            className="fixed top-5 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-3 rounded-xl shadow-xl flex items-center gap-2 text-sm border border-slate-800"
          >
            <CheckCircle className="w-5 h-5 text-emerald-400 shrink-0" />
            <span className="font-medium">{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Sleek Theme Top Navigation */}
      <nav className="h-16 border-b border-slate-200 bg-white flex items-center justify-between px-6 md:px-8 shrink-0 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 bg-indigo-600 rounded-lg flex items-center justify-center">
            <svg className="w-5 h-5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 002-2V5a2 2 0 00-2-2H7a2 2 0 00-2 2v14a2 2 0 002 2z" />
            </svg>
          </div>
          <span className="font-bold text-lg md:text-xl tracking-tight text-slate-900">H-ERP</span>
        </div>
        <div className="flex gap-4 md:gap-6 text-xs md:text-sm font-medium text-slate-500">
          <button className="text-indigo-600 font-semibold border-b-2 border-indigo-600 h-16 px-1">Kalkulator</button>
          <a href="#riwayat" className="hover:text-indigo-600 self-center">Riwayat</a>
        </div>
      </nav>

      {/* Main Container Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-4 md:p-8 flex flex-col lg:flex-row gap-8">
        
        {/* Left Side: Inputs Section (Parameters and Settings) */}
        <div className="flex-1 flex flex-col gap-6">
          <header className="space-y-1">
            <span className="text-xs font-bold text-indigo-600 uppercase tracking-widest block">OPERASIONAL KEUANGAN</span>
            <span className="block text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900">
              Kalkulator HPP
            </span>
            <p className="text-slate-500 text-sm">
              Formulir terstandarisasi untuk menghitung efisiensi produksi, margin laba kotor, dan proyeksi harga terbaik.
            </p>
          </header>

          <div className="space-y-4">
            <div className="flex justify-between items-center bg-slate-100/50 px-2 py-1 rounded-lg">
              <span className="text-xs font-bold uppercase text-slate-450">
                Langkah 1: Parameter Biaya (Tipe Produksi)
              </span>
              <button
                id="btn-reset-form"
                onClick={handleResetForm}
                className="text-xs font-medium text-slate-500 hover:text-red-500 flex items-center gap-1.5 transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reset Nilai
              </button>
            </div>

            {/* MANUFACTURING INPUT CARDS */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              
              {/* Produced Unit volume */}
              <div className="bg-indigo-50/60 p-5 rounded-xl border border-indigo-100 shadow-xs md:col-span-1 flex flex-col justify-between gap-4">
                <div className="space-y-1">
                  <span className="inline-block px-2 py-0.5 bg-indigo-100 text-indigo-700 text-[10px] font-black rounded-md uppercase tracking-wider">
                    VOLUME PRODUKSI
                  </span>
                  <h3 className="font-extrabold text-slate-800 text-sm md:text-base">Total Unit Diproduksi</h3>
                  <p className="text-[11px] text-indigo-650/85 font-medium">
                    Kuantitas keseluruhan unit barang jadi untuk membagi total biaya dalam periode kalkulasi ini.
                  </p>
                </div>
                <div className="relative w-full shrink-0">
                  <input
                    id="input-produced-units"
                    type="number"
                    min="1"
                    value={mProducedUnits}
                    onChange={(e) => setMProducedUnits(e.target.value)}
                    className="w-full pl-4 pr-24 py-2 bg-white border border-indigo-300 rounded-lg font-black text-indigo-950 text-base shadow-xs focus:ring-2 focus:ring-indigo-500/20 focus:outline-hidden"
                    placeholder="Misal: 1000"
                  />
                  <span className="absolute right-4 top-2.5 text-xs font-bold text-indigo-500 uppercase tracking-wider">
                    Pcs / Porsi
                  </span>
                </div>
              </div>

              {/* Opsi Markup HPP */}
              <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs md:col-span-1 flex flex-col justify-between gap-4">
                <div className="flex justify-between items-center">
                  <div className="space-y-0.5">
                    <span className="inline-block px-2 py-0.5 bg-emerald-50 text-emerald-700 text-[10px] font-black rounded-md uppercase tracking-wider">
                      SAFETY BUFFER HPP
                    </span>
                    <h3 className="font-extrabold text-slate-800 text-sm md:text-base">Markup HPP (Toleransi Risiko)</h3>
                    <p className="text-[10px] text-slate-400 font-medium">Mengecualikan Overhead (Hanya Bahan & Pekerja)</p>
                  </div>
                  
                  <div className="flex items-center gap-1 bg-slate-50 border border-slate-200/80 rounded-lg px-2 py-1">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      value={markupPercentage}
                      onChange={(e) => {
                        const val = Math.min(100, Math.max(0, parseInt(e.target.value) || 0));
                        setMarkupPercentage(val);
                      }}
                      className="no-spinner w-10 text-center bg-transparent font-black text-slate-900 text-sm focus:outline-hidden"
                    />
                    <span className="text-xs font-bold text-slate-400">%</span>
                  </div>
                </div>

                {/* Slider & Presets combined cleanly */}
                <div className="space-y-3">
                  <input
                    id="markup-percentage-slider"
                    type="range"
                    min="0"
                    max="100"
                    step="1"
                    value={markupPercentage}
                    onChange={(e) => setMarkupPercentage(parseInt(e.target.value))}
                    className="w-full h-1.5 bg-slate-150 rounded-lg appearance-none cursor-pointer accent-emerald-600 border border-slate-200/30"
                  />
                  
                  {/* Presets and helper text */}
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                    <div className="flex gap-1.5">
                      {[0, 10, 20, 30, 50, 100].map((v) => (
                        <button
                          key={v}
                          type="button"
                          onClick={() => setMarkupPercentage(v)}
                          className={`px-2 py-0.5 text-[10px] font-bold rounded-md transition-all ${
                            markupPercentage === v
                              ? 'bg-emerald-600 text-white shadow-xs'
                              : 'bg-slate-50 text-slate-500 hover:bg-slate-100'
                          }`}
                        >
                          {v}%
                        </button>
                      ))}
                    </div>
                    
                    <span className="text-[10px] text-slate-400 font-medium font-sans">0% (Murni) s.d. 100% (Double)</span>
                  </div>
                </div>

                {/* Micro-description */}
                <div className="text-[10.5px] leading-relaxed text-slate-500 bg-slate-50/50 p-2 text-wrap rounded-lg border border-slate-150">
                  {markupPercentage > 0 ? (
                    <span>
                      Safety Buffer: <strong className="text-emerald-700">{formatRupiah(computedValues.profitPerUnit)}</strong> (+{markupPercentage}% dari Bahan+Pekerja). HPP Aman: <strong className="text-slate-900 font-mono">{formatRupiah(computedValues.suggestedPrice)}</strong>
                    </span>
                  ) : (
                    <span className="text-amber-700 font-semibold flex items-center gap-1">
                      <span className="inline-block w-1.5 h-1.5 rounded-full bg-amber-500" />
                      HPP pokok dasar tanpa pengaman kenaikan harga.
                    </span>
                  )}
                </div>
              </div>

              {/* Raw materials block */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs md:col-span-2">
                <div className="flex justify-between items-center mb-2.5">
                  <span className="block text-xs font-bold uppercase text-slate-400 mb-1">
                    Bahan Baku Utama & Pelengkap
                  </span>
                  <span className="text-xs font-mono font-bold text-indigo-600 bg-indigo-50 px-2 py-0.5 rounded-md">
                    Total: {formatRupiah(totalRawMaterials)}
                  </span>
                </div>

                <div className="space-y-3 max-h-[520px] overflow-y-auto pr-1 mb-3">
                  <AnimatePresence initial={false}>
                    {rawMaterialItems.map((item, index) => (
                      <motion.div
                        key={item.id}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        exit={{ opacity: 0, y: -10 }}
                        className="p-3 bg-slate-50/60 rounded-xl border border-slate-200/60 hover:bg-slate-50 transition-colors space-y-2.5"
                      >
                        <div className="flex flex-wrap sm:flex-nowrap gap-2 items-center">
                          {/* Nama Bahan */}
                          <div className="flex-1 min-w-[180px]">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => {
                                const newItems = [...rawMaterialItems];
                                newItems[index].name = e.target.value;
                                setRawMaterialItems(newItems);
                              }}
                              className="w-full px-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-semibold focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                              placeholder="Nama bahan / item (misal: Kain Terigu, Kemasan, dll.)"
                            />
                          </div>

                          {/* Toggle Mode */}
                          <button
                            type="button"
                            onClick={() => {
                              const newItems = [...rawMaterialItems];
                              newItems[index].isCalculated = !newItems[index].isCalculated;
                              if (newItems[index].isCalculated) {
                                newItems[index].unitPrice = newItems[index].unitPrice || '20000';
                                newItems[index].unitYield = newItems[index].unitYield || '10';
                                newItems[index].unitName = newItems[index].unitName || 'Meter';
                              }
                              setRawMaterialItems(newItems);
                            }}
                            className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 shrink-0 ${
                              item.isCalculated
                                ? 'bg-indigo-50 border-indigo-200 text-indigo-700'
                                : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
                            }`}
                            title="Konversi dari satuan/meter bahan"
                          >
                            <Calculator className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
                            <span>Pakai Konversi</span>
                          </button>

                          {/* Toggle Tenaga Kerja Khusus */}
                          <button
                            type="button"
                            onClick={() => {
                              const newItems = [...rawMaterialItems];
                              newItems[index].hasLabor = !newItems[index].hasLabor;
                              if (newItems[index].hasLabor) {
                                newItems[index].laborDailyWage = newItems[index].laborDailyWage || '150000';
                                newItems[index].laborDailyOutput = newItems[index].laborDailyOutput || '50';
                              }
                              setRawMaterialItems(newItems);
                            }}
                            className={`px-2 py-1.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 shrink-0 transition-colors ${
                              item.hasLabor
                                ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                                : 'bg-white border-slate-200 text-slate-400 hover:text-slate-600'
                            }`}
                            title="Masukkan upah tenaga kerja khusus untuk bahan ini"
                          >
                            <Users className="w-3.5 h-3.5 shrink-0 text-emerald-500" />
                            <span>+ Tenaga Kerja</span>
                          </button>

                          {/* Harga / Biaya (Amount) */}
                          <div className="relative w-full sm:w-36">
                            <span className="absolute left-2.5 top-2 text-slate-400 font-semibold text-[10px]">Rp</span>
                            <input
                              type="number"
                              min="0"
                              disabled={item.isCalculated}
                              value={
                                item.isCalculated
                                  ? Math.round((parseNum(item.unitPrice || '0') / Math.max(1, parseNum(item.unitYield || '1'))) * parseNum(mProducedUnits))
                                  : item.amount
                              }
                              onChange={(e) => {
                                if (!item.isCalculated) {
                                  const newItems = [...rawMaterialItems];
                                  newItems[index].amount = e.target.value;
                                  setRawMaterialItems(newItems);
                                }
                              }}
                              className={`no-spinner w-full pl-7 pr-2 py-1.5 border rounded-lg font-bold text-xs focus:outline-hidden focus:ring-1 focus:ring-indigo-500 ${
                                item.isCalculated
                                  ? 'bg-indigo-50/50 border-indigo-100 text-indigo-950 cursor-not-allowed'
                                  : 'bg-white border-slate-200 text-slate-800'
                              }`}
                              placeholder="0"
                            />
                          </div>

                          {/* Hapus Item */}
                          <button
                            type="button"
                            onClick={() => {
                              const newItems = rawMaterialItems.filter(i => i.id !== item.id);
                              setRawMaterialItems(newItems);
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-500 rounded-md hover:bg-red-50 border border-slate-100 transition-colors shrink-0"
                            title="Hapus bahan"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {/* Breakdown Subform */}
                        {item.isCalculated && (
                          <div className="bg-white p-3 rounded-lg border border-slate-100 space-y-2 mt-1">
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-0.5">
                                  Harga per Satuan Bahan
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2 top-2 text-slate-450 text-[9px] font-semibold">Rp</span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={item.unitPrice || ''}
                                    onChange={(e) => {
                                      const newItems = [...rawMaterialItems];
                                      newItems[index].unitPrice = e.target.value;
                                      setRawMaterialItems(newItems);
                                    }}
                                    className="w-full pl-6 pr-1.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-bold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                                    placeholder="Misal: 20000"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-0.5">
                                  Hasil Jadi Produk (Pcs)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  value={item.unitYield || ''}
                                  onChange={(e) => {
                                    const newItems = [...rawMaterialItems];
                                    newItems[index].unitYield = e.target.value;
                                    setRawMaterialItems(newItems);
                                  }}
                                  className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-bold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                                  placeholder="Misal: 10"
                                />
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-0.5">
                                  Nama Satuan (Meter/Kg)
                                </label>
                                <input
                                  type="text"
                                  value={item.unitName || ''}
                                  onChange={(e) => {
                                    const newItems = [...rawMaterialItems];
                                    newItems[index].unitName = e.target.value;
                                    setRawMaterialItems(newItems);
                                  }}
                                  className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-semibold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-indigo-500"
                                  placeholder="Misal: Meter, Roll, Kg"
                                />
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-indigo-50/40 px-3 py-1.5 rounded-md text-[10px] gap-2 leading-relaxed">
                              <div className="text-slate-600 space-y-0.5">
                                <div className="flex items-center gap-1">
                                  <span>Estimasi Bahan per 1 Pcs:</span>
                                  <span className="font-extrabold text-indigo-700">
                                    {formatRupiah(parseNum(item.unitPrice || '0') / Math.max(1, parseNum(item.unitYield || '1')))}
                                  </span>
                                </div>
                                {item.hasLabor && (
                                  <div className="flex items-center gap-1 text-emerald-700">
                                    <span>Estimasi Upah Kerja per 1 Pcs:</span>
                                    <span className="font-extrabold">
                                      {formatRupiah(parseNum(item.laborDailyWage || '0') / Math.max(1, parseNum(item.laborDailyOutput || '1')))}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="font-medium text-slate-500 text-right space-y-0.5">
                                <div>
                                  Biaya Bahan Batch ({mProducedUnits} pcs): <span className="font-black text-indigo-800">{formatRupiah((parseNum(item.unitPrice || '0') / Math.max(1, parseNum(item.unitYield || '1'))) * parseNum(mProducedUnits))}</span>
                                </div>
                                {item.hasLabor && (
                                  <div className="text-emerald-700">
                                    Biaya Kerja Batch ({mProducedUnits} pcs): <span className="font-black text-emerald-800">{formatRupiah((parseNum(item.laborDailyWage || '0') / Math.max(1, parseNum(item.laborDailyOutput || '1'))) * parseNum(mProducedUnits))}</span>
                                  </div>
                                )}
                                {item.hasLabor && (
                                  <div className="border-t border-indigo-200 pt-0.5 mt-0.5 text-slate-900 font-extrabold">
                                    Total Gabungan Batch: <span className="text-indigo-950 font-black font-mono">{formatRupiah(((parseNum(item.unitPrice || '0') / Math.max(1, parseNum(item.unitYield || '1'))) + (parseNum(item.laborDailyWage || '0') / Math.max(1, parseNum(item.laborDailyOutput || '1')))) * parseNum(mProducedUnits))}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Labor/Manpower Subform */}
                        {item.hasLabor && (
                          <div className="bg-white p-3 rounded-lg border border-slate-100 space-y-2 mt-1">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-0.5">
                                  Upah Manpower per Hari (Rp)
                                </label>
                                <div className="relative">
                                  <span className="absolute left-2 top-2 text-slate-450 text-[9px] font-semibold">Rp</span>
                                  <input
                                    type="number"
                                    min="0"
                                    value={item.laborDailyWage || ''}
                                    onChange={(e) => {
                                      const newItems = [...rawMaterialItems];
                                      newItems[index].laborDailyWage = e.target.value;
                                      setRawMaterialItems(newItems);
                                    }}
                                    className="w-full pl-6 pr-1.5 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-bold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                                    placeholder="Misal: 150000"
                                  />
                                </div>
                              </div>

                              <div>
                                <label className="block text-[10px] font-bold text-slate-400 uppercase mb-0.5">
                                  Target Prod / Hari (Pcs)
                                </label>
                                <input
                                  type="number"
                                  min="1"
                                  value={item.laborDailyOutput || ''}
                                  onChange={(e) => {
                                    const newItems = [...rawMaterialItems];
                                    newItems[index].laborDailyOutput = e.target.value;
                                    setRawMaterialItems(newItems);
                                  }}
                                  className="w-full px-2 py-1 bg-slate-50 border border-slate-200 rounded-md text-xs font-bold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-emerald-500"
                                  placeholder="Misal: 50"
                                />
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center bg-emerald-50/40 px-3 py-1.5 rounded-md text-[10px] gap-2 leading-relaxed">
                              <div className="text-slate-600 space-y-0.5">
                                <div className="flex items-center gap-1 font-sans">
                                  <span>Estimasi Upah Kerja per 1 Pcs:</span>
                                  <span className="font-extrabold text-emerald-700">
                                    {formatRupiah(parseNum(item.laborDailyWage || '0') / Math.max(1, parseNum(item.laborDailyOutput || '1')))}
                                  </span>
                                </div>
                                {!item.isCalculated && (
                                  <div className="flex items-center gap-1 text-slate-500">
                                    <span>Estimasi Bahan Pokok per 1 Pcs:</span>
                                    <span className="font-bold text-slate-600">
                                      {formatRupiah(parseNum(item.amount) / Math.max(1, parseNum(mProducedUnits)))}
                                    </span>
                                  </div>
                                )}
                              </div>
                              <div className="font-medium text-slate-500 text-right space-y-0.5">
                                <div>
                                  Biaya Kerja Batch ({mProducedUnits} pcs): <span className="font-black text-emerald-800">{formatRupiah((parseNum(item.laborDailyWage || '0') / Math.max(1, parseNum(item.laborDailyOutput || '1'))) * parseNum(mProducedUnits))}</span>
                                </div>
                                {!item.isCalculated && (
                                  <div>
                                    Biaya Bahan Batch ({mProducedUnits} pcs): <span className="font-bold text-slate-700">{formatRupiah(parseNum(item.amount))}</span>
                                  </div>
                                )}
                                {!item.isCalculated && (
                                  <div className="border-t border-emerald-250 pt-0.5 mt-0.5 text-slate-900 font-extrabold">
                                    Total Gabungan Batch: <span className="text-emerald-950 font-black font-mono">{formatRupiah(parseNum(item.amount) + ((parseNum(item.laborDailyWage || '0') / Math.max(1, parseNum(item.laborDailyOutput || '1'))) * parseNum(mProducedUnits)))}</span>
                                  </div>
                                )}
                              </div>
                            </div>
                          </div>
                        )}
                      </motion.div>
                    ))}
                  </AnimatePresence>

                  {rawMaterialItems.length === 0 && (
                    <div className="py-4 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-lg bg-slate-50">
                      Belum ada item bahan dimasukkan. Klik tombol di bawah untuk menambah.
                    </div>
                  )}
                </div>

                {/* Add Item Button */}
                <div className="flex gap-2 items-center justify-between border-t border-slate-100 pt-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      setRawMaterialItems([
                        ...rawMaterialItems,
                        { id: crypto.randomUUID(), name: '', amount: '' }
                      ]);
                    }}
                    className="inline-flex items-center gap-1.5 text-xs font-bold text-indigo-600 hover:text-indigo-800 hover:bg-indigo-50/70 transition-all py-1.5 px-3 rounded-lg border border-indigo-200/50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Item Bahan
                  </button>
                  <span className="text-[10px] text-slate-400 font-medium">
                    Biaya bahan otomatis dijumlahkan.
                  </span>
                </div>

                {totalMaterialLabor > 0 && (
                  <div className="mt-3 p-3 bg-emerald-50/30 border border-emerald-100/60 rounded-xl text-xs flex justify-between items-center">
                    <div className="flex items-center gap-2">
                      <Users className="w-4 h-4 text-emerald-600 shrink-0" />
                      <div>
                        <span className="font-bold text-slate-700 block">Total Upah Tenaga Kerja Khusus Bahan</span>
                        <span className="text-[10px] text-slate-500 font-medium">Berdasarkan manpower yang terpasang di rincian bahan</span>
                      </div>
                    </div>
                    <span className="font-mono text-xs font-black text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200/50">
                      {formatRupiah(totalMaterialLabor)}
                    </span>
                  </div>
                )}
              </div>

              {/* Overhead Block */}
              <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col justify-between md:col-span-2">
                <div>
                  <div className="flex justify-between items-center mb-2.5 border-b border-slate-150 pb-2">
                    <div className="space-y-0.5">
                      <span className="block text-xs font-black uppercase text-slate-400 tracking-wider">
                        Overhead / Biaya Pabrikasi
                      </span>
                      <span className="text-[10px] text-slate-400 font-medium">Beban penunjang tak langsung produksi</span>
                    </div>
                    <div className="text-right">
                      <span className="text-[10px] font-bold text-slate-400 block uppercase">Total Overhead</span>
                      <span className="text-xs font-extrabold text-amber-600 font-mono">
                        {formatRupiah(totalOverhead)}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-2 mb-3 max-h-[220px] overflow-y-auto pr-1">
                    <AnimatePresence initial={false}>
                      {overheadItems.map((item, index) => (
                        <motion.div
                          key={item.id}
                          initial={{ opacity: 0, y: 5 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: -5 }}
                          className="flex gap-2 items-center"
                        >
                          {/* Nama Beban */}
                          <div className="flex-1">
                            <input
                              type="text"
                              value={item.name}
                              onChange={(e) => {
                                const newItems = [...overheadItems];
                                newItems[index].name = e.target.value;
                                setOverheadItems(newItems);
                              }}
                              className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                              placeholder="Misal: Sewa tempat, Gas, Listrik..."
                            />
                          </div>

                          {/* Nominal Biaya */}
                          <div className="relative w-28 sm:w-36 shrink-0">
                            <span className="absolute left-2.5 top-2 text-slate-400 font-semibold text-[10px]">Rp</span>
                            <input
                              type="number"
                              min="0"
                              value={item.amount}
                              onChange={(e) => {
                                const newItems = [...overheadItems];
                                newItems[index].amount = e.target.value;
                                setOverheadItems(newItems);
                              }}
                              className="no-spinner w-full pl-7 pr-1.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg font-bold text-slate-800 text-xs focus:bg-white focus:outline-hidden focus:ring-1 focus:ring-amber-500"
                              placeholder="0"
                            />
                          </div>

                          {/* Delete Action button */}
                          <button
                            type="button"
                            onClick={() => {
                              const newItems = overheadItems.filter(i => i.id !== item.id);
                              setOverheadItems(newItems);
                            }}
                            className="p-1.5 text-slate-400 hover:text-red-500 rounded-md hover:bg-red-50 border border-slate-100 transition-colors shrink-0"
                            title="Hapus beban"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </motion.div>
                      ))}
                    </AnimatePresence>

                    {overheadItems.length === 0 && (
                      <div className="py-4 text-center text-slate-400 text-xs border border-dashed border-slate-200 rounded-lg bg-slate-50">
                        Belum ada item overhead. Klik tambah di bawah.
                      </div>
                    )}
                  </div>
                </div>

                <div className="border-t border-slate-100 pt-2.5 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setOverheadItems([
                        ...overheadItems,
                        { id: crypto.randomUUID(), name: '', amount: '' }
                      ]);
                    }}
                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-amber-600 hover:text-amber-800 hover:bg-amber-50/70 transition-all py-1.5 px-3 rounded-lg border border-amber-200/50"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Tambah Item Overhead
                  </button>

                  <div className="text-[10px] text-slate-500 font-bold bg-amber-50/50 px-2 py-1 rounded border border-amber-100/40">
                    Beban per Pcs: <span className="text-amber-700 font-extrabold">{formatRupiah(totalOverhead / Math.max(1, parseNum(mProducedUnits)))}</span>
                  </div>
                </div>
              </div>

            </div>
          </div>
          {/* Save simulated results form */}
          <form onSubmit={handleSaveCalculation} className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <input
                id="input-product-name"
                type="text"
                value={productName}
                onChange={(e) => setProductName(e.target.value)}
                placeholder="Simpan dengan nama produk (misal: Sate Ayam Madura)..."
                className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-sm font-semibold focus:bg-white focus:outline-hidden"
              />
            </div>
            <button
              id="btn-save-simulation"
              type="submit"
              className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-sm px-5 py-2.5 rounded-lg shadow-sm transition-all flex items-center justify-center gap-1.5 shrink-0 grow-0"
            >
              <Plus className="w-4 h-4" />
              Simpan Hasil
            </button>
          </form>

        </div>

        {/* Right Side: Sleek Summary and Visualizations */}
        <div className="lg:w-[380px] xl:w-[420px] shrink-0 flex flex-col gap-6">
          
          {/* Elegant Deep Indigo HUD Summary (matching theme mockup specs) */}
          <div className="bg-indigo-950 text-white p-6 md:p-8 rounded-2xl shadow-xl flex flex-col relative overflow-hidden shrink-0">
            {/* Visual shine */}
            <div className="absolute right-0 top-0 w-36 h-36 bg-indigo-500/10 rounded-full blur-2xl pointer-events-none" />
            
            <div className="space-y-6">
              <div>
                <span className="text-indigo-300 text-xs font-bold uppercase tracking-widest block transition-all">
                  {computedValues.isPricingStrategyEnabled ? 'HPP Aman (+Buffer)' : 'HPP Murni Per Unit'}
                </span>
                <h2 id="label-suggested-price" className="text-3xl md:text-4xl font-extrabold mt-1 tracking-tight font-mono text-white">
                  {formatRupiah(computedValues.suggestedPrice)}
                </h2>
                {computedValues.isPricingStrategyEnabled && (
                  <div className="mt-4 p-3 bg-white/10 rounded-lg flex items-center justify-between text-xs">
                    <span className="text-indigo-200 uppercase tracking-wider">HPP POKOK PER UNIT</span>
                    <span id="label-unit-hpp" className="font-extrabold font-mono text-white text-sm">
                      {formatRupiah(computedValues.hppPerUnit)}
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2.5 pt-4 border-t border-indigo-800/60 text-xs">
                <div className="flex justify-between items-center">
                  <span className="text-indigo-300 font-medium">Nilai HPP Total</span>
                  <span id="label-total-hpp" className="font-bold font-mono text-sm">{formatRupiah(computedValues.totalHPP)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-indigo-300 font-medium">Volume Unit</span>
                  <span className="font-semibold">{computedValues.volume} pcs</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-indigo-300 font-medium">Buffer Jaga-jaga / Unit</span>
                  <span className="font-extrabold text-emerald-400 font-mono">+{formatRupiah(computedValues.profitPerUnit)}</span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-indigo-300 font-bold">Total Buffer Toleransi</span>
                  <span className="font-black text-emerald-400 text-sm font-mono">{formatRupiah(computedValues.totalProfit)}</span>
                </div>
              </div>

              {/* Main Professional Download Action */}
              <button
                id="btn-download-detail-pdf"
                onClick={handleDownloadDetailedReport}
                className="w-full py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-extrabold rounded-lg text-xs uppercase tracking-wide shadow-md active:scale-[0.98] transition-all flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Download className="w-4 h-4 text-emerald-150" />
                Unduh Rincian HPP (PDF)
              </button>

              {/* Utility buttons directly attached */}
              <div className="pt-1 grid grid-cols-2 gap-2">
                <button
                  id="btn-export-csv"
                  onClick={handleExportCSV}
                  className="w-full py-2.5 bg-white hover:bg-slate-100 text-indigo-950 font-bold rounded-lg text-xs shadow-md transition-all flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Unduh CSV
                </button>
                <button
                  id="btn-clear-history-summary"
                  onClick={() => {
                    if(savedCalculations.length > 0) {
                      handleClearHistory();
                    } else {
                      triggerToast("Riwayat kosong.");
                    }
                  }}
                  className="w-full py-2.5 bg-indigo-900 hover:bg-indigo-800 text-white font-bold rounded-lg text-xs border border-indigo-800 transition-all flex items-center justify-center gap-1 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  Hapus Riwayat
                </button>
              </div>
            </div>
          </div>

          {/* Visual cost contribution chart panel */}
          <HPPBreakdownVisual
            items={computedValues.breakdown}
            totalCost={computedValues.totalHPP}
            unitHpp={computedValues.hppPerUnit}
            sellingPrice={computedValues.suggestedPrice}
            profitPerUnit={computedValues.profitPerUnit}
            isPricingStrategyEnabled={computedValues.isPricingStrategyEnabled}
          />

          {/* Google Sheets Hub Card */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 flex items-center justify-center">
                  <Database className="w-4.5 h-4.5 text-emerald-600" />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Google Sheets Sync</h3>
                  <p className="text-[10px] text-slate-400 font-medium animate-pulse-slow">Pencatatan real-time otomatis</p>
                </div>
              </div>
              <span className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                googleUser && isSheetActive 
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' 
                  : googleUser 
                  ? 'bg-amber-50 text-amber-700 border border-amber-100'
                  : 'bg-slate-100 text-slate-500'
              }`}>
                {googleUser && isSheetActive ? 'SINKRON' : googleUser ? 'MENUNGGU SYNC' : 'MATI'}
              </span>
            </div>

            {!googleUser ? (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 leading-relaxed">
                  Hubungkan H-ERP dengan Google Sheets Anda untuk melakukan pencatatan rincian HPP, audit harga, dan backup data secara real-time.
                </p>
                <button
                  onClick={handleGoogleLogin}
                  disabled={isLoggingIn}
                  className="w-full py-2.5 bg-slate-900 text-white font-extrabold rounded-lg text-xs tracking-wide uppercase shadow-md hover:bg-slate-800 transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <LogIn className="w-4 h-4" />
                  {isLoggingIn ? 'Menghubungkan...' : 'Hubungkan Google Sheets'}
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {/* Account Details */}
                <div className="flex items-center justify-between bg-slate-50 p-2.5 rounded-lg border border-slate-100">
                  <div className="flex items-center gap-2">
                    {googleUser.photoURL ? (
                      <img src={googleUser.photoURL} alt="User Avatar" className="w-7 h-7 rounded-full border border-slate-200" referrerPolicy="no-referrer" />
                    ) : (
                      <div className="w-7 h-7 rounded-full bg-indigo-100 text-indigo-700 flex items-center justify-center text-xs font-bold">
                        {googleUser.email?.slice(0, 1).toUpperCase()}
                      </div>
                    )}
                    <div className="truncate max-w-[180px]">
                      <p className="text-xs font-bold text-slate-800 truncate">{googleUser.displayName || 'Akun Google'}</p>
                      <p className="text-[10px] text-slate-400 truncate font-mono">{googleUser.email}</p>
                    </div>
                  </div>
                  <button
                    onClick={handleGoogleLogout}
                    className="text-[10px] font-bold text-red-500 hover:text-red-700 bg-red-50 hover:bg-red-100/70 px-2 py-1 rounded-md transition-all cursor-pointer"
                  >
                    Logout
                  </button>
                </div>

                {/* Spreadsheet Info */}
                {isCheckingSheet ? (
                  <div className="flex items-center justify-center py-3 text-xs text-slate-400 gap-2">
                    <RefreshCw className="w-4 h-4 animate-spin text-indigo-600" />
                    Menghubungi Google Drive...
                  </div>
                ) : isSheetActive && spreadsheetId ? (
                  <div className="space-y-2">
                    <div className="p-3 bg-emerald-50/50 hover:bg-emerald-50 border border-emerald-100 rounded-lg text-xs text-slate-700 leading-relaxed space-y-2 transition-all">
                      <div className="flex items-center justify-between">
                        <span className="font-extrabold text-emerald-800 flex items-center gap-1">
                          <CheckCircle className="w-3.5 h-3.5 text-emerald-600" />
                          Spreadsheet Aktif
                        </span>
                        <a
                          href={`https://docs.google.com/spreadsheets/d/${spreadsheetId}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-bold text-indigo-600 hover:underline flex items-center gap-0.5"
                        >
                          Buka Sheet
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      </div>
                      <p className="text-[11px] text-slate-500">
                        Setiap kali Anda menekan <strong className="font-semibold text-slate-600">"Simpan Hasil"</strong>, rincian biaya HPP langsung diunggah otomatis ke spreadsheet <code className="bg-white px-1 py-0.5 border border-slate-150 rounded font-mono text-[9px] font-semibold text-emerald-800">H-ERP Kalkulator HPP Data</code>.
                      </p>
                    </div>

                    <button
                      onClick={handleSyncAllHistory}
                      disabled={isSyncingHistory || savedCalculations.length === 0}
                      className="w-full py-2 bg-slate-100 hover:bg-slate-200 text-slate-755 text-slate-700 font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${isSyncingHistory ? 'animate-spin' : ''}`} />
                      {isSyncingHistory ? 'Menyinkronkan...' : `Sinkron Semua Riwayat (${savedCalculations.length})`}
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3 bg-amber-50/45 p-3.5 border border-dashed border-amber-200 rounded-lg text-center">
                    <AlertCircle className="w-5 h-5 text-amber-600 mx-auto" />
                    <p className="text-xs text-slate-600 font-medium">
                      Workbook spreadsheet HPP belum dibentuk di Drive Anda.
                    </p>
                    <button
                      onClick={handleCreateNewSpreadsheet}
                      disabled={isCheckingSheet}
                      className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold rounded-lg text-xs transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-sm active:scale-[0.99]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      Buat Spreadsheet Baru
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Log / History Section */}
          <div id="riwayat" className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs space-y-4">
            <div className="flex justify-between items-center">
              <div>
                <h3 className="font-bold text-slate-800 text-sm md:text-base">Riwayat Simulasi</h3>
                <span className="text-[10px] text-slate-400 block font-medium">Berdasarkan penyimpanan lokal Anda</span>
              </div>
              <span className="bg-slate-100 text-slate-600 font-bold text-xs px-2 py-0.5 rounded-full font-mono">
                {savedCalculations.length} data
              </span>
            </div>

            {/* Quick Filter Search bar */}
            {savedCalculations.length > 0 && (
              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="search-history"
                  type="text"
                  placeholder="Cari simpanan..."
                  value={searchHistoryQuery}
                  onChange={(e) => setSearchHistoryQuery(e.target.value)}
                  className="w-full bg-slate-50 border border-slate-200 rounded-lg py-1.5 pl-8 pr-3 text-xs focus:bg-white focus:outline-hidden"
                />
              </div>
            )}

            {/* History list structure */}
            <div className="space-y-2.5 max-h-64 overflow-y-auto pr-1">
              <AnimatePresence initial={false}>
                {filteredHistory.length > 0 ? (
                  filteredHistory.map((item) => (
                    <motion.div
                      key={item.id}
                      initial={{ opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={{ opacity: 0, height: 0 }}
                      className="p-3 bg-slate-50 rounded-lg border border-slate-200/60 hover:border-slate-300 transition-all flex justify-between items-start gap-2 relative group"
                    >
                      <div className="space-y-1 min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className={`w-1.5 h-1.5 rounded-full ${item.mode === CalculationMode.MANUFACTURING ? 'bg-indigo-500' : 'bg-blue-500'}`} />
                          <span className="font-bold text-xs text-slate-800 truncate block">
                            {item.productName}
                          </span>
                        </div>
                        
                        <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 text-[10px] text-slate-500 font-medium font-sans">
                          <div>HPP/Unit: <span className="font-semibold text-slate-700">{formatRupiah(item.hppPerUnit)}</span></div>
                          <div>HPP Aman: <span className="font-bold text-emerald-700">{formatRupiah(item.sellingPrice)}</span></div>
                          <div>Kuantitas: <span className="text-slate-700">{item.producedUnits} pcs</span></div>
                        </div>

                        <span className="text-[9px] text-slate-400 block font-mono">
                          {formatDate(item.timestamp)}
                        </span>
                      </div>

                      <button
                        onClick={() => handleDeleteItem(item.id)}
                        className="p-1 bg-white text-slate-400 hover:text-red-500 rounded-md border border-slate-100 md:opacity-0 group-hover:opacity-100 transition-opacity"
                        title="Hapus riwayat"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </motion.div>
                  ))
                ) : (
                  <div className="py-8 text-center text-slate-400 text-xs">
                    {savedCalculations.length > 0 
                      ? 'Nihil, tiada simpanan yang berpadu dengan kata pencarian.'
                      : 'Simulasi HPP masih kosong. Isi form lalu simpan.'
                    }
                  </div>
                )}
              </AnimatePresence>
            </div>
          </div>

        </div>

      </main>

      {/* Styled Footer */}
      <footer className="h-14 border-t border-slate-200 bg-white px-6 md:px-8 flex items-center justify-between text-[11px] text-slate-400 shrink-0">
        <div>Mata Uang: IDR (Rp)</div>
        <div className="flex gap-4">
          <span>Formula: Standard Standar IAI</span>
          <span>Waktu: 2026</span>
        </div>
      </footer>

    </div>
  );
}

