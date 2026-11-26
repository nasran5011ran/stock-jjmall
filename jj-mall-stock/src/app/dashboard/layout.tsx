import React from 'react';
import DashboardLayout from '@/components/layout/dashboard-layout';

export const metadata = {
  title: 'JJ Mall POS - แผงควบคุม (Dashboard)',
  description: 'แผงควบคุมระบบจัดการสต็อกและยอดขาย บริษัท JJ Mall',
  manifest: '/manifest.json',
  icons: {
    icon: '/images/coffee-logo.png',
    shortcut: '/images/coffee-logo.png',
    apple: '/images/coffee-logo.png',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <DashboardLayout>{children}</DashboardLayout>;
}
