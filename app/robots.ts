import type { MetadataRoute } from 'next';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: '*',
        allow: '/',
        disallow: [
          '/head-of-institute/',
          '/head-of-institute',
          '/principal/',
          '/principal',
          '/custom/admin/',
          '/api/',
        ],
      },
    ],
  };
}
