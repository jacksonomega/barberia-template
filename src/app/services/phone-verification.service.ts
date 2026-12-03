import { Injectable, inject, signal, PLATFORM_ID } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Observable, tap } from 'rxjs';

export interface PhoneVerificationSendResponse {
  sent: boolean;
  normalized_phone: string;
  expires_in_seconds: number;
  cooldown_seconds: number;
}

export interface PhoneVerificationConfirmResponse {
  verified: boolean;
  normalized_phone: string;
  verification_token: string;
  expires_in_seconds: number;
}

export interface PhoneVerificationStatusResponse {
  verified: boolean;
  normalized_phone: string;
}

interface StoredVerifiedPhone {
  token: string;
  expiresAt: number;
  verifiedAt: number;
}

const STORAGE_KEY = 'barberia_verified_phones_v1';
const STRIP_CHARS_RE = /[\s\-().]/g;
const DIGITS_ONLY_RE = /^\d+$/;
const REPEATED_7_RE = /(\d)\1{6,}/;
const DUMMY_SEQUENCES = new Set([
  '12345678',
  '123456789',
  '987654321',
  '012345678',
  '876543210',
]);

@Injectable({
  providedIn: 'root',
})
export class PhoneVerificationService {
  private readonly http = inject(HttpClient);
  private readonly platformId = inject(PLATFORM_ID);
  private readonly isBrowser = isPlatformBrowser(this.platformId);

  readonly baseUrl = 'https://barber-api.omega-studio.tech/api/phone-verification';

  private readonly _verifiedMap = signal<Record<string, StoredVerifiedPhone>>(
    this.loadFromStorage()
  );

  /**
   * Normaliza y valida que el número tenga formato de móvil real (+E.164).
   * Devuelve `null` si el formato no corresponde a un móvil válido o parece inventado.
   */
  normalizeMobilePhone(rawPhone: string): string | null {
    let cleaned = (rawPhone || '').trim().replace(STRIP_CHARS_RE, '');
    if (!cleaned) return null;

    if (cleaned.startsWith('00')) {
      cleaned = '+' + cleaned.slice(2);
    }

    const hasPlus = cleaned.startsWith('+');
    const digits = hasPlus ? cleaned.slice(1) : cleaned;
    if (!DIGITS_ONLY_RE.test(digits)) return null;

    let normalizedDigits = '';
    let subscriberDigits = '';

    if (!hasPlus && digits.length === 9) {
      if (digits[0] !== '6' && digits[0] !== '7') return null;
      normalizedDigits = `34${digits}`;
      subscriberDigits = digits;
    } else if (digits.length === 11 && digits.startsWith('34')) {
      subscriberDigits = digits.slice(2);
      if (subscriberDigits[0] !== '6' && subscriberDigits[0] !== '7') return null;
      normalizedDigits = digits;
    } else {
      if (digits.length < 8 || digits.length > 15 || digits[0] === '0') return null;
      normalizedDigits = digits;
      subscriberDigits = digits.length >= 9 ? digits.slice(-9) : digits;
    }

    const uniqueDigits = new Set(subscriberDigits.split('')).size;
    if (
      uniqueDigits <= 1 ||
      REPEATED_7_RE.test(subscriberDigits) ||
      DUMMY_SEQUENCES.has(subscriberDigits)
    ) {
      return null;
    }

    return `+${normalizedDigits}`;
  }

  isPhoneVerified(rawPhone: string): boolean {
    const norm = this.normalizeMobilePhone(rawPhone);
    if (!norm) return false;
    const entry = this._verifiedMap()[norm];
    if (!entry) return false;
    return entry.expiresAt > Date.now();
  }

  /**
   * Obtiene el token firmado para un teléfono concreto o, si no se indica,
   * el del último móvil verificado vigente en este navegador.
   */
  getVerificationToken(rawPhone?: string): string | null {
    const now = Date.now();
    const map = this._verifiedMap();

    if (rawPhone) {
      const norm = this.normalizeMobilePhone(rawPhone);
      if (!norm) return null;
      const entry = map[norm];
      return entry && entry.expiresAt > now ? entry.token : null;
    }

    let latest: StoredVerifiedPhone | null = null;
    for (const entry of Object.values(map)) {
      if (entry.expiresAt > now && (!latest || entry.verifiedAt > latest.verifiedAt)) {
        latest = entry;
      }
    }
    return latest?.token ?? null;
  }

  sendCode(rawPhone: string): Observable<PhoneVerificationSendResponse> {
    const normalized = this.normalizeMobilePhone(rawPhone) || rawPhone.trim();
    return this.http.post<PhoneVerificationSendResponse>(`${this.baseUrl}/send`, {
      phone: normalized,
    });
  }

  verifyCode(rawPhone: string, code: string): Observable<PhoneVerificationConfirmResponse> {
    const normalized = this.normalizeMobilePhone(rawPhone) || rawPhone.trim();
    return this.http
      .post<PhoneVerificationConfirmResponse>(`${this.baseUrl}/verify`, {
        phone: normalized,
        code: code.trim(),
      })
      .pipe(
        tap((res) => {
          if (res?.verified && res.normalized_phone && res.verification_token) {
            this.storeVerifiedPhone(
              res.normalized_phone,
              res.verification_token,
              res.expires_in_seconds || 2592000
            );
          }
        })
      );
  }

  checkStatus(rawPhone: string): Observable<PhoneVerificationStatusResponse> {
    const norm = this.normalizeMobilePhone(rawPhone) || rawPhone.trim();
    const token = this.getVerificationToken(norm);
    const params: Record<string, string> = { phone: norm };
    if (token) {
      params['token'] = token;
    }
    return this.http.get<PhoneVerificationStatusResponse>(`${this.baseUrl}/status`, { params });
  }

  storeVerifiedPhone(
    rawOrNormalizedPhone: string,
    token: string,
    expiresInSeconds = 2592000
  ): void {
    const norm = this.normalizeMobilePhone(rawOrNormalizedPhone);
    if (!norm || !token) return;
    const now = Date.now();
    const updated: Record<string, StoredVerifiedPhone> = {
      ...this._verifiedMap(),
      [norm]: {
        token,
        expiresAt: now + Math.max(60, expiresInSeconds) * 1000,
        verifiedAt: now,
      },
    };
    this._verifiedMap.set(updated);
    this.saveToStorage(updated);
  }

  clearStoredVerifications(): void {
    this._verifiedMap.set({});
    if (this.isBrowser) {
      try {
        localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore storage errors
      }
    }
  }

  private loadFromStorage(): Record<string, StoredVerifiedPhone> {
    if (!this.isBrowser) return {};
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw) as Record<string, StoredVerifiedPhone>;
      if (!parsed || typeof parsed !== 'object') return {};
      const now = Date.now();
      const validEntries: Record<string, StoredVerifiedPhone> = {};
      for (const [phone, entry] of Object.entries(parsed)) {
        if (entry && typeof entry.token === 'string' && entry.expiresAt > now) {
          validEntries[phone] = entry;
        }
      }
      return validEntries;
    } catch {
      return {};
    }
  }

  private saveToStorage(map: Record<string, StoredVerifiedPhone>): void {
    if (!this.isBrowser) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(map));
    } catch {
      // ignore storage errors
    }
  }
}
