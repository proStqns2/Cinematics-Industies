import React from 'react';

export const metadata = {
  title: 'SI-Studio · Portal SSR (Next.js App Router Companion)',
  description:
    'Optional SSR & BFF gateway for Cinematics Industries (ISO 3952, SysML v1.6, System Design 2D/3D, SI-SPARK).',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0, background: '#050810', color: '#e2e8f0', fontFamily: 'system-ui, sans-serif' }}>
        {children}
      </body>
    </html>
  );
}
