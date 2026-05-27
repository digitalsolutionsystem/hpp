import { initializeApp } from 'firebase/app';
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User, Auth } from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { SavedCalculation } from '../types';

// Initialize Firebase App and Auth once
const app = initializeApp(firebaseConfig);
const auth: Auth = getAuth(app);

const provider = new GoogleAuthProvider();
// Request Google Spreadsheets and general file scopes for writing sheets
provider.addScope('https://www.googleapis.com/auth/spreadsheets');
provider.addScope('https://www.googleapis.com/auth/drive.file');

let isSigningIn = false;
let cachedAccessToken: string | null = null;

/**
 * Listen for auth state changes and manage cached token in-memory
 */
export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      if (onAuthFailure) onAuthFailure();
    }
  });
};

/**
 * Handle Google Sign-In pop-up flow
 */
export const googleSignIn = async (): Promise<{ user: User; accessToken: string } | null> => {
  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to retrieve OAuth access token from Google Sign-In.');
    }

    cachedAccessToken = credential.accessToken;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error('Sign-in error:', error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

/**
 * Get current cached access token in memory
 */
export const getAccessToken = async (): Promise<string | null> => {
  return cachedAccessToken;
};

/**
 * Logout and invalidate session
 */
export const logout = async () => {
  await auth.signOut();
  cachedAccessToken = null;
};

/**
 * Verifies if the Google Spreadsheet with given ID is active and accessible.
 */
export const checkSpreadsheetExists = async (accessToken: string, spreadsheetId: string): Promise<boolean> => {
  try {
    const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    return res.status === 200;
  } catch (e) {
    console.error('Failed to check spreadsheet validity:', e);
    return false;
  }
};

/**
 * Creates a brand new Google Spreadsheet specifically configured for H-ERP HPP records
 */
export const createSpreadsheet = async (accessToken: string): Promise<string> => {
  const payload = {
    properties: {
      title: 'H-ERP Kalkulator HPP Data'
    },
    sheets: [
      {
        properties: {
          title: 'Riwayat Kalkulasi HPP',
          gridProperties: {
            frozenRowCount: 1
          }
        }
      }
    ]
  };

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!createRes.ok) {
    const errText = await createRes.text();
    throw new Error(`Failed to create spreadsheet: ${errText}`);
  }

  const createdData = await createRes.json();
  const spreadsheetId = createdData.spreadsheetId;
  if (!spreadsheetId) {
    throw new Error('Spreadsheet ID missing in creation response.');
  }

  // Initialize the Headers instantly (A1:J1)
  const headers = [
    'ID Kalkulasi',
    'Tanggal & Waktu',
    'Nama Produk',
    'Volume Produksi (Pcs)',
    'Total HPP (Rp)',
    'HPP Per Unit (Rp)',
    'Harga Jual Aman (Rp)',
    'Buffer Laba Per Unit (Rp)',
    'Total Proyeksi Laba (Rp)',
    'Markup Persen (%)'
  ];

  await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'Riwayat Kalkulasi HPP'!A1:J1?valueInputOption=USER_ENTERED`, {
    method: 'PUT',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({
      range: "'Riwayat Kalkulasi HPP'!A1:J1",
      majorDimension: 'ROWS',
      values: [headers]
    })
  });

  return spreadsheetId;
};

/**
 * Appends a calculation record row directly to the target Google Spreadsheet.
 */
export const appendCalculationToSheet = async (
  accessToken: string,
  spreadsheetId: string,
  calc: SavedCalculation
): Promise<void> => {
  const payload = {
    range: "'Riwayat Kalkulasi HPP'!A:J",
    majorDimension: 'ROWS',
    values: [
      [
        calc.id,
        new Date(calc.timestamp).toLocaleString('id-ID'),
        calc.productName,
        calc.producedUnits,
        Math.round(calc.totalHPP),
        Math.round(calc.hppPerUnit),
        Math.round(calc.sellingPrice),
        Math.round(calc.grossProfitPerUnit),
        Math.round(calc.grossProfitTotal),
        calc.marginPercentage
      ]
    ]
  };

  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${spreadsheetId}/values/'Riwayat Kalkulasi HPP'!A:J:append?valueInputOption=USER_ENTERED`, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${accessToken}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(payload)
  });

  if (!res.ok) {
    const errMsg = await res.text();
    throw new Error(`Failed appending calculation row: ${errMsg}`);
  }
};
