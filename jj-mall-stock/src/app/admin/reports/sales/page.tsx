'use client';

import React, { useState, useMemo } from 'react';
import useSWR from 'swr';
import Pagination from '@/components/Pagination';
import {
  TrendingUp,
  Search,
  RefreshCw,
  DollarSign,
  ShoppingCart,
  Calendar,
  Clock,
  Download,
  Printer,
  X,
  FileText,
  User,
  Store,
  CreditCard,
  QrCode,
  Banknote,
  Award,
  ChevronRight,
  BarChart3,
  PieChart,
  Coffee,
  CheckCircle2,
  Filter,
} from 'lucide-react';

interface StaffStore {
  id: number;
  username: string;
  name: string;
}

interface SaleItem {
  id: number;
  saleId: number;
  productId: number;
  quantity: number;
  unitPrice: number;
  subtotal: number;
  product: {
    id: number;
    code: string;
    name: string;
    unit: string;
    price: number;
  };
}

interface SaleRecord {
  id: number;
  saleNumber: string;
  totalAmount: number;
  totalItems: number;
  paymentMethod: string;
  note: string | null;
  createdAt: string;
  createdBy: {
    id: number;
    name: string;
    username: string;
    role: string;
  };
  items: SaleItem[];
}

interface TopProduct {
  id: number;
  code: string;
  name: string;
  unit: string;
  qty: number;
  revenue: number;
  percentage: number;
}

interface StoreSalesStat {
  storeId: number;
  storeName: string;
  username: string;
  revenue: number;
  bills: number;
  cups: number;
}

interface HourlySalesStat {
  hour: number;
  label: string;
  revenue: number;
  cups: number;
  bills: number;
}

