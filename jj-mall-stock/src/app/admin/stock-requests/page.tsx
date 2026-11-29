'use client';

import React, { useState, useMemo, useEffect } from 'react';
import useSWR from 'swr';
import {
  ArrowUpFromLine,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  Clock,
  Layers,
  X,
  FileText,
  Store,
  Warehouse,
  AlertCircle,
  Check,
  Eye,
  DollarSign,
  ShoppingCart,
  AlertTriangle,
  Printer,
  Package,
  ArrowDownToLine,
  Edit3,
  Info,
} from 'lucide-react';
import { useAuth } from '@/context/auth-context';
import Pagination from '@/components/Pagination';
import SearchableSelect from '@/components/ui/searchable-select';
import { showSuccessAlert, showErrorAlert, confirmActionAlert, confirmRejectAlert } from '@/lib/sweetalert';

interface RequisitionItem {
  id: number;
  ingredientId: number;
  requestedQty: number;
  approvedQty: number | null;
  ingredient: {
    id: number;
    code: string;
    name: string;
    unit: string;
    category?: string | null;
    currentStock: number;
    costPerUnit?: number;
    storeId?: number | null;
  };
}

interface RequisitionRecord {
  id: number;
  requisitionNumber: string;
  reason: string | null;
  note: string | null;
  status: 'PENDING' | 'APPROVED' | 'COMPLETED' | 'REJECTED';
  rejectReason: string | null;
  createdAt: string;
  approvedAt: string | null;
  store: {
    id: number;
    name: string;
    username: string;
  };
  approvedBy: {
    id: number;
    name: string;
    username: string;
  } | null;
  items: RequisitionItem[];
}

interface StaffStore {
  id: number;
  name: string;
  username: string;
}

interface ReceiveItemState {
  id: number;
  ingredientId: number;
  name: string;
  code: string;
  unit: string;
  category?: string | null;
  requestedQty: number;
  receivedQty: number | string;
  costPerUnit: number | string;
  storeStockBefore: number;
}

