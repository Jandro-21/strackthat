import { requireOptionalNativeModule } from 'expo';

interface YtCookieBridgeNative {
  getCookies(url: string): string;
  clearCookies(): void;
}

const nativeModule = requireOptionalNativeModule<YtCookieBridgeNative>('YtCookieBridge');

export function getWebViewCookies(url: string): string | null {
  try {
    if (!nativeModule) return null;
    const raw = nativeModule.getCookies(url);
    return raw && raw.trim() ? raw.trim() : null;
  } catch {
    return null;
  }
}

export function clearWebViewCookies(): void {
  try {
    nativeModule?.clearCookies();
  } catch {
    // ignore on platforms without native module
  }
}