export default function AdminSalesReportPage() {
  // Filter States
  const [period, setPeriod] = useState<string>('ALL'); // ALL | TODAY | YESTERDAY | THIS_WEEK | THIS_MONTH
  const [selectedDate, setSelectedDate] = useState<string>('');
  const [storeId, setStoreId] = useState<string>('ALL');
  const [paymentMethod, setPaymentMethod] = useState<string>('ALL');
  const [search, setSearch] = useState<string>('');

  // SWR URL with query params
  const apiUrl = useMemo(() => {
    const params = new URLSearchParams();
    if (selectedDate) {
      params.set('date', selectedDate);
    } else {
      params.set('period', period);
    }
    if (storeId !== 'ALL') params.set('storeId', storeId);
    if (paymentMethod !== 'ALL') params.set('paymentMethod', paymentMethod);
    return `/api/admin/reports/sales?${params.toString()}`;
  }, [period, selectedDate, storeId, paymentMethod]);

  const { data: swrData, isLoading, isValidating, mutate } = useSWR(apiUrl);

  const sales: SaleRecord[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.sales) ? swrData.sales : [];
  }, [swrData]);

  const staffStores: StaffStore[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.staffStores) ? swrData.staffStores : [];
  }, [swrData]);

  const topProducts: TopProduct[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.topProducts) ? swrData.topProducts : [];
  }, [swrData]);

  const storeBreakdown: StoreSalesStat[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.storeBreakdown) ? swrData.storeBreakdown : [];
  }, [swrData]);

  const hourlySales: HourlySalesStat[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.hourlySales) ? swrData.hourlySales : [];
  }, [swrData]);

  const kpis = swrData?.kpis || {
    totalRevenue: 0,
    totalBills: 0,
    totalCups: 0,
    averageTicket: 0,
  };

  const paymentBreakdown = swrData?.paymentBreakdown || {
    cash: { revenue: 0, bills: 0, percentage: 0 },
    qr: { revenue: 0, bills: 0, percentage: 0 },
  };

  const loading = isLoading && sales.length === 0;

  // Detail Modal State
  const [selectedSale, setSelectedSale] = useState<SaleRecord | null>(null);
  const [printDailyModalOpen, setPrintDailyModalOpen] = useState(false);

  // Read URL query params on load (e.g. ?period=THIS_WEEK or ?date=YYYY-MM-DD)
  React.useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const p = urlParams.get('period');
      const d = urlParams.get('date');
      if (d) {
        setSelectedDate(d);
      } else if (p) {
        setPeriod(p);
      }
    }
  }, []);

  // Label helpers for report printing
  const dateReportLabel = useMemo(() => {
    if (selectedDate) {
      const d = new Date(selectedDate);
      return d.toLocaleDateString('th-TH', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }
    if (period === 'TODAY') {
      return `วันนี้ (${new Date().toLocaleDateString('th-TH', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })})`;
    }
    if (period === 'YESTERDAY') {
      const yest = new Date();
      yest.setDate(yest.getDate() - 1);
      return `เมื่อวาน (${yest.toLocaleDateString('th-TH', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      })})`;
    }
    if (period === 'THIS_WEEK') {
      return 'รอบ 7 วันล่าสุด (This Week)';
    }
    if (period === 'THIS_MONTH') {
      return `เดือน${new Date().toLocaleDateString('th-TH', { month: 'long', year: 'numeric' })}`;
    }
    return 'ข้อมูลทั้งหมด (All Time)';
  }, [selectedDate, period]);

  const selectedStoreName = useMemo(() => {
    if (storeId === 'ALL') return 'ทุกจุดขาย (หน้าร้านทั้งหมด)';
    const found = staffStores.find((s) => String(s.id) === String(storeId));
    return found ? `${found.name} (@${found.username})` : `จุดขาย ID: ${storeId}`;
  }, [storeId, staffStores]);

  // Search Filter
  const filteredSales = useMemo(() => {
    return sales.filter((s) => {
      const q = search.toLowerCase().trim();
      if (q) {
        const matchNo = s.saleNumber.toLowerCase().includes(q);
        const matchStaff = s.createdBy?.name.toLowerCase().includes(q);
        const matchProduct = s.items.some((i) => i.product?.name.toLowerCase().includes(q));
        if (!matchNo && !matchStaff && !matchProduct) return false;
      }
      return true;
    });
  }, [sales, search]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Reset page when filter changes
  React.useEffect(() => {
    setCurrentPage(1);
  }, [search, storeId, paymentMethod, period, selectedDate]);

  // Paginated sales (10 items per page for screen view)
  const paginatedSales = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredSales.slice(start, start + pageSize);
  }, [filteredSales, currentPage, pageSize]);

  // Max revenue in hourly chart for percentage calculation
  const maxHourlyRevenue = useMemo(() => {
    let max = 0;
    hourlySales.forEach((h) => {
      if (h.revenue > max) max = h.revenue;
    });
    return max > 0 ? max : 100;
  }, [hourlySales]);

  // Quick select period
  const handleSelectPeriod = (p: string) => {
    setSelectedDate('');
    setPeriod(p);
  };

  // Export Excel (CSV UTF-8 with BOM)
  const handleExportCSV = () => {
    if (filteredSales.length === 0) return;

    const totalCups = filteredSales.reduce((sum, s) => sum + (s.totalItems || 0), 0);
    const totalRevenue = filteredSales.reduce((sum, s) => sum + Number(s.totalAmount || 0), 0);

    // Table Headers (1 single clean column for Date & Time)
    const tableHeaders = [
      'ลำดับ',
      'เลขที่บิล',
      'วันที่และเวลา',
      'ร้านค้า / แคชเชียร์',
      'ช่องทางชำระเงิน',
      'จำนวนแก้ว',
      'ยอดรวมสุทธิ (บาท)',
      'รายการสินค้าในบิล',
    ];

    // Data Rows
    const dataRows = filteredSales.map((s, idx) => {
      const d = new Date(s.createdAt);
      const isValid = !isNaN(d.getTime());

      const yyyy = isValid ? d.getFullYear() : '';
      const mm = isValid ? String(d.getMonth() + 1).padStart(2, '0') : '';
      const dd = isValid ? String(d.getDate()).padStart(2, '0') : '';
      const hh = isValid ? String(d.getHours()).padStart(2, '0') : '';
      const min = isValid ? String(d.getMinutes()).padStart(2, '0') : '';
      const ss = isValid ? String(d.getSeconds()).padStart(2, '0') : '';

      // Safe date-time text formula for Excel: prefixed with ="..." so Excel never parses it as a narrow date that turns into ###
      const dateTimeFormula = isValid ? `="${dd}/${mm}/${yyyy} ${hh}:${min}:${ss}"` : '""';
      const paymentDisplay =
        s.paymentMethod === 'CASH'
          ? 'เงินสด'
          : s.paymentMethod === 'QR'
          ? 'สแกน QR'
          : s.paymentMethod || 'เงินสด';

      const itemsSummary = s.items
        ? s.items.map((i) => `${i.product?.name || 'สินค้า'} (${i.quantity})`).join(', ')
        : '';

      return [
        idx + 1,
        `"${s.saleNumber}"`,
        dateTimeFormula,
        `"${s.createdBy?.name || '-'}"`,
        `"${paymentDisplay}"`,
        s.totalItems,
        Number(s.totalAmount).toFixed(2),
        `"${itemsSummary.replace(/"/g, '""')}"`,
      ];
    });

    // Summary footer row
    const footerRow = [
      '""',
      '"รวมยอดทั้งสิ้น (TOTAL)"',
      '""',
      '""',
      '""',
      totalCups,
      totalRevenue.toFixed(2),
      '""',
    ];

    const allRows = [
      tableHeaders.join(','),
      ...dataRows.map((r) => r.join(',')),
      footerRow.join(','),
    ];

    const csvContent = '\uFEFF' + allRows.join('\n');
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', url);
    const safeDate = new Date().toISOString().slice(0, 10);
    link.setAttribute('download', `รายงานยอดขาย_JJMall_${safeDate}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="space-y-6">
      {/* Normal Screen UI (Hidden during print so it occupies 0px and avoids blank pages) */}
      <div className="print:hidden space-y-6">
        {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-xs text-slate-500">
            รายงานวิเคราะห์ยอดขายประจำวัน (Daily Sales & Financial Report) และการจัดอันดับสินค้าขายดี
          </p>
        </div>

        <div className="flex items-center gap-2.5 ml-auto">
          <button
            onClick={() => mutate()}
            disabled={isValidating}
            className="p-2.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold shadow-2xs"
            title="รีเฟรชข้อมูล"
          >
            <RefreshCw className={`w-4 h-4 ${isValidating ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">รีเฟรช</span>
          </button>

          <button
            onClick={() => setPrintDailyModalOpen(true)}
            className="px-4 py-2.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-2 shadow-2xs cursor-pointer transition-colors"
          >
            <Printer className="w-4 h-4 text-emerald-600" />
            <span>พิมพ์รายงานสรุป</span>
          </button>

          <button
            onClick={handleExportCSV}
            disabled={filteredSales.length === 0}
            className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-emerald-700/20 cursor-pointer transition-all disabled:opacity-50"
          >
            <Download className="w-4 h-4" />
            <span>ส่งออก Excel</span>
          </button>
        </div>
      </div>

      {/* Filter Ribbon */}
      <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-slate-200 shadow-2xs space-y-3">
        {/* Quick Period Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          <button
            type="button"
            onClick={() => handleSelectPeriod('ALL')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              period === 'ALL' && !selectedDate
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            ทั้งหมด (All Time)
          </button>

          <button
            type="button"
            onClick={() => handleSelectPeriod('TODAY')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              period === 'TODAY' && !selectedDate
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            📅 วันนี้ (Today)
          </button>

          <button
            type="button"
            onClick={() => handleSelectPeriod('YESTERDAY')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              period === 'YESTERDAY' && !selectedDate
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            🗓️ เมื่อวาน (Yesterday)
          </button>

          <button
            type="button"
            onClick={() => handleSelectPeriod('THIS_WEEK')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              period === 'THIS_WEEK' && !selectedDate
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            📊 7 วันล่าสุด (Week)
          </button>

          <button
            type="button"
            onClick={() => handleSelectPeriod('THIS_MONTH')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer shrink-0 ${
              period === 'THIS_MONTH' && !selectedDate
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            📆 เดือนนี้ (Month)
          </button>
        </div>

        {/* Dropdown Filters & Search */}
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 pt-1">
          {/* Specific Date Picker */}
          <div>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 font-bold focus:outline-none cursor-pointer"
            />
          </div>

          {/* Store Filter */}
          <div>
            <select
              value={storeId}
              onChange={(e) => setStoreId(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 font-bold focus:outline-none cursor-pointer"
            >
              <option value="ALL">🏪 ทุกร้านค้า / จุดขาย</option>
              {staffStores.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} (@{st.username})
                </option>
              ))}
            </select>
          </div>

          {/* Payment Method Filter */}
          <div>
            <select
              value={paymentMethod}
              onChange={(e) => setPaymentMethod(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 font-bold focus:outline-none cursor-pointer"
            >
              <option value="ALL">💳 ทุกวิธีชำระเงิน</option>
              <option value="CASH">💵 เงินสด (Cash)</option>
              <option value="QR">📱 สแกน QR / พร้อมเพย์</option>
            </select>
          </div>

          {/* Search Box */}
          <div className="relative">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="ค้นหาเลขที่บิล, ชื่อพนักงาน..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-slate-50/50"
            />
          </div>
        </div>
      </div>

      {/* 4 Financial Primary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Card 1: Total Revenue */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-700 uppercase tracking-wider">
              ยอดขายรวมสุทธิ (Revenue)
            </span>
            <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1 font-mono">
            ฿{Number(kpis.totalRevenue).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">รายได้จากจุดขายหน้าร้าน</p>
        </div>

        {/* Card 2: Total Bills */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-blue-700 uppercase tracking-wider">
              จำนวนบิลทั้งหมด
            </span>
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <FileText className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-slate-800 mt-1 font-mono">
            {kpis.totalBills} <span className="text-xs font-semibold text-slate-500">บิล</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">คำสั่งซื้อที่เสร็จสมบูรณ์</p>
        </div>

        {/* Card 3: Total Cups Sold */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-700 uppercase tracking-wider">
              จำนวนแก้วที่ขายได้
            </span>
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Coffee className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-amber-700 mt-1 font-mono">
            {kpis.totalCups} <span className="text-xs font-semibold text-slate-500">แก้ว</span>
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">ตัดสต็อกวัตถุดิบเรียบร้อย</p>
        </div>

        {/* Card 4: Average Ticket Size */}
        <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-purple-700 uppercase tracking-wider">
              ยอดเฉลี่ยต่อบิล
            </span>
            <div className="w-8 h-8 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl font-black text-purple-700 mt-1 font-mono">
            ฿{Number(kpis.averageTicket).toFixed(2)}
          </div>
          <p className="text-[11px] text-slate-400 mt-0.5">Average Order Value</p>
        </div>
      </div>

      {/* Visual Analytics Grid: Hourly Sales + Payment/Store Share */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Hourly Distribution Chart */}
        <div className="bg-white p-4 sm:p-5 rounded-3xl border border-slate-200 shadow-2xs space-y-4 min-w-0 overflow-hidden">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="flex items-center gap-2 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center shrink-0">
                <BarChart3 className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <h3 className="text-xs font-bold text-slate-800 truncate">ช่วงเวลายอดขายสูงสุด (Hourly Sales)</h3>
                <p className="text-[10px] text-slate-400 truncate">การกระจายตัวของรายได้ตามช่วงเวลา 08:00 - 21:00 น.</p>
              </div>
            </div>
          </div>

          <div className="pt-4 min-w-0">
            <div className="h-44 pt-4 flex items-end gap-1 sm:gap-2 justify-between w-full min-w-0">
              {hourlySales.map((h) => {
                const heightPercent = maxHourlyRevenue > 0 ? Math.min(100, (h.revenue / maxHourlyRevenue) * 100) : 0;
                const hasSales = h.revenue > 0;

                return (
                  <div key={h.hour} className="flex-1 min-w-0 flex flex-col items-center gap-1 group relative">
                    {/* Tooltip on hover */}
                    <div className="absolute -top-8 left-1/2 -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity bg-slate-900 text-white text-[10px] font-mono px-2 py-1 rounded-lg pointer-events-none whitespace-nowrap z-20 shadow-md">
                      {h.label}: ฿{h.revenue} ({h.cups} แก้ว)
                    </div>

                    <div className="w-full bg-slate-100 rounded-t-md h-32 flex items-end overflow-hidden">
                      <div
                        style={{ height: `${Math.max(heightPercent, hasSales ? 8 : 0)}%` }}
                        className={`w-full transition-all duration-500 rounded-t-md ${
                          hasSales
                            ? 'bg-gradient-to-t from-emerald-600 to-teal-500 group-hover:from-emerald-500 group-hover:to-teal-400'
                            : 'bg-transparent'
                        }`}
                      />
                    </div>
                    <span className="text-[9px] font-mono text-slate-400 truncate w-full text-center">
                      {String(h.hour).padStart(2, '0')}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>

        {/* Payment Methods */}
        <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
              <PieChart className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-800">ช่องทางชำระเงิน (Payment Methods)</h3>
              <p className="text-[10px] text-slate-400">สัดส่วนเงินสดเทียบกับสแกน QR พร้อมเพย์</p>
            </div>
          </div>

          <div className="space-y-3.5 text-xs">
            {/* Payment Method Bars */}
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-3">
              <div>
                <div className="flex items-center justify-between font-bold pb-1">
                  <span className="text-slate-700 flex items-center gap-1.5">
                    <Banknote className="w-4 h-4 text-emerald-600" /> เงินสด (Cash)
                  </span>
                  <span className="font-mono text-slate-800">
                    ฿{paymentBreakdown.cash.revenue.toLocaleString()} ({paymentBreakdown.cash.percentage.toFixed(1)}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    style={{ width: `${paymentBreakdown.cash.percentage}%` }}
                    className="h-full bg-emerald-600 transition-all duration-500"
                  />
                </div>
                <div className="text-[10.5px] text-slate-500 mt-1 flex justify-between">
                  <span>จำนวนบิลเงินสด</span>
                  <span className="font-mono font-semibold">{paymentBreakdown.cash.bills} บิล</span>
                </div>
              </div>

              <div className="pt-2 border-t border-slate-200">
                <div className="flex items-center justify-between font-bold pb-1">
                  <span className="text-slate-700 flex items-center gap-1.5">
                    <QrCode className="w-4 h-4 text-blue-600" /> สแกน QR / พร้อมเพย์
                  </span>
                  <span className="font-mono text-slate-800">
                    ฿{paymentBreakdown.qr.revenue.toLocaleString()} ({paymentBreakdown.qr.percentage.toFixed(1)}%)
                  </span>
                </div>
                <div className="w-full h-2 rounded-full bg-slate-200 overflow-hidden">
                  <div
                    style={{ width: `${paymentBreakdown.qr.percentage}%` }}
                    className="h-full bg-blue-600 transition-all duration-500"
                  />
                </div>
                <div className="text-[10.5px] text-slate-500 mt-1 flex justify-between">
                  <span>จำนวนบิลสแกน QR</span>
                  <span className="font-mono font-semibold">{paymentBreakdown.qr.bills} บิล</span>
                </div>
              </div>
            </div>

            <div className="p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 flex items-center justify-between text-xs">
              <span className="font-bold text-emerald-900">รวมยอดรับชำระทั้งหมด:</span>
              <span className="font-mono font-black text-emerald-800 text-sm">
                ฿{kpis.totalRevenue.toLocaleString()}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Top 5 Best-Selling Products */}
      <div className="bg-white p-5 rounded-3xl border border-slate-200 shadow-2xs space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center">
              <Award className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-slate-800">อันดับเมนูเครื่องดื่มขายดี (Top Best-Sellers)</h3>
              <p className="text-[10px] text-slate-400">เรียงตามยอดขายรวมและจำนวนแก้วที่ขายได้</p>
            </div>
          </div>
        </div>

        {topProducts.length === 0 ? (
          <div className="py-8 text-center text-slate-400 text-xs">ยังไม่มีข้อมูลยอดขายเมนูสินค้า</div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {topProducts.slice(0, 6).map((prod, idx) => {
              const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `#${idx + 1}`;
              return (
                <div
                  key={prod.id}
                  className="p-3.5 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3 text-xs"
                >
                  <div className="flex items-center gap-2.5">
                    <span className="text-base font-black w-6 text-center">{medal}</span>
                    <div>
                      <div className="font-bold text-slate-800">{prod.name}</div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        ขายได้ {prod.qty} {prod.unit}
                      </div>
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-mono font-bold text-emerald-700">
                      ฿{prod.revenue.toLocaleString()}
                    </div>
                    <div className="text-[10px] text-slate-400">{prod.percentage.toFixed(1)}%</div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Sales Transactions Listing */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="p-4 border-b border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <FileText className="w-4 h-4 text-emerald-600" />
            <h3 className="text-xs font-bold text-slate-800">
              ตารางบิลการขายประจำวัน ({filteredSales.length} รายการ)
            </h3>
          </div>
        </div>

        {loading ? (
          <div className="py-20 flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-400">กำลังโหลดรายการบิลขาย...</span>
          </div>
        ) : filteredSales.length === 0 ? (
          <div className="py-20 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
            <ShoppingCart className="w-10 h-10 text-slate-300" />
            <span>ไม่พบบิลการขายตามเงื่อนไขที่เลือก</span>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-bold uppercase tracking-wider">
                  <th className="py-3.5 px-3 text-center w-12 text-slate-400">#</th>
                  <th className="py-3.5 px-4">เลขที่บิลขาย</th>
                  <th className="py-3.5 px-4">วันที่ & เวลา</th>
                  <th className="py-3.5 px-4">ร้านค้า / แคชเชียร์</th>
                  <th className="py-3.5 px-4">ช่องทางชำระเงิน</th>
                  <th className="py-3.5 px-4 text-center">จำนวนแก้ว</th>
                  <th className="py-3.5 px-4 text-right">ยอดรวมสุทธิ</th>
                  <th className="py-3.5 px-4 text-right">การจัดการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {paginatedSales.map((s, idx) => {
                  const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                  const isCash = (s.paymentMethod || 'CASH').toUpperCase() === 'CASH';

                  return (
                    <tr
                      key={s.id}
                      onClick={() => setSelectedSale(s)}
                      className="hover:bg-slate-50/80 transition-colors cursor-pointer group"
                    >
                      {/* Sequence Row Number */}
                      <td className="py-3.5 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                        {rowNumber}
                      </td>

                      {/* Sale Number */}
                      <td className="py-3.5 px-4 font-mono font-bold text-emerald-700">
                        <div className="group-hover:underline flex items-center gap-1.5">
                          <FileText className="w-3.5 h-3.5 text-emerald-600" />
                          <span>{s.saleNumber}</span>
                        </div>
                      </td>

                      {/* Date & Time */}
                      <td className="py-3.5 px-4 text-slate-600">
                        <div className="font-bold text-slate-700">
                          {new Date(s.createdAt).toLocaleDateString('th-TH')}
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {new Date(s.createdAt).toLocaleTimeString('th-TH')} น.
                        </div>
                      </td>

                      {/* Store / Staff */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-800 flex items-center gap-1">
                          <Store className="w-3.5 h-3.5 text-amber-600" />
                          <span>{s.createdBy?.name || 'ร้านค้า'}</span>
                        </div>
                        <div className="text-[10px] text-slate-400 font-mono">
                          @{s.createdBy?.username}
                        </div>
                      </td>

                      {/* Payment Method */}
                      <td className="py-3.5 px-4">
                        {isCash ? (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                            <Banknote className="w-3.5 h-3.5 text-emerald-600" /> เงินสด
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
                            <QrCode className="w-3.5 h-3.5 text-blue-600" /> สแกน QR
                          </span>
                        )}
                      </td>

                      {/* Cups */}
                      <td className="py-3.5 px-4 text-center font-mono font-bold text-slate-700">
                        {s.totalItems} แก้ว
                      </td>

                      {/* Total */}
                      <td className="py-3.5 px-4 text-right font-mono font-black text-sm text-emerald-700">
                        ฿{Number(s.totalAmount).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedSale(s);
                          }}
                          className="px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 font-bold text-xs transition-colors cursor-pointer"
                        >
                          ดูรายละเอียด
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {/* Pagination (10 items per page) */}
            <Pagination
              currentPage={currentPage}
              totalItems={filteredSales.length}
              pageSize={pageSize}
              onPageChange={setCurrentPage}
            />
          </div>
        )}
      </div>

      {/* Detail Modal (Receipt Slip) */}
      {selectedSale && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold">
                  <ReceiptIcon />
                </div>
                <div>
                  <h3 className="font-bold text-base text-slate-800">รายละเอียดการขาย (Sale Details)</h3>
                  <p className="text-xs text-slate-400 font-mono">{selectedSale.saleNumber}</p>
                </div>
              </div>
              <button
                onClick={() => setSelectedSale(null)}
                className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 text-xs">
              <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">ร้านค้า / สาขา:</span>
                  <span className="font-bold text-slate-800">{selectedSale.createdBy?.name}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">วันที่ & เวลา:</span>
                  <span className="font-bold text-slate-700">
                    {new Date(selectedSale.createdAt).toLocaleString('th-TH')} น.
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-400">วิธีชำระเงิน:</span>
                  <span className="font-bold text-emerald-800">
                    {selectedSale.paymentMethod === 'CASH' ? '💵 เงินสด' : '📱 สแกน QR / พร้อมเพย์'}
                  </span>
                </div>
              </div>

              {/* Items */}
              <div className="border border-slate-200 rounded-2xl p-3 space-y-2">
                <div className="font-bold text-slate-700 text-[11px] pb-1 border-b border-slate-100">
                  รายการเครื่องดื่มในบิล ({selectedSale.items.length} รายการ):
                </div>
                {selectedSale.items.map((item) => (
                  <div key={item.id} className="flex items-center justify-between text-xs">
                    <div>
                      <div className="font-bold text-slate-800">{item.product?.name}</div>
                      <div className="text-[10px] text-slate-400">
                        {item.quantity} x ฿{Number(item.unitPrice).toFixed(2)}
                      </div>
                    </div>
                    <div className="font-mono font-bold text-slate-800">
                      ฿{Number(item.subtotal).toFixed(2)}
                    </div>
                  </div>
                ))}
              </div>

              {/* Total */}
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between">
                <span className="font-bold text-xs text-emerald-900">ยอดชำระทั้งสิ้น:</span>
                <span className="font-mono font-black text-lg text-emerald-800">
                  ฿{Number(selectedSale.totalAmount).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>พิมพ์ใบเสร็จ</span>
              </button>

              <button
                type="button"
                onClick={() => setSelectedSale(null)}
                className="px-5 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* Official Single Sale Voucher for A4 printing when viewing a single sale detail */}
      {selectedSale && !printDailyModalOpen && (
        <>
          <style dangerouslySetInnerHTML={{ __html: '@media print { @page { size: A4 landscape; margin: 6mm 8mm; } }' }} />
          <div
            id="official-sales-print-report"
            className="hidden print:block w-full bg-white text-black font-sans text-[11px] leading-normal space-y-4"
          >
            <div className="text-center border-b border-black pb-2 space-y-1">
              <h2 className="text-base font-bold text-black">
                บริษัท เชสเตอร์ ฟู้ด จำกัด สาขา คอฟฟี่-เจเจ มอลล์(จตุจักร)
              </h2>
              <h3 className="text-sm font-bold text-black">
                ใบสำคัญรับเงิน / รายละเอียดบิลขาย (Official Sale Receipt Voucher)
              </h3>
            </div>
            <div className="flex items-center justify-between text-[11px] border-b border-black pb-2">
              <div>
                <span className="font-bold">เลขที่บิล: </span>
                <span className="font-mono font-bold">{selectedSale.saleNumber}</span>
                <span className="ml-4 font-bold">ร้านค้า / สาขา: </span>
                <span>{selectedSale.createdBy?.name || '-'}</span>
              </div>
              <div>
                <span className="font-bold">วันที่ & เวลา: </span>
                <span className="font-mono">{new Date(selectedSale.createdAt).toLocaleString('th-TH')} น.</span>
                <span className="ml-4 font-bold">วิธีชำระเงิน: </span>
                <span>{selectedSale.paymentMethod === 'CASH' ? 'เงินสด (CASH)' : 'สแกน QR / พร้อมเพย์'}</span>
              </div>
            </div>
            <table className="w-full border-collapse border border-black text-[10.5px] text-black">
              <thead>
                <tr className="border-b border-black font-bold text-center">
                  <th className="py-1.5 px-2 border-r border-black w-12">ลำดับ</th>
                  <th className="py-1.5 px-2 border-r border-black text-left">รายการสินค้า</th>
                  <th className="py-1.5 px-2 border-r border-black w-24 text-center">จำนวน</th>
                  <th className="py-1.5 px-2 border-r border-black w-28 text-right">ราคาต่อหน่วย</th>
                  <th className="py-1.5 px-2 w-32 text-right">รวมเป็นเงิน</th>
                </tr>
              </thead>
              <tbody>
                {selectedSale.items.map((item, idx) => (
                  <tr key={item.id} className="border-b border-black">
                    <td className="py-1 px-2 border-r border-black text-center font-mono">{idx + 1}</td>
                    <td className="py-1 px-2 border-r border-black font-semibold">{item.product?.name}</td>
                    <td className="py-1 px-2 border-r border-black text-center font-mono">{item.quantity}</td>
                    <td className="py-1 px-2 border-r border-black text-right font-mono">฿{Number(item.unitPrice).toFixed(2)}</td>
                    <td className="py-1 px-2 text-right font-mono font-bold">฿{Number(item.subtotal).toFixed(2)}</td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-black font-bold">
                  <td colSpan={4} className="py-1.5 px-2 border-r border-black text-right">ยอดชำระสุทธิทั้งสิ้น:</td>
                  <td className="py-1.5 px-2 text-right font-mono text-sm">
                    ฿{Number(selectedSale.totalAmount).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </>
      )}

      {/* Official Daily Sales Report Print Preview Modal */}
      {printDailyModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs overflow-y-auto flex flex-col items-center justify-start p-2 sm:p-6 print:static print:inset-auto print:overflow-visible print:p-0 print:m-0 print:bg-white print:block">
          {/* Top Control Bar (Hidden on print) */}
          <div className="no-print w-full max-w-4xl bg-white rounded-2xl p-3.5 shadow-xl border border-slate-200 flex items-center justify-between mb-4 sticky top-2 z-20">
            <div className="flex items-center gap-2">
              <Printer className="w-5 h-5 text-emerald-700" />
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-slate-800">
                  ตัวอย่างพิมพ์รายงานสรุปยอดขายประจำวัน (ขนาดมาตรฐาน พอดีเอกสาร A4 แนวนอน)
                </h3>
                <p className="text-[11px] text-slate-500">
                  รายงานสรุปยอดขาย ช่องทางชำระเงิน อันดับสินค้า และบิลประจำวัน (สีขาว-ดำ ทางการ)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-xs text-slate-600 font-medium bg-slate-100 px-3 py-1.5 rounded-xl">
                รวมทั้งหมด <span className="font-bold font-mono text-slate-900">{filteredSales.length}</span> ใบเสร็จ
              </div>

              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all"
              >
                <Printer className="w-4 h-4" />
                <span>พิมพ์เอกสาร</span>
              </button>
              <button
                type="button"
                onClick={() => setPrintDailyModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
              >
                ปิด
              </button>
            </div>
          </div>

          {/* Printable Document Sheet (Standard Official Monochrome Black & White) */}
          <style dangerouslySetInnerHTML={{ __html: '@media print { @page { size: A4 landscape; margin: 6mm 8mm; } }' }} />
          <div
            id="official-sales-print-report"
            className="w-full max-w-4xl mx-auto bg-white text-black p-6 sm:p-8 shadow-2xl rounded-xl border border-black font-sans text-[11px] leading-normal relative my-2 print:my-0 print:border-none print:shadow-none print:p-0 space-y-4"
          >
            {/* Top Right Reference Meta */}
            <div className="absolute top-4 right-6 text-right text-[10px] text-black font-mono leading-tight">
              <div>หน้า: &nbsp;&nbsp;&nbsp;&nbsp;1</div>
              <div>RTTR090ATHA.QRP</div>
            </div>

            {/* Document Header */}
            <div className="relative pb-1.5 mb-2 border-b border-black">
              {/* Company & Document Title */}
              <div className="text-center space-y-1">
                <h2 className="text-base sm:text-lg font-bold text-black tracking-tight uppercase">
                  บริษัท เชสเตอร์ ฟู้ด จำกัด สาขา คอฟฟี่-เจเจ มอลล์(จตุจักร)
                </h2>
                <h3 className="text-xs sm:text-sm font-bold text-black">
                  รายงานสรุปยอดขายและรายรับประจำวัน (Daily Sales & Financial Summary Report)
                </h3>
              </div>

              {/* Sub-Header: Document Number, Date, Store */}
              <div className="mt-3.5 flex items-center justify-between text-[11px] font-medium border-t border-black pt-2 text-black">
                <div className="flex items-center gap-5">
                  <div>
                    <span className="font-bold">เลขที่เอกสาร: </span>
                    <span className="font-mono font-bold">
                      DSR-{selectedDate ? selectedDate.replace(/-/g, '') : new Date().toISOString().slice(0, 10).replace(/-/g, '')}
                    </span>
                  </div>
                  <div>
                    <span className="font-bold">ประจำวันที่: </span>
                    <span className="font-bold font-mono">{dateReportLabel}</span>
                  </div>
                  <div>
                    <span className="font-bold">จุดขาย / สาขา: </span>
                    <span className="font-bold">{selectedStoreName}</span>
                  </div>
                </div>
                <div>
                  <span className="font-bold">พิมพ์เมื่อ: </span>
                  <span className="font-mono">
                    {new Date().toLocaleDateString('th-TH', {
                      year: 'numeric',
                      month: 'short',
                      day: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })} น.
                  </span>
                </div>
              </div>
            </div>

            {/* Daily Sales Transaction List Table */}
            <div className="pt-1 text-black">
              <div className="flex items-center justify-between pb-1.5">
                <span className="text-[10.5px] font-bold text-black">
                  รายละเอียดรายการขายและใบเสร็จ (Daily Sales Receipts Log)
                </span>
                <span className="text-[9.5px] text-black font-mono">
                  แสดงทั้งหมด {filteredSales.length} ใบเสร็จ
                </span>
              </div>
              <div className="border border-black bg-white">
                <table className="w-full table-fixed text-left text-[9.5px] border-collapse text-black">
                  <colgroup>
                    <col style={{ width: '5%' }} />
                    <col style={{ width: '16%' }} />
                    <col style={{ width: '8%' }} />
                    <col style={{ width: '14%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '7%' }} />
                    <col style={{ width: '30%' }} />
                    <col style={{ width: '11%' }} />
                  </colgroup>
                  <thead>
                    <tr className="border-b border-black text-black font-bold bg-white text-center">
                      <th className="py-1.5 px-2 text-center border-r border-black">ลำดับ</th>
                      <th className="py-1.5 px-2.5 text-left border-r border-black">เลขที่ใบเสร็จ</th>
                      <th className="py-1.5 px-2 text-center border-r border-black">เวลา</th>
                      <th className="py-1.5 px-2.5 text-left border-r border-black">จุดขาย / แคชเชียร์</th>
                      <th className="py-1.5 px-2 text-center border-r border-black">ชำระเงิน</th>
                      <th className="py-1.5 px-2 text-center border-r border-black">จำนวน</th>
                      <th className="py-1.5 px-2.5 text-left border-r border-black">รายการสินค้า</th>
                      <th className="py-1.5 px-2.5 text-right">ยอดรวม (฿)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-black font-mono text-black">
                    {filteredSales.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-3 text-center text-black font-sans">
                          ไม่พบรายการขายในช่วงเวลาที่เลือก
                        </td>
                      </tr>
                    ) : (
                      filteredSales.map((sale, idx) => (
                        <tr key={sale.id || idx} className="border-b border-black align-top">
                          <td className="py-1 px-2 text-center font-sans text-black border-r border-black">{idx + 1}</td>
                          <td className="py-1 px-2.5 font-bold text-black whitespace-normal break-all leading-snug border-r border-black">{sale.saleNumber}</td>
                          <td className="py-1 px-2 text-center text-black border-r border-black whitespace-nowrap">
                            {new Date(sale.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })}
                          </td>
                          <td className="py-1 px-2.5 font-sans text-black whitespace-normal break-words leading-snug border-r border-black">
                            {sale.createdBy?.name || '-'}
                          </td>
                          <td className="py-1 px-2 text-center font-sans text-black border-r border-black whitespace-nowrap">
                            {sale.paymentMethod === 'CASH' ? 'เงินสด' : 'สแกน QR'}
                          </td>
                          <td className="py-1 px-2 text-center font-bold text-black border-r border-black whitespace-nowrap">{sale.totalItems}</td>
                          <td className="py-1 px-2.5 font-sans text-black whitespace-normal break-words leading-snug border-r border-black">
                            {sale.items.map((i) => `${i.product?.name || 'สินค้า'} x${i.quantity}`).join(', ')}
                          </td>
                          <td className="py-1 px-2.5 text-right font-bold text-black whitespace-nowrap">
                            {Number(sale.totalAmount).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  {filteredSales.length > 0 && (
                    <tfoot>
                      <tr className="border-t-2 border-black font-bold text-black bg-white">
                        <td colSpan={5} className="py-1.5 px-2.5 text-right font-sans border-r border-black">
                          รวมยอดขายทั้งสิ้น ({filteredSales.length} บิล):
                        </td>
                        <td className="py-1.5 px-2 text-center font-mono border-r border-black">
                          {filteredSales.reduce((acc, s) => acc + s.totalItems, 0)}
                        </td>
                        <td className="py-1.5 px-2.5 text-right font-sans text-black border-r border-black">-</td>
                        <td className="py-1.5 px-2.5 text-right font-mono font-black text-black">
                          ฿{filteredSales.reduce((acc, s) => acc + Number(s.totalAmount), 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    </tfoot>
                  )}
                </table>
              </div>
            </div>

            {/* Official 3 Signature Blocks */}
            <div className="print-signature-section mt-6 pt-4 grid grid-cols-3 gap-6 text-center text-[10px] font-sans text-black">
              <div className="space-y-1">
                <div className="text-black font-mono text-[10px]">___________________________________</div>
                <div className="font-bold text-black">ผู้จัดทำรายงาน (แคชเชียร์ / ผู้จัดการสาขา)</div>
                <div className="text-[9.5px] text-black font-mono">วันที่: ...... / ...... / ..........</div>
              </div>

              <div className="space-y-1">
                <div className="text-black font-mono text-[10px]">___________________________________</div>
                <div className="font-bold text-black">ผู้ตรวจสอบรายรับ (ฝ่ายการเงิน / ตรวจสอบ)</div>
                <div className="text-[9.5px] text-black font-mono">วันที่: ...... / ...... / ..........</div>
              </div>

              <div className="space-y-1">
                <div className="text-black font-mono text-[10px]">___________________________________</div>
                <div className="font-bold text-black">ผู้อนุมัติ (ผู้จัดการทั่วไป / เจ้าของกิจการ)</div>
                <div className="text-[9.5px] text-black font-mono">วันที่: ...... / ...... / ..........</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function ReceiptIcon() {
  return (
    <svg className="w-5 h-5 text-emerald-700" fill="none" viewBox="0 0 24 24" stroke="currentColor">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
    </svg>
  );
}