export default function AdminStockRequestsPage() {
  const { user } = useAuth();

  // SWR for realtime requests
  const { data: swrData, isLoading, isValidating, mutate } = useSWR('/api/stock-requests', {
    refreshInterval: 4000,
    revalidateOnFocus: true,
  });

  const requisitions: RequisitionRecord[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.requisitions) ? swrData.requisitions : [];
  }, [swrData]);

  const staffStores: StaffStore[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.staffStores) ? swrData.staffStores : [];
  }, [swrData]);

  const storeBalancesByStore: Record<number, any[]> = useMemo(() => {
    return swrData?.success && swrData.storeBalancesByStore ? swrData.storeBalancesByStore : {};
  }, [swrData]);

  // Helper to look up in-store stock before purchase
  const getStoreStock = (storeId: number, ingredientId: number): number => {
    const list = storeBalancesByStore[storeId] || [];
    const item = list.find((b: any) => b.ingredientId === ingredientId);
    return item ? Number(item.expectedStock || 0) : 0;
  };

  // Helper to compute total requisition cost (฿)
  const computeRequisitionTotal = (req: RequisitionRecord): number => {
    return req.items.reduce((sum, it) => {
      const qty = Number(
        it.approvedQty !== null && (req.status === 'APPROVED' || req.status === 'COMPLETED')
          ? it.approvedQty
          : it.requestedQty || 0
      );
      const cost = Number(it.ingredient.costPerUnit || 0);
      return sum + qty * cost;
    }, 0);
  };

  const metrics = swrData?.metrics || {
    pendingCount: 0,
    approvedCount: 0,
    completedCount: 0,
    rejectedCount: 0,
    totalCount: 0,
  };

  // State
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'PENDING' | 'APPROVED' | 'COMPLETED' | 'REJECTED'>('ALL');
  const [storeFilter, setStoreFilter] = useState<string>('ALL');
  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Action Modals State
  const [selectedRequisition, setSelectedRequisition] = useState<RequisitionRecord | null>(null);
  const [isApproveModalOpen, setIsApproveModalOpen] = useState(false);
  const [isDetailModalOpen, setIsDetailModalOpen] = useState(false);
  const [isReceiveModalOpen, setIsReceiveModalOpen] = useState(false);
  const [receiveItems, setReceiveItems] = useState<ReceiveItemState[]>([]);
  const [receiveNote, setReceiveNote] = useState('');
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [printRecord, setPrintRecord] = useState<RequisitionRecord | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  

  // Filtered list
  const filteredRequisitions = useMemo(() => {
    return requisitions.filter((req) => {
      const matchStatus = statusFilter === 'ALL' || req.status === statusFilter;
      const matchStore = storeFilter === 'ALL' || String(req.store.id) === storeFilter;
      const q = searchTerm.trim().toLowerCase();
      const matchSearch =
        !q ||
        req.requisitionNumber.toLowerCase().includes(q) ||
        req.store.name.toLowerCase().includes(q) ||
        (req.reason && req.reason.toLowerCase().includes(q)) ||
        req.items.some((it) => it.ingredient.name.toLowerCase().includes(q) || it.ingredient.code.toLowerCase().includes(q));

      return matchStatus && matchStore && matchSearch;
    });
  }, [requisitions, statusFilter, storeFilter, searchTerm]);

  // Reset pagination to page 1 when filter or search changes
  useEffect(() => {
    setCurrentPage(1);
  }, [statusFilter, storeFilter, searchTerm]);

  // Paginated list
  const totalPages = Math.ceil(filteredRequisitions.length / pageSize) || 1;
  const paginatedList = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRequisitions.slice(start, start + pageSize);
  }, [filteredRequisitions, currentPage, pageSize]);

  // Open Approve Modal
  const handleOpenApproveModal = (req: RequisitionRecord) => {
    setSelectedRequisition(req);
    setActionError(null);
    setIsApproveModalOpen(true);
  };

  // Reject Requisition with SweetAlert2 (Matches admin/users delete confirmation + allows reason input)
  const handleRejectRequisition = async (req: RequisitionRecord) => {
    const { isConfirmed, reason } = await confirmRejectAlert({
      requisitionNumber: req.requisitionNumber,
      storeName: req.store.name,
    });
    if (!isConfirmed) return;

    try {
      setIsProcessing(true);
      const res = await fetch('/api/stock-requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requisitionId: req.id,
          action: 'REJECT',
          rejectReason: reason || 'ไม่อนุมัติ',
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'ปฏิเสธไม่สำเร็จ');
      }

      mutate();
      await showSuccessAlert(
        'ปฏิเสธข้อมูลสำเร็จ',
        `ปฏิเสธใบขอซื้อ "${req.requisitionNumber}" เรียบร้อยแล้ว`
      );
    } catch (err: any) {
      await showErrorAlert('เกิดข้อผิดพลาดในการปฏิเสธ', err.message || 'เกิดข้อผิดพลาด');
    } finally {
      setIsProcessing(false);
    }
  };

  // Open Detail Modal
  const handleOpenDetailModal = (req: RequisitionRecord) => {
    setSelectedRequisition(req);
    setIsDetailModalOpen(true);
  };

  // Confirm Approval (Step 1: Approve order - DOES NOT add stock into system yet)
  const handleConfirmApproval = async () => {
    if (!selectedRequisition) return;
    setActionError(null);

    try {
      setIsProcessing(true);
      const res = await fetch('/api/stock-requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requisitionId: selectedRequisition.id,
          action: 'APPROVE',
          items: selectedRequisition.items.map((it) => ({
            id: it.id,
            approvedQty: it.requestedQty,
          })),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'อนุมัติการซื้อไม่สำเร็จ');
      }

      setIsApproveModalOpen(false);
      mutate();
      await showSuccessAlert(
        'อนุมัติการซื้อสำเร็จ',
        `อนุมัติใบขอซื้อ ${selectedRequisition.requisitionNumber} เรียบร้อยแล้ว (สถานะ: รอซื้อและรับเข้าสต็อก)`
      );
    } catch (e: any) {
      setActionError(e.message || 'เกิดข้อผิดพลาด');
      await showErrorAlert('อนุมัติการซื้อไม่สำเร็จ', e.message || 'เกิดข้อผิดพลาดในการอนุมัติ');
    } finally {
      setIsProcessing(false);
    }
  };

  // Open Receive Modal (Step 2: Enter actual received quantity & optional cost before adding to stock)
  const handleOpenReceiveModal = (req: RequisitionRecord) => {
    setSelectedRequisition(req);
    setActionError(null);
    setReceiveNote('');
    setReceiveItems(
      req.items.map((it) => ({
        id: it.id,
        ingredientId: it.ingredientId,
        name: it.ingredient.name,
        code: it.ingredient.code,
        unit: it.ingredient.unit,
        category: it.ingredient.category,
        requestedQty: Number(it.requestedQty || 0),
        receivedQty: it.approvedQty !== null ? Number(it.approvedQty) : Number(it.requestedQty || 0),
        costPerUnit: Number(it.ingredient.costPerUnit || 0),
        storeStockBefore: getStoreStock(req.store.id, it.ingredientId),
      }))
    );
    setIsReceiveModalOpen(true);
  };

  // Confirm Receive (Actual Stock-in)
  const handleConfirmReceive = async () => {
    if (!selectedRequisition) return;
    setActionError(null);

    const hasInvalid = receiveItems.some((it) => {
      const q = typeof it.receivedQty === 'string' ? parseFloat(it.receivedQty) : it.receivedQty;
      const c = typeof it.costPerUnit === 'string' ? parseFloat(it.costPerUnit) : it.costPerUnit;
      return isNaN(q) || q < 0 || isNaN(c) || c < 0;
    });
    if (hasInvalid) {
      const err = 'กรุณากรอกจำนวนที่รับจริงและราคาต่อหน่วยให้ถูกต้อง (ต้องเป็นตัวเลข 0 ขึ้นไป)';
      setActionError(err);
      await showErrorAlert('ข้อมูลไม่ถูกต้อง', err);
      return;
    }

    try {
      setIsProcessing(true);
      const res = await fetch('/api/stock-requests', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          requisitionId: selectedRequisition.id,
          action: 'RECEIVE',
          receiveNote: receiveNote.trim() || undefined,
          items: receiveItems.map((it) => ({
            id: it.id,
            receivedQty: typeof it.receivedQty === 'string' ? (parseFloat(it.receivedQty) || 0) : it.receivedQty,
            costPerUnit: typeof it.costPerUnit === 'string' ? (parseFloat(it.costPerUnit) || 0) : it.costPerUnit,
          })),
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'บันทึกรับเข้าสต็อกไม่สำเร็จ');
      }

      setIsReceiveModalOpen(false);
      mutate();
      await showSuccessAlert(
        'บันทึกรับเข้าสต็อกสำเร็จ',
        `บันทึกรับวัตถุดิบเข้าสต็อกร้าน "${selectedRequisition.store.name}" เรียบร้อยแล้ว ยอดสต็อกได้รับการอัปเดตพร้อมใช้งาน`
      );
    } catch (e: any) {
      setActionError(e.message || 'เกิดข้อผิดพลาดในการบันทึกรับเข้าสต็อก');
      await showErrorAlert('บันทึกรับเข้าสต็อกไม่สำเร็จ', e.message || 'เกิดข้อผิดพลาด');
    } finally {
      setIsProcessing(false);
    }
  };

  // Open Print Voucher Modal
  const handleOpenPrintModal = (req: RequisitionRecord) => {
    setPrintRecord(req);
    setIsPrintModalOpen(true);
  };



  // Calculation for approve modal total amount
  const approveModalTotal = useMemo(() => {
    if (!selectedRequisition) return 0;
    return selectedRequisition.items.reduce((sum, item) => {
      const qty = Number(item.requestedQty || 0);
      const cost = Number(item.ingredient.costPerUnit || 0);
      return sum + qty * cost;
    }, 0);
  }, [selectedRequisition]);

  // Calculation for receive modal actual total amount
  const receiveModalTotal = useMemo(() => {
    return receiveItems.reduce((sum, item) => {
      const qty = typeof item.receivedQty === 'string' ? (parseFloat(item.receivedQty) || 0) : Number(item.receivedQty || 0);
      const cost = typeof item.costPerUnit === 'string' ? (parseFloat(item.costPerUnit) || 0) : Number(item.costPerUnit || 0);
      return sum + qty * cost;
    }, 0);
  }, [receiveItems]);

  return (
    <div className="space-y-6">
      <div className="print:hidden space-y-6">
      {/* Action Header */}
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs text-slate-500 hidden sm:block">
          ตรวจสอบและอนุมัติรายการที่หน้าร้านสาขาซื้อมา เพื่อบันทึกรับเข้าสต็อกของแต่ละสาขา
        </p>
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
        </div>
      </div>

      {/* 4 Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div
          onClick={() => setStatusFilter('ALL')}
          className={`p-4 rounded-3xl border transition-all cursor-pointer bg-white shadow-2xs ${
            statusFilter === 'ALL' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">คำขอซื้อทั้งหมด</span>
            <FileText className="w-4 h-4 text-slate-400" />
          </div>
          <div className="text-2xl font-black text-slate-900 mt-1">
            {metrics.totalCount} <span className="text-xs font-semibold text-slate-500">ฉบับ</span>
          </div>
        </div>

        <div
          onClick={() => setStatusFilter('PENDING')}
          className={`p-4 rounded-3xl border transition-all cursor-pointer bg-white shadow-2xs ${
            statusFilter === 'PENDING' ? 'border-amber-500 ring-2 ring-amber-500/20' : 'border-slate-200 hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-amber-600 uppercase tracking-wider">รออนุมัติการซื้อ (ต้องดำเนินการ)</span>
            <Clock className="w-4 h-4 text-amber-600" />
          </div>
          <div className="text-2xl font-black text-amber-600 mt-1">
            {metrics.pendingCount} <span className="text-xs font-semibold text-slate-500">ฉบับ</span>
          </div>
        </div>

        <div
          onClick={() => setStatusFilter('APPROVED')}
          className={`p-4 rounded-3xl border transition-all cursor-pointer bg-white shadow-2xs ${
            statusFilter === 'APPROVED' ? 'border-sky-500 ring-2 ring-sky-500/20' : 'border-slate-200 hover:border-sky-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-sky-600 uppercase tracking-wider">อนุมัติแล้ว (รอรับเข้า)</span>
            <CheckCircle2 className="w-4 h-4 text-sky-600" />
          </div>
          <div className="text-2xl font-black text-sky-700 mt-1">
            {metrics.approvedCount} <span className="text-xs font-semibold text-slate-500">ฉบับ</span>
          </div>
        </div>

        <div
          onClick={() => setStatusFilter('COMPLETED')}
          className={`p-4 rounded-3xl border transition-all cursor-pointer bg-white shadow-2xs ${
            statusFilter === 'COMPLETED' ? 'border-emerald-500 ring-2 ring-emerald-500/20' : 'border-slate-200 hover:border-emerald-300'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider">รับเข้าสต็อกแล้ว (สำเร็จ)</span>
            <Package className="w-4 h-4 text-emerald-600" />
          </div>
          <div className="text-2xl font-black text-emerald-700 mt-1">
            {metrics.completedCount} <span className="text-xs font-semibold text-slate-500">ฉบับ</span>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar (with 1-Box Searchable Store Dropdown) */}
      <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5 w-full md:w-auto flex-1">
          <div className="relative flex-1 md:max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="ค้นหาเลขที่บิล, ชื่อร้าน, ชื่อวัตถุดิบ..."
              value={searchTerm}
              onChange={(e) => {
                setSearchTerm(e.target.value);
                setCurrentPage(1);
              }}
              className="w-full pl-10 pr-4 py-2 bg-slate-50 border border-slate-200 rounded-2xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500"
            />
          </div>

          {/* Store Searchable Dropdown Filter */}
          <SearchableSelect
            icon="store"
            defaultValue="ALL"
            prefixLabel="เลือกร้านค้า:"
            searchPlaceholder="ค้นหาร้านค้า..."
            value={storeFilter}
            onChange={(val) => {
              setStoreFilter(val);
              setCurrentPage(1);
            }}
            options={[
              { value: 'ALL', label: 'ทุกร้านค้า', count: requisitions.length },
              ...staffStores.map((st) => ({
                value: String(st.id),
                label: st.name,
                count: requisitions.filter((r) => r.store.id === st.id).length,
                hasDot: requisitions.some((r) => r.store.id === st.id && r.status === 'PENDING'),
              })),
            ]}
            className="w-full sm:w-68"
          />
        </div>

        {/* Status Filter Tabs */}
        <div className="flex items-center gap-1.5 overflow-x-auto w-full md:w-auto">
          {(['ALL', 'PENDING', 'APPROVED', 'COMPLETED', 'REJECTED'] as const).map((st) => {
            const labels = {
              ALL: 'ทั้งหมด',
              PENDING: 'รออนุมัติการซื้อ',
              APPROVED: 'อนุมัติแล้ว (รอรับเข้า)',
              COMPLETED: 'รับเข้าสต็อกแล้ว',
              REJECTED: 'ไม่อนุมัติ',
            };
            return (
              <button
                key={st}
                onClick={() => {
                  setStatusFilter(st);
                  setCurrentPage(1);
                }}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  statusFilter === st
                    ? 'bg-slate-900 text-white shadow-sm'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                }`}
              >
                {labels[st]}
              </button>
            );
          })}
        </div>
      </div>

      {/* Main Table */}
      <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
        {isLoading && requisitions.length === 0 ? (
          <div className="p-16 text-center text-slate-400 text-xs flex flex-col items-center justify-center gap-2">
            <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
            <span>กำลังโหลดรายการขอซื้อวัตถุดิบ...</span>
          </div>
        ) : paginatedList.length === 0 ? (
          <div className="p-16 text-center space-y-2">
            <FileText className="w-10 h-10 text-slate-300 mx-auto" />
            <p className="text-xs font-bold text-slate-600">ไม่พบใบขอซื้อวัตถุดิบ</p>
            <p className="text-[11px] text-slate-400">ยังไม่มีรายการขอซื้อที่ตรงกับเงื่อนไขการค้นหา</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-900 font-bold uppercase tracking-wider text-[11px]">
                  <th className="py-3.5 px-3 text-center w-10 text-slate-400">#</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">เลขที่ใบขอซื้อ</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">ร้านค้าที่ซื้อ</th>
                  <th className="py-3.5 px-3">รายการวัตถุดิบที่ซื้อ (พรีวิว)</th>
                  <th className="py-3.5 px-3 text-right whitespace-nowrap">ยอดเงินรวม (฿)</th>
                  <th className="py-3.5 px-3 whitespace-nowrap">วันที่ส่งคำขอ</th>
                  <th className="py-3.5 px-3 text-center whitespace-nowrap">สถานะ</th>
                  <th className="py-3.5 px-3 text-center whitespace-nowrap">การดำเนินการ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-medium">
                {paginatedList.map((req, idx) => {
                  const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                  const totalCost = computeRequisitionTotal(req);

                  return (
                    <tr key={req.id} className="hover:bg-slate-50/70 transition-colors">
                      {/* Sequence Row Number */}
                      <td className="py-3.5 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                        {rowNumber}
                      </td>

                      {/* Requisition Number & Note */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <span className="font-mono font-bold text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-100 text-[11px]">
                          {req.requisitionNumber}
                        </span>
                        {req.reason && (
                          <div className="text-[11px] text-slate-500 mt-1 font-normal line-clamp-1">
                            {req.reason}
                          </div>
                        )}
                      </td>

                      {/* Store */}
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        <div className="font-bold text-slate-900 flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-slate-400" />
                          <span>{req.store.name}</span>
                        </div>
                        <div className="text-[11px] text-slate-400 font-mono mt-0.5">
                          @{req.store.username}
                        </div>
                      </td>

                      {/* Purchased Items Preview (Wide Column, Full Names & Numbered 1, 2) */}
                      <td className="py-3.5 px-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          {req.items.slice(0, 2).map((it, itemIdx) => {
                            const qty = Number(req.status === 'APPROVED' && it.approvedQty !== null ? it.approvedQty : it.requestedQty);
                            return (
                              <span
                                key={it.id}
                                className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-white border border-slate-200/90 text-slate-800 text-xs shadow-2xs hover:border-slate-300 transition-colors"
                                title={`${it.ingredient.name} (${qty.toLocaleString()} ${it.ingredient.unit})`}
                              >
                                <span className="w-4 h-4 rounded-md bg-slate-100 border border-slate-200 text-slate-600 font-mono text-[10px] font-black inline-flex items-center justify-center shrink-0">
                                  {itemIdx + 1}
                                </span>
                                <span className="font-semibold text-slate-900">{it.ingredient.name}</span>
                                <span className="font-mono font-bold text-slate-900 bg-slate-100 border border-slate-200 px-2 py-0.5 rounded-md text-[11px] shrink-0">
                                  {qty.toLocaleString()} {it.ingredient.unit}
                                </span>
                              </span>
                            );
                          })}

                          {req.items.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleOpenDetailModal(req)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 hover:text-slate-900 text-xs font-bold transition-all cursor-pointer shadow-2xs"
                              title="คลิกเพื่อดูรายการวัตถุดิบทั้งหมด"
                            >
                              <span>+{req.items.length - 2} รายการ</span>
                              <Eye className="w-3.5 h-3.5 text-slate-500" />
                            </button>
                          )}
                        </div>
                      </td>

                      {/* Total Cost */}
                      <td className="py-3.5 px-3 text-right font-mono font-black text-slate-900 text-xs whitespace-nowrap">
                        ฿{totalCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>

                      {/* Date */}
                      <td className="py-3.5 px-3 text-slate-600 text-[11px] whitespace-nowrap">
                        {new Date(req.createdAt).toLocaleString('th-TH', {
                          day: '2-digit',
                          month: '2-digit',
                          year: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })} น.
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        {req.status === 'PENDING' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                            <Clock className="w-3 h-3 text-amber-600" />
                            รออนุมัติการซื้อ
                          </span>
                        )}
                        {req.status === 'APPROVED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-sky-100 text-sky-800 border border-sky-200">
                            <Clock className="w-3 h-3 text-sky-600" />
                            อนุมัติแล้ว (รอรับเข้า)
                          </span>
                        )}
                        {req.status === 'COMPLETED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
                            <CheckCircle2 className="w-3 h-3 text-emerald-600" />
                            รับเข้าสต็อกแล้ว
                          </span>
                        )}
                        {req.status === 'REJECTED' && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            <XCircle className="w-3 h-3 text-rose-600" />
                            ไม่อนุมัติ
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3.5 px-3 text-center whitespace-nowrap">
                        <div className="flex items-center justify-center gap-1.5 flex-nowrap">
                          {/* Print Voucher Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenPrintModal(req)}
                            className="p-1.5 rounded-xl bg-white hover:bg-sky-50 text-slate-500 hover:text-sky-700 border border-slate-200 shadow-2xs transition-all cursor-pointer flex items-center justify-center"
                            title="พิมพ์ใบขอซื้อ / ใบขอเบิก"
                          >
                            <Printer className="w-4 h-4 text-sky-600" />
                          </button>

                          {/* Detail Button */}
                          <button
                            type="button"
                            onClick={() => handleOpenDetailModal(req)}
                            className="p-1.5 rounded-xl bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 border border-slate-200 shadow-2xs transition-all cursor-pointer flex items-center justify-center"
                            title="ดูรายละเอียดใบขอซื้อทั้งหมด"
                          >
                            <Eye className="w-4 h-4 text-slate-600" />
                          </button>

                          {req.status === 'PENDING' && (
                            <>
                              <button
                                type="button"
                                onClick={() => handleOpenApproveModal(req)}
                                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-emerald-700/20 cursor-pointer transition-all"
                                title="อนุมัติการซื้อ (ยังไม่เพิ่มสต็อก)"
                              >
                                <Check className="w-3.5 h-3.5" />
                                <span>อนุมัติการซื้อ</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => handleRejectRequisition(req)}
                                className="px-2.5 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 transition-all cursor-pointer flex items-center gap-1"
                                title="ปฏิเสธคำขอซื้อ"
                              >
                                <XCircle className="w-3.5 h-3.5 text-rose-500" />
                                <span>ปฏิเสธ</span>
                              </button>
                            </>
                          )}

                          {req.status === 'APPROVED' && (
                            <button
                              type="button"
                              onClick={() => handleOpenReceiveModal(req)}
                              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-emerald-700/20 cursor-pointer transition-all"
                              title="บันทึกรับสินค้าเข้าสต็อก (แก้ไขจำนวนที่ซื้อได้จริง)"
                            >
                              <Package className="w-3.5 h-3.5" />
                              <span>บันทึกรับของเข้าสต็อก</span>
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination (10 items per page) */}
        {filteredRequisitions.length > 0 && (
          <Pagination
            currentPage={currentPage}
            totalItems={filteredRequisitions.length}
            pageSize={pageSize}
            onPageChange={setCurrentPage}
          />
        )}
      </div>

      {/* APPROVE PURCHASE MODAL */}
      {isApproveModalOpen && selectedRequisition && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-3xl w-full p-6 sm:p-7 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-800 shadow-xs">
                  <ShoppingCart className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      ตรวจสอบและอนุมัติการซื้อวัตถุดิบ
                    </h3>
                    <span className="font-mono font-bold text-emerald-800 text-xs bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                      {selectedRequisition.requisitionNumber}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ร้านค้าผู้ซื้อ: <strong className="text-slate-800">{selectedRequisition.store.name}</strong> (@{selectedRequisition.store.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsApproveModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message */}
            {actionError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Info Notice */}
            <div className="p-3.5 bg-sky-50 border border-sky-200 rounded-2xl text-xs text-sky-950 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-sky-900">ขั้นตอนที่ 1 (อนุมัติงบ/รายการสั่งซื้อ):</span>
                <p className="text-[11px] text-sky-800 leading-relaxed">
                  การกดอนุมัตินี้เป็นการอนุมัติคำขอซื้อ <strong>โดยยังไม่นำวัตถุดิบเข้าสต็อกระบบในทันที</strong> เพื่อให้สาขาสามารถนำไปจัดซื้อได้จริง เมื่อจัดซื้อเสร็จสิ้นแล้ว ให้กดปุ่ม <strong>&quot;บันทึกรับของเข้าสต็อก&quot;</strong> เพื่อระบุจำนวนที่ซื้อได้จริง (กรณีซื้อไม่ครบตามที่ขอ สามารถแก้ไขจำนวนก่อนรับเข้าได้)
                </p>
              </div>
            </div>

            {/* Items Table */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-emerald-600" />
                  <span>รายการวัตถุดิบที่ร้านซื้อมา ({selectedRequisition.items.length} รายการ)</span>
                </h4>
                <span className="text-[11px] text-slate-400">
                  ตรวจสอบจำนวนที่ซื้อเข้าและยอดสต็อกหลังอนุมัติ
                </span>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/90 text-slate-700 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10 text-slate-400">#</th>
                      <th className="py-2.5 px-3">วัตถุดิบ</th>
                      <th className="py-2.5 px-3 text-right">สต็อกเดิมที่ร้านมี</th>
                      <th className="py-2.5 px-3 text-right">จำนวนที่ซื้อเข้า</th>
                      <th className="py-2.5 px-3 text-right">สต็อกหลังอนุมัติ</th>
                      <th className="py-2.5 px-3 text-right">ราคา/หน่วย</th>
                      <th className="py-2.5 px-3 text-right">รวมเงิน (฿)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedRequisition.items.map((item, idx) => {
                      const costPerUnit = Number(item.ingredient.costPerUnit || 0);
                      const purchasedQty = Number(item.requestedQty || 0);
                      const storeStockBefore = getStoreStock(selectedRequisition.store.id, item.ingredientId);
                      const storeStockAfter = storeStockBefore + purchasedQty;
                      const lineTotal = purchasedQty * costPerUnit;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/60">
                          {/* Row Number */}
                          <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                            {idx + 1}
                          </td>

                          {/* Ingredient Name & Code */}
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{item.ingredient.name}</div>
                            <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <span>{item.ingredient.code}</span>
                              {item.ingredient.category && (
                                <span className="bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded text-[9px]">
                                  {item.ingredient.category}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* In-Store Stock Before Purchase */}
                          <td className="py-3 px-3 text-right font-mono text-slate-600">
                            <span className="font-bold">{storeStockBefore.toLocaleString()}</span>{' '}
                            <span className="text-[10px] text-slate-400">{item.ingredient.unit}</span>
                          </td>

                          {/* Purchased Quantity (Fixed / Non-editable) */}
                          <td className="py-3 px-3 text-right">
                            <span className="inline-flex items-center gap-1 font-mono font-black text-xs text-emerald-800 bg-emerald-50 px-2.5 py-1 rounded-lg border border-emerald-200">
                              <span>+{purchasedQty.toLocaleString()}</span>
                              <span className="text-[10px] font-medium text-emerald-600">{item.ingredient.unit}</span>
                            </span>
                          </td>

                          {/* Stock After Approval */}
                          <td className="py-3 px-3 text-right font-mono text-emerald-700 bg-emerald-50/30">
                            <span className="font-black text-xs">
                              {storeStockAfter.toLocaleString()}
                            </span>{' '}
                            <span className="text-[10px] text-slate-400">{item.ingredient.unit}</span>
                          </td>

                          {/* Cost Per Unit */}
                          <td className="py-3 px-3 text-right font-mono text-slate-600">
                            ฿{costPerUnit.toFixed(2)}
                          </td>

                          {/* Line Total */}
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                            ฿{lineTotal.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  {/* Table Footer with Total ฿ */}
                  <tfoot className="bg-slate-50/90 border-t-2 border-slate-200">
                    <tr>
                      <td colSpan={6} className="py-3 px-3 text-right font-bold text-slate-700">
                        รวมยอดเงินขอเบิกซื้อทั้งสิ้น:
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-black text-emerald-800 text-sm">
                        ฿{approveModalTotal.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setIsApproveModalOpen(false)}
                className="px-4 py-2.5 rounded-2xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={handleConfirmApproval}
                disabled={isProcessing}
                className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-xs font-bold shadow-md shadow-emerald-700/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isProcessing ? (
                  <>
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>กำลังดำเนินการ...</span>
                  </>
                ) : (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>ยืนยันอนุมัติคำขอซื้อ (ยังไม่เพิ่มสต็อก)</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* RECEIVE STOCK-IN MODAL (Step 2: Enter actual received quantity & optional cost before adding to stock) */}
      {isReceiveModalOpen && selectedRequisition && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-4xl w-full p-6 sm:p-7 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3.5">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 flex items-center justify-center text-emerald-800 shadow-xs">
                  <Package className="w-5 h-5" />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base sm:text-lg font-black text-slate-900">
                      บันทึกรับสินค้าเข้าสต็อก (ซื้อจริง)
                    </h3>
                    <span className="font-mono font-bold text-emerald-800 text-xs bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                      {selectedRequisition.requisitionNumber}
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    ร้านค้า: <strong className="text-slate-800">{selectedRequisition.store.name}</strong> (@{selectedRequisition.store.username})
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsReceiveModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message */}
            {actionError && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 font-semibold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{actionError}</span>
              </div>
            )}

            {/* Notice */}
            <div className="p-3.5 bg-amber-50/90 border border-amber-200 rounded-2xl text-xs text-amber-950 flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <span className="font-bold text-amber-900">แก้ไขจำนวนที่ซื้อได้จริงก่อนรับเข้าสต็อก:</span>
                <p className="text-[11px] text-amber-800 leading-relaxed">
                  กรณีซื้อวัตถุดิบ<strong>ไม่ครบตามจำนวนที่ขอ</strong> สามารถแก้ไขตัวเลขในช่อง <strong>&quot;จำนวนที่รับจริง&quot;</strong> และราคาต้นทุนได้ ระบบจะคำนวณยอดเงินรวมและนำเฉพาะจำนวนที่รับจริงเพิ่มเข้าสต็อกร้านค้าทันที
                </p>
              </div>
            </div>

            {/* Table of Receive Items */}
            <div>
              <div className="flex items-center justify-between mb-2">
                <h4 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                  <Layers className="w-4 h-4 text-emerald-600" />
                  <span>รายการวัตถุดิบ ({receiveItems.length} รายการ)</span>
                </h4>
                <span className="text-[11px] text-slate-500 font-medium">
                  สามารถแก้ไขจำนวนที่รับจริงและราคาต่อหน่วย (ซื้อจริง) ในช่องสีขาว
                </span>
              </div>

              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/90 text-slate-700 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10 text-slate-400">#</th>
                      <th className="py-2.5 px-3">วัตถุดิบ</th>
                      <th className="py-2.5 px-3 text-right">สต็อกเดิมที่ร้าน</th>
                      <th className="py-2.5 px-3 text-right">จำนวนที่ขอ</th>
                      <th className="py-2.5 px-3 text-center">จำนวนที่รับจริง *</th>
                      <th className="py-2.5 px-3 text-center">สถานะจำนวน</th>
                      <th className="py-2.5 px-3 text-right">ราคา/หน่วย (฿) *</th>
                      <th className="py-2.5 px-3 text-right">รวมเงินจริง (฿)</th>
                      <th className="py-2.5 px-3 text-right">สต็อกหลังรับเข้า</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {receiveItems.map((item, idx) => {
                      const reqQty = Number(item.requestedQty || 0);
                      const recQty = typeof item.receivedQty === 'string' ? (parseFloat(item.receivedQty) || 0) : Number(item.receivedQty || 0);
                      const costVal = typeof item.costPerUnit === 'string' ? (parseFloat(item.costPerUnit) || 0) : Number(item.costPerUnit || 0);
                      const isShort = recQty < reqQty;
                      const isZero = recQty === 0;
                      const isOver = recQty > reqQty;
                      const lineTotal = recQty * costVal;
                      const stockAfter = item.storeStockBefore + recQty;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/70">
                          {/* Row Number */}
                          <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                            {idx + 1}
                          </td>

                          {/* Ingredient */}
                          <td className="py-3 px-3">
                            <div className="font-bold text-slate-900">{item.name}</div>
                            <div className="text-[10px] font-mono text-slate-400 flex items-center gap-1.5 mt-0.5">
                              <span>{item.code}</span>
                              {item.category && (
                                <span className="bg-slate-100 text-slate-600 px-1.5 py-0.2 rounded text-[9px]">
                                  {item.category}
                                </span>
                              )}
                            </div>
                          </td>

                          {/* Current Store Stock */}
                          <td className="py-3 px-3 text-right font-mono text-slate-600">
                            <span className="font-bold">{item.storeStockBefore.toLocaleString()}</span>{' '}
                            <span className="text-[10px] text-slate-400">{item.unit}</span>
                          </td>

                          {/* Requested Qty */}
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-600">
                            {reqQty.toLocaleString()} {item.unit}
                          </td>

                          {/* Editable Received Qty */}
                          <td className="py-3 px-3 text-center">
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.receivedQty}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setReceiveItems((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, receivedQty: val } : p))
                                  );
                                }}
                                className="w-24 px-2.5 py-1.5 text-right font-mono font-bold text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white shadow-2xs"
                              />
                              <span className="text-[10px] text-slate-500 font-medium shrink-0">{item.unit}</span>
                            </div>
                          </td>

                          {/* Status Badge */}
                          <td className="py-3 px-3 text-center">
                            {isZero ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                                ไม่ได้รับ (0)
                              </span>
                            ) : isShort ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800" title={`ขาด ${(reqQty - recQty).toLocaleString()} ${item.unit}`}>
                                ขาด -{(reqQty - recQty).toLocaleString()}
                              </span>
                            ) : isOver ? (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-800">
                                เกิน +{(recQty - reqQty).toLocaleString()}
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                                ครบตามขอ
                              </span>
                            )}
                          </td>

                          {/* Editable Cost Per Unit */}
                          <td className="py-3 px-3 text-right">
                            <div className="inline-flex items-center gap-1 justify-end">
                              <span className="text-[10px] text-slate-400">฿</span>
                              <input
                                type="number"
                                min="0"
                                step="any"
                                value={item.costPerUnit}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setReceiveItems((prev) =>
                                    prev.map((p, i) => (i === idx ? { ...p, costPerUnit: val } : p))
                                  );
                                }}
                                className="w-24 px-2.5 py-1.5 text-right font-mono font-bold text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white shadow-2xs"
                              />
                            </div>
                          </td>

                          {/* Line Total */}
                          <td className="py-3 px-3 text-right font-mono font-bold text-slate-900">
                            ฿{lineTotal.toFixed(2)}
                          </td>

                          {/* Stock After */}
                          <td className="py-3 px-3 text-right font-mono font-bold text-emerald-700 bg-emerald-50/30">
                            {stockAfter.toLocaleString()} {item.unit}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50/90 border-t-2 border-slate-200">
                    <tr>
                      <td colSpan={7} className="py-3 px-3 text-right font-bold text-slate-700">
                        รวมยอดเงินที่ซื้อจริงทั้งสิ้น:
                      </td>
                      <td colSpan={2} className="py-3 px-3 text-right font-mono font-black text-emerald-800 text-sm">
                        ฿{receiveModalTotal.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Note input */}
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                หมายเหตุการรับสินค้า (ถ้ามี):
              </label>
              <input
                type="text"
                value={receiveNote}
                onChange={(e) => setReceiveNote(e.target.value)}
                placeholder="เช่น ซื้อได้ไม่ครบเนื่องจากสินค้าขาดตลาด / รับของเรียบร้อยครบถ้วน..."
                className="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 bg-slate-50"
              />
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  handleOpenPrintModal(selectedRequisition);
                }}
                className="px-4 py-2.5 rounded-2xl border border-slate-200 hover:bg-sky-50 text-sky-700 text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-4 h-4 text-sky-600" />
                <span>พิมพ์ใบขอซื้อ</span>
              </button>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsReceiveModalOpen(false)}
                  className="px-4 py-2.5 rounded-2xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={handleConfirmReceive}
                  disabled={isProcessing}
                  className="px-6 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white text-xs font-bold shadow-md shadow-emerald-700/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>ยืนยันบันทึกรับเข้าสต็อก (เพิ่มเข้าสต็อกร้าน)</span>
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DETAIL MODAL (Available for all statuses) */}
      {isDetailModalOpen && selectedRequisition && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-2xl w-full p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-mono font-bold text-emerald-800 text-xs bg-emerald-50 px-2 py-0.5 rounded-md border border-emerald-100">
                    {selectedRequisition.requisitionNumber}
                  </span>
                  <h3 className="text-base font-black text-slate-900">รายละเอียดใบขอซื้อวัตถุดิบ</h3>
                </div>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  ร้านค้า: {selectedRequisition.store.name} (@{selectedRequisition.store.username})
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className="p-2 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Info Grid */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs bg-slate-50 p-4 rounded-2xl border border-slate-200">
              <div>
                <span className="text-slate-400 font-semibold text-[11px]">ร้านค้า:</span>
                <p className="font-bold text-slate-800">{selectedRequisition.store.name}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold text-[11px]">วันที่ส่งคำขอ:</span>
                <p className="font-bold text-slate-800">
                  {new Date(selectedRequisition.createdAt).toLocaleString('th-TH', {
                    day: '2-digit',
                    month: '2-digit',
                    year: 'numeric',
                    hour: '2-digit',
                    minute: '2-digit',
                  })} น.
                </p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold text-[11px]">ผู้อนุมัติ:</span>
                <p className="font-bold text-slate-800">{selectedRequisition.approvedBy?.name || '-'}</p>
              </div>
              <div>
                <span className="text-slate-400 font-semibold text-[11px]">สถานะ:</span>
                <div className="mt-0.5">
                  {selectedRequisition.status === 'PENDING' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                      รออนุมัติการซื้อ
                    </span>
                  )}
                  {selectedRequisition.status === 'APPROVED' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-sky-100 text-sky-800">
                      อนุมัติแล้ว (รอรับเข้า)
                    </span>
                  )}
                  {selectedRequisition.status === 'COMPLETED' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800">
                      รับเข้าสต็อกแล้ว
                    </span>
                  )}
                  {selectedRequisition.status === 'REJECTED' && (
                    <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800">
                      ไม่อนุมัติ
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Reason / Note */}
            {selectedRequisition.reason && (
              <div className="p-3 bg-slate-50 rounded-2xl border border-slate-200 text-xs">
                <span className="font-bold text-slate-700">วัตถุประสงค์:</span>{' '}
                <span className="text-slate-800">{selectedRequisition.reason}</span>
                {selectedRequisition.note && (
                  <div className="mt-1 text-slate-500 text-[11px]">
                    <span className="font-semibold">หมายเหตุ:</span> {selectedRequisition.note}
                  </div>
                )}
              </div>
            )}

            {/* Reject Reason (if any) */}
            {selectedRequisition.rejectReason && (
              <div className="p-3 bg-rose-50 border border-rose-200 rounded-2xl text-xs text-rose-700 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-600 mt-0.5" />
                <div>
                  <span className="font-bold">เหตุผลที่ไม่อนุมัติ:</span> {selectedRequisition.rejectReason}
                </div>
              </div>
            )}

            {/* Items Table */}
            <div>
              <h4 className="text-xs font-bold text-slate-800 mb-2">รายการวัตถุดิบ ({selectedRequisition.items.length} รายการ)</h4>
              <div className="border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-100/90 text-slate-700 font-bold uppercase text-[10px]">
                    <tr>
                      <th className="py-2.5 px-3 text-center w-10 text-slate-400">#</th>
                      <th className="py-2.5 px-3">รหัส/ชื่อวัตถุดิบ</th>
                      <th className="py-2.5 px-3 text-right">จำนวนที่ขอซื้อ</th>
                      <th className="py-2.5 px-3 text-right">จำนวนที่อนุมัติ/รับจริง</th>
                      <th className="py-2.5 px-3 text-right">ราคา/หน่วย</th>
                      <th className="py-2.5 px-3 text-right">รวมเงิน (฿)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {selectedRequisition.items.map((item, idx) => {
                      const cost = Number(item.ingredient.costPerUnit || 0);
                      const finalQty = Number(
                        item.approvedQty !== null && (selectedRequisition.status === 'APPROVED' || selectedRequisition.status === 'COMPLETED')
                          ? item.approvedQty
                          : item.requestedQty
                      );
                      const lineTotal = finalQty * cost;

                      return (
                        <tr key={item.id} className="hover:bg-slate-50/50">
                          <td className="py-2.5 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                            {idx + 1}
                          </td>
                          <td className="py-2.5 px-3">
                            <span className="font-bold text-slate-800">{item.ingredient.name}</span>
                            <span className="text-[10px] font-mono text-slate-400 ml-1.5">({item.ingredient.code})</span>
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-700">
                            {Number(item.requestedQty).toLocaleString()} {item.ingredient.unit}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold">
                            {item.approvedQty !== null ? (
                              <span className="text-emerald-700">
                                {Number(item.approvedQty).toLocaleString()} {item.ingredient.unit}
                              </span>
                            ) : (
                              <span className="text-slate-400">-</span>
                            )}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono text-slate-600">
                            ฿{cost.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-3 text-right font-mono font-bold text-slate-900">
                            ฿{lineTotal.toFixed(2)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot className="bg-slate-50/90 border-t border-slate-200">
                    <tr>
                      <td colSpan={5} className="py-2.5 px-3 text-right font-bold text-slate-700">
                        ยอดเงินรวมทั้งสิ้น:
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-black text-emerald-800 text-xs">
                        ฿{computeRequisitionTotal(selectedRequisition).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            </div>

            {/* Modal Actions */}
            <div className="pt-3 border-t border-slate-100 flex items-center justify-between">
              <div className="flex items-center gap-2">
                {/* Print button in Detail */}
                <button
                  type="button"
                  onClick={() => {
                    handleOpenPrintModal(selectedRequisition);
                  }}
                  className="px-3.5 py-2 rounded-xl bg-white hover:bg-sky-50 text-sky-700 font-bold text-xs border border-sky-200 cursor-pointer flex items-center gap-1.5"
                >
                  <Printer className="w-3.5 h-3.5 text-sky-600" />
                  <span>พิมพ์ใบขอซื้อ</span>
                </button>

                {selectedRequisition.status === 'PENDING' && (
                  <>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDetailModalOpen(false);
                        handleOpenApproveModal(selectedRequisition);
                      }}
                      className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>อนุมัติการซื้อ</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsDetailModalOpen(false);
                        handleRejectRequisition(selectedRequisition);
                      }}
                      className="px-3.5 py-2 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 font-bold text-xs border border-rose-200 cursor-pointer"
                    >
                      ปฏิเสธ
                    </button>
                  </>
                )}

                {selectedRequisition.status === 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsDetailModalOpen(false);
                      handleOpenReceiveModal(selectedRequisition);
                    }}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>บันทึกรับของเข้าสต็อก</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={() => setIsDetailModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 text-slate-700 text-xs font-bold hover:bg-slate-200 cursor-pointer"
              >
                ปิด
              </button>
            </div>
          </div>
        </div>
      )}
      </div>

      {/* PRINT MODAL (Official Store Stock Requisition Voucher) */}
      {isPrintModalOpen && printRecord && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex flex-col items-center justify-start p-2 sm:p-4 overflow-y-auto print:static print:inset-auto print:overflow-visible print:p-0 print:m-0 print:bg-white print:block">
          {/* Top Bar for Screen only */}
          <div className="no-print w-full max-w-5xl bg-white/95 backdrop-blur-md rounded-2xl p-4 shadow-xl border border-slate-200 flex items-center justify-between mb-4 sticky top-2 z-20 print:hidden">
            <div className="flex items-center gap-2">
              <Printer className="w-5 h-5 text-sky-700" />
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-slate-800">
                  ตัวอย่างก่อนพิมพ์: ใบขอเบิกซื้อวัตถุดิบเข้าหน้าร้าน
                </h4>
                <p className="text-[11px] text-slate-500">
                  จัดหน้ากระดาษ A4 แนวนอน (Landscape) อัตโนมัติ • พร้อมพิมพ์หรือบันทึกเป็น PDF
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-sky-700/20 cursor-pointer transition-all"
              >
                <Printer className="w-4 h-4" />
                <span>🖨️ สั่งพิมพ์เอกสาร</span>
              </button>
              <button
                type="button"
                onClick={() => setIsPrintModalOpen(false)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs cursor-pointer transition-colors"
              >
                ปิด
              </button>
            </div>
          </div>

          {/* Printable Document Sheet (A4 Landscape) */}
          <div
            id="official-stock-requisition-voucher"
            className="w-full max-w-5xl bg-white text-black p-4 sm:p-6 print:p-0 shadow-2xl rounded-xl border border-black font-sans text-[10.5px] leading-tight relative my-2 print:my-0 print:border-none print:shadow-none"
          >
            {/* Document Header */}
            <div className="relative pb-1 mb-2">
              <div className="absolute top-0 right-0 text-right text-[10px] text-black font-mono leading-tight">
                <div>หน้า: &nbsp;&nbsp;&nbsp;&nbsp;1</div>
                <div>RTTR090ATHA.QRP</div>
              </div>

              <div className="text-center space-y-0.5">
                <h2 className="text-sm sm:text-base font-bold text-black tracking-tight">
                  บริษัท เชสเตอร์ ฟู้ด จำกัด สาขา คอฟฟี่-เจเจ มอลล์(จตุจักร)
                </h2>
                <h3 className="text-xs sm:text-sm font-bold text-black">
                  ใบขอเบิกซื้อวัตถุดิบเข้าหน้าร้าน (Store Stock Requisition Voucher)
                </h3>
              </div>

              <div className="mt-3 flex items-center justify-between text-[11px] font-medium border-b border-black pb-1 text-black">
                <div>
                  <span className="font-bold">เลขที่เอกสาร </span>
                  <span className="font-mono font-bold ml-1">#{printRecord.requisitionNumber}</span>
                  <span className="ml-3">
                    (<span className="font-bold">ร้านค้า/จุดขอเบิก: </span>{printRecord.store?.name || 'หน้าร้าน'})
                  </span>
                </div>
                <div>
                  <span className="font-bold">วันที่ยื่นคำขอ </span>
                  <span className="font-mono ml-1">
                    {new Date(printRecord.createdAt).toLocaleDateString('th-TH')} {new Date(printRecord.createdAt).toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' })} น.
                  </span>
                  <span className="font-bold ml-4">
                    สถานะ: {printRecord.status === 'PENDING' ? 'รออนุมัติ' : printRecord.status === 'APPROVED' ? 'อนุมัติแล้ว (รอรับเข้า)' : printRecord.status === 'COMPLETED' ? 'รับเข้าสต็อกแล้ว' : 'ไม่อนุมัติ'}
                  </span>
                </div>
              </div>

              <div className="mt-1.5 flex items-center justify-between text-[10px] text-black">
                <div>
                  <span className="font-bold">ผู้ขอเบิก: </span>
                  <span className="font-semibold">{printRecord.store?.name} (@{printRecord.store?.username})</span>
                  {printRecord.approvedBy && (
                    <span className="ml-4">
                      <span className="font-bold">ผู้อนุมัติ: </span>
                      <span className="font-semibold">{printRecord.approvedBy.name}</span>
                      {printRecord.approvedAt && (
                        <span className="font-mono ml-1">
                          ({new Date(printRecord.approvedAt).toLocaleDateString('th-TH')})
                        </span>
                      )}
                    </span>
                  )}
                </div>
                <div>
                  <span className="font-bold">เหตุผล: </span>
                  <span className="font-semibold">{printRecord.reason || 'ขอเบิกวัตถุดิบเข้าหน้าร้าน'}</span>
                  {printRecord.note && (
                    <span className="ml-2 font-normal text-slate-700">| หมายเหตุ: {printRecord.note}</span>
                  )}
                  {printRecord.rejectReason && (
                    <span className="ml-2 text-red-600 font-bold">(เหตุผลไม่อนุมัติ: {printRecord.rejectReason})</span>
                  )}
                </div>
              </div>
            </div>

            {/* Official Table */}
            <table className="w-full text-left border-collapse text-[10px] leading-tight text-black border border-black">
              <thead>
                <tr className="border-t border-b border-black text-black font-bold text-center bg-white">
                  <th className="py-1 px-1.5 border-r border-black w-8 text-center bg-white">ลำดับ</th>
                  <th className="py-1 px-2 border-r border-black w-24 text-center bg-white">รหัสวัตถุดิบ</th>
                  <th className="py-1 px-2.5 border-r border-black text-left bg-white">ชื่อวัตถุดิบ</th>
                  <th className="py-1 px-2 border-r border-black w-24 text-center bg-white">หมวดหมู่</th>
                  <th className="py-1 px-2 border-r border-black w-24 text-right bg-white">จำนวนที่ขอ</th>
                  <th className="py-1 px-2 border-r border-black w-24 text-right bg-white">จำนวนที่อนุมัติ/รับจริง</th>
                  <th className="py-1 px-2 border-r border-black w-14 text-center bg-white">หน่วย</th>
                  <th className="py-1 px-2 border-r border-black w-20 text-right bg-white">ต้นทุน/หน่วย</th>
                  <th className="py-1 px-2 text-right w-24 bg-white">ยอดเงินรวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-black font-mono text-[9.5px] text-black">
                {printRecord.items.map((item, idx) => {
                  const cost = Number(item.ingredient.costPerUnit || 0);
                  const reqQty = Number(item.requestedQty || 0);
                  const appQty = item.approvedQty !== null ? Number(item.approvedQty) : null;
                  const finalQty = appQty !== null ? appQty : reqQty;
                  const lineTotal = finalQty * cost;

                  return (
                    <tr key={item.id} className="border-b border-black">
                      <td className="py-0.5 px-1.5 text-center border-r border-black font-sans text-black">
                        {idx + 1}
                      </td>
                      <td className="py-0.5 px-2 border-r border-black text-center font-mono font-bold text-black">
                        {item.ingredient.code}
                      </td>
                      <td className="py-0.5 px-2.5 border-r border-black font-sans font-bold text-black text-left">
                        {item.ingredient.name}
                      </td>
                      <td className="py-0.5 px-2 border-r border-black font-sans text-center text-black">
                        {item.ingredient.category || '-'}
                      </td>
                      <td className="py-0.5 px-2 border-r border-black text-right font-mono font-bold text-black">
                        {reqQty.toLocaleString()}
                      </td>
                      <td className="py-0.5 px-2 border-r border-black text-right font-mono font-bold text-black">
                        {appQty !== null ? appQty.toLocaleString() : '-'}
                      </td>
                      <td className="py-0.5 px-2 border-r border-black text-center font-sans text-black">
                        {item.ingredient.unit}
                      </td>
                      <td className="py-0.5 px-2 border-r border-black text-right font-mono text-black">
                        ฿{cost.toFixed(2)}
                      </td>
                      <td className="py-0.5 px-2 text-right font-mono font-bold text-black">
                        ฿{lineTotal.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot>
                <tr className="border-t border-black font-bold text-black bg-slate-50 text-[10px]">
                  <td colSpan={4} className="py-1 px-2 border-r border-black text-right font-sans">
                    รวมรายการทั้งหมด ({printRecord.items.length} รายการ):
                  </td>
                  <td className="py-1 px-2 border-r border-black text-right font-mono">
                    {printRecord.items.reduce((s, it) => s + Number(it.requestedQty || 0), 0).toLocaleString()}
                  </td>
                  <td className="py-1 px-2 border-r border-black text-right font-mono">
                    {printRecord.items.some((it) => it.approvedQty !== null)
                      ? printRecord.items.reduce((s, it) => s + Number(it.approvedQty || 0), 0).toLocaleString()
                      : '-'}
                  </td>
                  <td colSpan={2} className="py-1 px-2 border-r border-black text-right font-sans">
                    รวมยอดเงินทั้งสิ้น:
                  </td>
                  <td className="py-1 px-2 text-right font-mono font-bold">
                    ฿{computeRequisitionTotal(printRecord).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </td>
                </tr>
              </tfoot>
            </table>

            {/* 3 Signature Blocks */}
            <div className="print-signature-section mt-6 pt-2 grid grid-cols-3 gap-6 text-center text-[10px] font-sans text-black">
              <div className="space-y-1">
                <div className="text-black font-mono text-[10px]">___________________________________</div>
                <div className="font-bold text-black">ผู้ขออนุมัติเบิก (ร้านค้า)</div>
                <div className="text-[9.5px] text-black font-mono">
                  วันที่: ...... / ...... / ..........
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-black font-mono text-[10px]">___________________________________</div>
                <div className="font-bold text-black">ผู้อนุมัติ (ผู้จัดการ / Admin)</div>
                <div className="text-[9.5px] text-black font-mono">
                  วันที่: ...... / ...... / ..........
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-black font-mono text-[10px]">___________________________________</div>
                <div className="font-bold text-black">ผู้จ่ายสินค้า / ผู้ตรวจรับของ</div>
                <div className="text-[9.5px] text-black font-mono">
                  วันที่: ...... / ...... / ..........
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Global Print Styles */}
      <style dangerouslySetInnerHTML={{ __html: '@media print { @page { size: A4 landscape; margin: 6mm 8mm; } }' }} />
    </div>
  );
}
