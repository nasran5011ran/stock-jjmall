import React from 'react';
import AdminLayout from '@/components/admin/admin-layout';

export const metadata = {
  title: 'JJ Mall POS - ระบบจัดการสต็อก (Admin)',
  description: 'แผงควบคุมผู้ดูแลระบบระดับสูงสุด บริษัท JJ Mall',
  manifest: '/manifest.json',
  icons: {
    icon: '/images/coffee-logo.png',
    shortcut: '/images/coffee-logo.png',
    apple: '/images/coffee-logo.png',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <AdminLayout>{children}</AdminLayout>;
}
