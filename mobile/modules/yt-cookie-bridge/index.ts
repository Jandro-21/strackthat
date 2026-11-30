import { requireOptionalNativeModule } from 'expo';

interface YtCookieBridgeNative {
  getCookies(url: string): string;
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
