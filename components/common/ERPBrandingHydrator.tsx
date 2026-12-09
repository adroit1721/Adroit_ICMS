'use client';

import React, { useEffect } from 'react';
import type { CMSConfig } from '@/lib/types';
import { InitialCmsContext, seedInitialCmsConfig } from '@/lib/store';
import SiteLoaderOverlay from './SiteLoaderOverlay';

export function ERPBrandingHydrator({
  initialCmsConfig,
  children,
}: {
  initialCmsConfig: CMSConfig | null;
  children: React.ReactNode;
}) {
  useEffect(() => {
    if (initialCmsConfig) {
      seedInitialCmsConfig(initialCmsConfig);
    }
  }, [initialCmsConfig]);

  return (
    <InitialCmsContext.Provider value={initialCmsConfig}>
      <SiteLoaderOverlay />
      {children}
    </InitialCmsContext.Provider>
  );
}
