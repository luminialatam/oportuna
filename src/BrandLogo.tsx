import { useEffect, useState } from 'react';
import leasyLogo from './assets/leasy-app-logo.png';

type BrandSettings = { isCustom: boolean; logoUrl: string | null; maxWidthPx: number; maxHeightPx: number; version: string };
const fallback: BrandSettings = { isCustom: false, logoUrl: null, maxWidthPx: 180, maxHeightPx: 56, version: 'default' };

export function BrandLogo({ alt = 'Leasy.cl', className = '' }: { alt?: string; className?: string }) {
  const [brand, setBrand] = useState<BrandSettings>(fallback);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let active = true;
    const loadBrand = async () => {
      try {
        const response = await fetch('/api/brand', { credentials: 'same-origin', cache: 'no-store' });
        if (!response.ok) return;
        const value = await response.json() as BrandSettings;
        if (active && typeof value.maxWidthPx === 'number' && typeof value.maxHeightPx === 'number') {
          setBrand(value);
          setFailed(false);
        }
      } catch { /* Keep the bundled default if the public settings endpoint is temporarily unavailable. */ }
    };
    void loadBrand();
    window.addEventListener('leasy:brand-updated', loadBrand);
    return () => { active = false; window.removeEventListener('leasy:brand-updated', loadBrand); };
  }, []);

  return <img
    src={brand.isCustom && !failed && brand.logoUrl ? brand.logoUrl : leasyLogo}
    alt={alt}
    className={className}
    style={{ width: 'auto', height: 'auto', maxWidth: `${brand.maxWidthPx}px`, maxHeight: `${brand.maxHeightPx}px`, objectFit: 'contain' }}
    onError={() => setFailed(true)}
  />;
}
