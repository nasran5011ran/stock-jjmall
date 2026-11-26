import React from 'react';
import StaffLayout from '@/components/staff/staff-layout';

export const metadata = {
  title: 'JJ Mall POS - หน้าขาย',
  description: 'ระบบจุดขายหน้าร้านสำหรับเจ้าหน้าที่ขาย บริษัท JJ Mall',
  manifest: '/manifest.json',
  icons: {
    icon: '/images/coffee-logo.png',
    shortcut: '/images/coffee-logo.png',
    apple: '/images/coffee-logo.png',
  },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return <StaffLayout>{children}</StaffLayout>;
}
