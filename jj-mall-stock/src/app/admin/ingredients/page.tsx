'use client';

import React, { useEffect, useState, useMemo } from 'react';
import Link from 'next/link';
import useSWR, { useSWRConfig } from 'swr';
import { useAuth } from '@/context/auth-context';
import { confirmDeleteAlert, showSuccessAlert, showErrorAlert } from '@/lib/sweetalert';
import Pagination from '@/components/Pagination';
import SearchableSelect from '@/components/ui/searchable-select';
import {
  Layers,
  Search,
  Plus,
  Edit2,
  Trash2,
  AlertTriangle,
  XCircle,
  CheckCircle2,
  AlertCircle,
  X,
  RefreshCw,
  ArrowDownToLine,
  ChefHat,
  Eye,
  TrendingDown,
  DollarSign,
  Store,
  Warehouse,
  ArrowUpFromLine,
  ChevronDown,
  Sparkles,
} from 'lucide-react';

interface StaffStore {
  id: number;
  name: string;
  username: string;
}

interface StoreIngredientBalance {
  ingredientId: number;
  code: string;
  name: string;
  category: string | null;
  unit: string;
  costPerUnit: number;
  warehouseStock: number;
  openingQuantity: number;
  inboundQuantity: number;
  salesQuantity: number;
  expectedStock: number;
  hasStockHistory: boolean;
}

interface IngredientItem {
  id: number;
  code: string;
  name: string;
  category: string;
  unit: string;
  currentStock: number;
  minStock: number;
  costPerUnit: number;
  status: 'ACTIVE' | 'INACTIVE';
  storeId?: number | null;
  store?: {
    id: number;
    name: string;
    username: string;
  } | null;
  _count?: {
    recipeItems: number;
    stockTransactions: number;
  };
}

const PRESET_UNITS = [
  'กรัม',
  'มล.',
  'กิโลกรัม',
  'ลิตร',
  'ใบ',
  'ชิ้น',
  'ขวด',
  'กล่อง',
  'แพ็ค',
  'หลอด',
  'ซอง',
  'ถุง',
  'แก้ว',
];

const DEFAULT_CATEGORIES = [
  'ผงเครื่องดื่ม / ชา / กาแฟ',
  'นมและครีม',
  'ไซรัปและน้ำเชื่อม',
  'ท็อปปิ้งและไข่มุก',
  'บรรจุภัณฑ์และแก้ว',
  'ผลไม้และเบเกอรี่',
  'อุปกรณ์และอื่นๆ',
];

export default function IngredientsPage() {
  const { user: currentUser, isAdmin } = useAuth();
  const { mutate: globalMutate } = useSWRConfig();
  const [ingredients, setIngredients] = useState<IngredientItem[]>([]);

  // Instant SWR Cache: Shows cached ingredients immediately & auto-refreshes in real-time
  const { data: swrData, isLoading, isValidating, mutate } = useSWR('/api/ingredients', {
    refreshInterval: 5000,   // ดึงข้อมูลอัปเดตอัตโนมัติทุก 5 วินาทีแบบ Real-time
    revalidateOnFocus: true, // ดึงข้อมูลใหม่ทันทีเมื่อสลับหน้าต่างกลับมา
    dedupingInterval: 2000,
  });

  useEffect(() => {
    if (swrData?.success && Array.isArray(swrData.ingredients)) {
      setIngredients(swrData.ingredients);
    }
  }, [swrData]);

  const initialLoading = isLoading && ingredients.length === 0;
  const refreshing = isValidating;
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [selectedStatus, setSelectedStatus] = useState('ALL');
  const [selectedStoreId, setSelectedStoreId] = useState<string>('');

  const staffStores: StaffStore[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.staffStores) ? swrData.staffStores : [];
  }, [swrData]);

  // Auto-select store from query param or first store when loaded
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const urlStoreId = params.get('storeId');
      if (urlStoreId && staffStores.some((s) => String(s.id) === urlStoreId)) {
        setSelectedStoreId(urlStoreId);
        return;
      }
    }
    if (staffStores.length > 0 && !selectedStoreId) {
      setSelectedStoreId(String(staffStores[0].id));
    }
  }, [staffStores, selectedStoreId]);

  const storeBalances: Record<number, StoreIngredientBalance[]> = useMemo(() => {
    return swrData?.success && swrData.storeBalances ? swrData.storeBalances : {};
  }, [swrData]);

  const isCentral = selectedStoreId === 'CENTRAL';

  const selectedStoreBalancesMap = useMemo(() => {
    const storeIdNum = Number(selectedStoreId || staffStores[0]?.id || 0);
    const list = storeBalances[storeIdNum] || [];
    const map = new Map<number, StoreIngredientBalance>();
    list.forEach((item) => map.set(item.ingredientId, item));
    return map;
  }, [selectedStoreId, storeBalances, staffStores]);

  const currentSelectedStore = useMemo(() => {
    const storeIdNum = Number(selectedStoreId || staffStores[0]?.id || 0);
    return staffStores.find((s) => s.id === storeIdNum) || null;
  }, [selectedStoreId, staffStores]);

  // Low Stock Counts for Central Warehouse & Stores (for visual indicator tabs)
  const centralLowCountTab = useMemo(() => {
    return ingredients.filter((ing) => Number(ing.currentStock) <= Number(ing.minStock)).length;
  }, [ingredients]);

  const storeLowCountMap = useMemo(() => {
    const minMap = new Map<number, number>();
    ingredients.forEach((i) => minMap.set(i.id, Number(i.minStock)));
    const counts: Record<number, number> = {};
    staffStores.forEach((st) => {
      const list = storeBalances[st.id] || [];
      const lowItems = list.filter((item) => {
        if (!item.hasStockHistory) return false;
        const min = minMap.get(item.ingredientId) ?? 0;
        return Number(item.expectedStock) <= min;
      });
      counts[st.id] = lowItems.length;
    });
    return counts;
  }, [ingredients, staffStores, storeBalances]);

  // Highlight updated or newly added row
  const [highlightId, setHighlightId] = useState<number | null>(null);

  // Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingIngredient, setEditingIngredient] = useState<IngredientItem | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [showUnitMenu, setShowUnitMenu] = useState(false);
  const [showCategoryMenu, setShowCategoryMenu] = useState(false);
  const [showNameMenu, setShowNameMenu] = useState(false);

  // Stock-In Modal State (Multi-item batch purchase support for any/all ingredients)
  const [stockInModalOpen, setStockInModalOpen] = useState(false);
  const [stockInStoreId, setStockInStoreId] = useState<string>('');
  const [stockInSupplier, setStockInSupplier] = useState<string>('แม็คโคร (Makro)');
  const [stockInInvoice, setStockInInvoice] = useState<string>('');
  const [stockInNote, setStockInNote] = useState<string>('');
  const [stockInSubmitting, setStockInSubmitting] = useState(false);
  const [stockInError, setStockInError] = useState<string | null>(null);
  const [activeStockInSearchIdx, setActiveStockInSearchIdx] = useState<number | null>(null);
  const [stockInItems, setStockInItems] = useState<
    Array<{
      ingredientId: string;
      customName?: string;
      unit?: string;
      quantity: string;
      costPerUnit: string;
    }>
  >([{ ingredientId: '', customName: '', unit: '', quantity: '', costPerUnit: '' }]);

  const currentStockInStore = useMemo(() => {
    return staffStores.find((s) => String(s.id) === String(stockInStoreId)) || null;
  }, [staffStores, stockInStoreId]);

  const currentStockInStoreIngredients = useMemo(() => {
    const sId = Number(stockInStoreId);
    if (!sId) return [];
    return ingredients.filter((ing) => ing.storeId === sId);
  }, [ingredients, stockInStoreId]);

  // Close stock-in suggestions popover when clicking anywhere outside or pressing Escape
  useEffect(() => {
    if (activeStockInSearchIdx === null) return;
    const handleClickOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;
      const activeCombobox = document.querySelector(`[data-stock-in-combobox="${activeStockInSearchIdx}"]`);
      if (activeCombobox && activeCombobox.contains(target)) {
        return;
      }
      setActiveStockInSearchIdx(null);
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActiveStockInSearchIdx(null);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [activeStockInSearchIdx]);

  const openQuickStockIn = (ing?: IngredientItem | null, storeId?: string) => {
    const todayStr = new Date().toISOString().slice(0, 10).replace(/-/g, '');
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    setStockInInvoice(`PO-${todayStr}-${randomSuffix}`);
    const targetStore = (ing && ing.storeId ? String(ing.storeId) : '') || storeId || (selectedStoreId && selectedStoreId !== 'ALL' ? selectedStoreId : '') || (staffStores[0]?.id ? String(staffStores[0].id) : '');
    setStockInStoreId(targetStore);
    setStockInSupplier('แม็คโคร (Makro)');
    setStockInNote('');
    setStockInError(null);

    setActiveStockInSearchIdx(null);
    if (ing) {
      setStockInItems([
        {
          ingredientId: String(ing.id),
          customName: ing.name,
          unit: ing.unit,
          quantity: '',
          costPerUnit: String(ing.costPerUnit || '0'),
        },
      ]);
    } else {
      setStockInItems([
        {
          ingredientId: '',
          customName: '',
          unit: '',
          quantity: '',
          costPerUnit: '',
        },
      ]);
    }
    setStockInModalOpen(true);
  };

  const addStockInRow = () => {
    setStockInItems((prev) => [
      ...prev,
      {
        ingredientId: '',
        customName: '',
        unit: '',
        quantity: '',
        costPerUnit: '',
      },
    ]);
  };

  const addAllIngredientsToStockIn = () => {
    if (currentStockInStoreIngredients.length === 0) return;
    const allRows = currentStockInStoreIngredients.map((ing) => ({
      ingredientId: String(ing.id),
      customName: ing.name,
      unit: ing.unit,
      quantity: '',
      costPerUnit: String(ing.costPerUnit || '0'),
    }));
    setStockInItems(allRows);
  };

  const removeStockInRow = (index: number) => {
    setStockInItems((prev) => {
      if (prev.length <= 1) {
        return [{ ingredientId: '', customName: '', unit: '', quantity: '', costPerUnit: '' }];
      }
      return prev.filter((_, idx) => idx !== index);
    });
    if (activeStockInSearchIdx === index) {
      setActiveStockInSearchIdx(null);
    }
  };

  const updateStockInItem = (
    index: number,
    field: 'ingredientId' | 'customName' | 'unit' | 'quantity' | 'costPerUnit',
    value: string
  ) => {
    setStockInItems((prev) => {
      const next = [...prev];
      next[index] = { ...next[index], [field]: value };
      if (field === 'ingredientId') {
        const storeIdNum = Number(stockInStoreId);
        const inThisStore = ingredients.find((i) => String(i.id) === value && i.storeId === storeIdNum);
        const found = inThisStore || ingredients.find((i) => String(i.id) === value);
        if (found) {
          next[index].customName = found.name;
          next[index].unit = found.unit;
          next[index].costPerUnit = String(found.costPerUnit || '0');
        }
      }
      return next;
    });
  };

  const getStoreBalanceForItem = (ingredientId: number, storeIdStr: string) => {
    const storeIdNum = Number(storeIdStr || (selectedStoreId !== 'ALL' ? selectedStoreId : '') || staffStores[0]?.id || 0);
    const list = storeBalances[storeIdNum] || [];
    const found = list.find((b) => b.ingredientId === ingredientId);
    if (found && found.expectedStock !== undefined) {
      return Number(found.expectedStock);
    }
    return 0;
  };

  const handleQuickStockInSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!stockInStoreId) {
      setStockInError('กรุณาเลือกร้านค้า / จุดขาย');
      return;
    }

    const validItems = stockInItems.filter((item) => {
      const qty = parseFloat(item.quantity);
      const hasIngredient = Boolean(item.ingredientId || (item.customName && item.customName.trim()));
      return !isNaN(qty) && qty > 0 && hasIngredient;
    });

    if (validItems.length === 0) {
      setStockInError('กรุณาระบุวัตถุดิบและจำนวนที่รับเข้าอย่างน้อย 1 รายการ (ต้องมากกว่า 0)');
      return;
    }

    setStockInSubmitting(true);
    setStockInError(null);
    try {
      const res = await fetch('/api/stock-in', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          targetType: 'STORE',
          targetStoreId: Number(stockInStoreId),
          supplier: stockInSupplier.trim(),
          invoiceNumber: stockInInvoice.trim(),
          note: stockInNote.trim(),
          items: validItems.map((it) => ({
            ingredientId: it.ingredientId ? Number(it.ingredientId) : undefined,
            name: it.customName ? it.customName.trim() : undefined,
            unit: it.unit ? it.unit.trim() : undefined,
            quantity: parseFloat(it.quantity),
            costPerUnit: it.costPerUnit ? parseFloat(it.costPerUnit) : undefined,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'บันทึกรับเข้าไม่สำเร็จ');
      }

      const storeObj = staffStores.find((s) => s.id === Number(stockInStoreId));
      const storeName = storeObj ? storeObj.name : 'ร้านค้า';

      setStockInModalOpen(false);
      await mutate();
      globalMutate('/api/recipes');
      globalMutate('/api/products');
      globalMutate('/api/stock-in');

      if (validItems[0]) {
        setHighlightId(Number(validItems[0].ingredientId));
        setTimeout(() => setHighlightId(null), 2500);
      }

      const totalQty = validItems.reduce((acc, it) => acc + (parseFloat(it.quantity) || 0), 0);
      await showSuccessAlert(
        'บันทึกรับเข้าสต็อกสำเร็จ',
        `รับเข้า ${validItems.length} รายการ (รวม ${totalQty.toLocaleString()} หน่วย) เข้าร้าน ${storeName} เรียบร้อยแล้ว`
      );
    } catch (err: any) {
      setStockInError(err.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูล');
      await showErrorAlert('บันทึกรับเข้าไม่สำเร็จ', err.message || 'เกิดข้อผิดพลาดในการบันทึกข้อมูล');
    } finally {
      setStockInSubmitting(false);
    }
  };

  // Detail / Recipes modal
  const [selectedDetail, setSelectedDetail] = useState<any | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Form Fields
  const [formData, setFormData] = useState({
    code: '',
    name: '',
    category: '',
    unit: '',
    currentStock: '',
    minStock: '',
    costPerUnit: '',
    status: 'ACTIVE',
    storeId: '',
  });

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadIngredients = async (_isBackground = false) => {
    await mutate();
  };

  // Distinct Categories
  const categories = useMemo(() => {
    const set = new Set<string>();
    ingredients.forEach((ing) => {
      if (ing.category) set.add(ing.category);
    });
    return Array.from(set);
  }, [ingredients]);

  // Combined Categories for Form Selector (Presets + Existing in DB)
  const allAvailableCategories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    ingredients.forEach((ing) => {
      if (ing.category && ing.category.trim()) {
        set.add(ing.category.trim());
      }
    });
    return Array.from(set);
  }, [ingredients]);

  // Combined Units for Form Selector (Presets + Existing in DB)
  const allAvailableUnits = useMemo(() => {
    const set = new Set<string>(PRESET_UNITS);
    ingredients.forEach((ing) => {
      if (ing.unit && ing.unit.trim()) {
        set.add(ing.unit.trim());
      }
    });
    return Array.from(set);
  }, [ingredients]);

  // Ingredients belonging strictly to the selected store
  const storeIngredients = useMemo(() => {
    if (!selectedStoreId || selectedStoreId === 'ALL') {
      return ingredients;
    }
    const storeIdNum = Number(selectedStoreId);
    return ingredients.filter((ing) => ing.storeId === storeIdNum);
  }, [ingredients, selectedStoreId]);

  // Fast Client-side Filtering
  const filteredIngredients = useMemo(() => {
    const q = search.trim().toLowerCase();
    return storeIngredients.filter((ing) => {
      const matchSearch =
        !q ||
        ing.code.toLowerCase().includes(q) ||
        ing.name.toLowerCase().includes(q) ||
        (ing.category && ing.category.toLowerCase().includes(q));

      const matchCategory = selectedCategory === 'ALL' || ing.category === selectedCategory;
      const matchStatus = selectedStatus === 'ALL' || ing.status === selectedStatus;

      return matchSearch && matchCategory && matchStatus;
    });
  }, [storeIngredients, search, selectedCategory, selectedStatus]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Reset page when filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedCategory, selectedStatus, selectedStoreId]);

  // Paginated items (10 items per page)
  const paginatedIngredients = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredIngredients.slice(start, start + pageSize);
  }, [filteredIngredients, currentPage, pageSize]);

  const openAddModal = () => {
    setEditingIngredient(null);
    setShowNameMenu(false);
    setShowUnitMenu(false);
    setShowCategoryMenu(false);
    const defaultStoreId =
      selectedStoreId && selectedStoreId !== 'ALL'
        ? selectedStoreId
        : staffStores[0]
        ? String(staffStores[0].id)
        : '';
    setFormData({
      code: `ING-${Math.floor(100 + Math.random() * 900)}`,
      name: '',
      category: '',
      unit: '',
      currentStock: '0',
      minStock: '0',
      costPerUnit: '0',
      status: 'ACTIVE',
      storeId: defaultStoreId,
    });
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (ing: IngredientItem) => {
    setEditingIngredient(ing);
    setShowNameMenu(false);
    setShowUnitMenu(false);
    setShowCategoryMenu(false);
    setFormData({
      code: ing.code,
      name: ing.name,
      category: ing.category || '',
      unit: ing.unit || '',
      currentStock: ing.currentStock.toString(),
      minStock: ing.minStock.toString(),
      costPerUnit: ing.costPerUnit ? ing.costPerUnit.toString() : '0',
      status: ing.status,
      storeId: ing.storeId ? String(ing.storeId) : '',
    });
    setFormError(null);
    setModalOpen(true);
  };

  const viewIngredientDetails = async (id: number) => {
    try {
      setDetailLoading(true);
      const res = await fetch(`/api/ingredients/${id}`);
      if (res.ok) {
        const json = await res.json();
        if (json.success) {
          setSelectedDetail(json.ingredient);
        }
      }
    } catch (e) {
      console.error(e);
    } finally {
      setDetailLoading(false);
    }
  };

  // Instant Submit
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const isEditing = Boolean(editingIngredient);
    const trimmedName = formData.name.trim();
    const trimmedCode = formData.code.trim().toUpperCase();
    const targetStoreId = Number(
      formData.storeId ||
      (selectedStoreId !== 'ALL' ? selectedStoreId : '') ||
      staffStores[0]?.id ||
      0
    );

    // Check duplicate code within the same store
    const duplicateCode = ingredients.find(
      (ing) =>
        ing.storeId === targetStoreId &&
        ing.code.toUpperCase() === trimmedCode &&
        (!isEditing || ing.id !== editingIngredient!.id)
    );
    if (duplicateCode) {
      setFormError(`รหัสวัตถุดิบ "${trimmedCode}" มีอยู่ในร้านค้านี้แล้ว (${duplicateCode.name}) กรุณาใช้รหัสอื่น`);
      return;
    }

    // Check duplicate name within the same store (different stores can have the same ingredient)
    const duplicateName = ingredients.find(
      (ing) =>
        ing.storeId === targetStoreId &&
        ing.name.trim().toLowerCase() === trimmedName.toLowerCase() &&
        (!isEditing || ing.id !== editingIngredient!.id)
    );
    if (duplicateName) {
      setFormError(`ชื่อวัตถุดิบ "${trimmedName}" มีอยู่ในร้านค้านี้แล้ว (รหัส: ${duplicateName.code}) ไม่สามารถเพิ่มซ้ำในร้านเดียวกันได้`);
      return;
    }

    setSubmitting(true);

    try {
      const url = isEditing ? `/api/ingredients/${editingIngredient!.id}` : '/api/ingredients';
      const method = isEditing ? 'PUT' : 'POST';

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(formData),
      });

      const json = await res.json();

      if (!res.ok || !json.success) {
        throw new Error(json.message || 'บันทึกข้อมูลไม่สำเร็จ');
      }

      const returned: IngredientItem = json.ingredient;

      if (isEditing) {
        setIngredients((prev) =>
          prev.map((item) => (item.id === returned.id ? returned : item))
        );
      } else {
        setIngredients((prev) => [returned, ...prev]);
      }

      setModalOpen(false);
      setHighlightId(returned.id);
      setTimeout(() => setHighlightId(null), 2500);
      mutate();
      globalMutate('/api/notifications');

      await showSuccessAlert(
        isEditing ? 'อัปเดตข้อมูลสำเร็จ' : 'เพิ่มวัตถุดิบสำเร็จ',
        isEditing ? `อัปเดตข้อมูลวัตถุดิบ "${returned.name}" เรียบร้อยแล้ว` : `เพิ่มวัตถุดิบใหม่ "${returned.name}" เรียบร้อยแล้ว`
      );
    } catch (err: any) {
      setFormError(err.message || 'เกิดข้อผิดพลาดในการบันทึก');
    } finally {
      setSubmitting(false);
    }
  };

  // Toggle Ingredient Status directly (Matching admin/users)
  const handleToggleStatus = async (ing: IngredientItem) => {
    const nextStatus = ing.status === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    const actionThai = nextStatus === 'ACTIVE' ? 'เปิดใช้งาน' : 'ระงับการใช้งาน';

    try {
      const res = await fetch(`/api/ingredients/${ing.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status: nextStatus }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        throw new Error(data.message || 'เปลี่ยนสถานะไม่สำเร็จ');
      }

      showToast(`เปลี่ยนสถานะ "${ing.name}" เป็น ${actionThai} เรียบร้อยแล้ว`);
      setHighlightId(ing.id);
      setTimeout(() => setHighlightId(null), 2500);

      setIngredients((prev) =>
        prev.map((item) => (item.id === ing.id ? { ...item, status: nextStatus } : item))
      );
      mutate();
    } catch (err: any) {
      await showErrorAlert('เกิดข้อผิดพลาดในการเปลี่ยนสถานะ', err.message || 'ไม่สามารถเปลี่ยนสถานะได้');
    }
  };

  // Delete / Inactive
  const handleDelete = async (id: number, name: string) => {
    const isConfirmed = await confirmDeleteAlert({
      itemName: name,
    });
    if (!isConfirmed) return;

    try {
      const res = await fetch(`/api/ingredients/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        await showErrorAlert('ไม่สามารถลบวัตถุดิบได้', json.message);
        return;
      }

      if (json.message.includes('ระงับการใช้งาน')) {
        setIngredients((prev) =>
          prev.map((i) => (i.id === id ? { ...i, status: 'INACTIVE' } : i))
        );
        await showSuccessAlert('ลบข้อมูลสำเร็จ', `ระงับการใช้งานวัตถุดิบ "${name}" เรียบร้อยแล้ว`);
      } else {
        setIngredients((prev) => prev.filter((i) => i.id !== id));
        await showSuccessAlert('ลบข้อมูลสำเร็จ', `ลบวัตถุดิบ "${name}" ออกจากระบบเรียบร้อยแล้ว`);
      }
      mutate();
      globalMutate('/api/notifications');
    } catch (error: any) {
      await showErrorAlert('เกิดข้อผิดพลาดในการลบ', error.message);
    }
  };

  // Metrics
  const totalCount = storeIngredients.length;
  let activeCount = 0;
  let inactiveCount = 0;
  let totalValue = 0;

  storeIngredients.forEach((ing) => {
    let s = Number(ing.currentStock);
    if (!isCentral) {
      const b = selectedStoreBalancesMap.get(ing.id);
      s = b ? Number(b.expectedStock) : 0;
    }
    const cost = Number(ing.costPerUnit || 0);
    totalValue += s * cost;

    if (ing.status === 'ACTIVE') {
      activeCount++;
    } else {
      inactiveCount++;
    }
  });

  return (
    <div className="space-y-6">
        {/* Action Header */}
        <div className="flex items-center justify-between gap-3">
          <p className="text-xs text-slate-500 hidden sm:block">
            ติดตามสต็อกคงเหลือ สต็อกขั้นต่ำ (Min Stock) ต้นทุน และมูลค่ารวมในคลัง
          </p>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              onClick={() => loadIngredients(true)}
              disabled={refreshing}
              className="p-2.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
              title="รีเฟรชข้อมูลล่าสุด"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรช</span>
            </button>

            {isAdmin && (
              <>
                <button
                  type="button"
                  onClick={() => openQuickStockIn(null, selectedStoreId !== 'ALL' ? selectedStoreId : undefined)}
                  className="px-4 py-2.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 font-bold text-xs flex items-center gap-2 shadow-2xs transition-all cursor-pointer"
                  title="บันทึกรับเข้าสต็อก"
                >
                  <ArrowDownToLine className="w-4 h-4 text-emerald-600" />
                  <span>รับเข้าสต็อก</span>
                </button>

                <button
                  onClick={openAddModal}
                  className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-emerald-700/20 cursor-pointer transition-all"
                >
                  <Plus className="w-4 h-4" />
                  <span>+ เพิ่มวัตถุดิบใหม่</span>
                </button>
              </>
            )}
          </div>
        </div>

        {/* Store Selection Box (Searchable 1-Box Dropdown) */}
        <div className="flex items-center gap-2">
          <SearchableSelect
            icon="store"
            prefixLabel="เลือกร้านค้า:"
            searchPlaceholder="ค้นหาร้านค้า..."
            value={selectedStoreId}
            onChange={(val) => setSelectedStoreId(val)}
            options={staffStores.map((st) => ({
              value: String(st.id),
              label: `สต็อกร้าน: ${st.name}`,
              count: ingredients.filter((i) => i.storeId === st.id).length,
            }))}
            className="w-full sm:w-80"
          />
        </div>

        {/* Store Context Banner */}
        {currentSelectedStore && (
          <div className="p-3 bg-emerald-50/70 rounded-2xl border border-emerald-200/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 text-xs text-slate-700 font-normal animate-in fade-in">
            <div className="flex items-center gap-1.5">
              <span>
                กำลังดูสต็อกหน้าร้าน: <span className="font-medium text-emerald-800">{currentSelectedStore.name}</span> <span className="text-slate-500 font-normal">(@{currentSelectedStore.username})</span> —{' '}
                คำนวณจากสูตร: <code className="bg-emerald-100/70 px-1.5 py-0.5 rounded font-mono font-normal text-emerald-800">ยอดยกมา + รับเข้า (ซื้อมา) - ตัดขาย POS</code>
              </span>
            </div>
            {isAdmin && (
              <button
                type="button"
                onClick={() => openQuickStockIn(null, String(currentSelectedStore.id))}
                className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-medium text-xs shadow-2xs flex items-center gap-1.5 shrink-0 cursor-pointer transition-all self-end sm:self-auto"
              >
                <ArrowDownToLine className="w-3.5 h-3.5" />
                <span>+ บันทึกรับเข้า (ซื้อมาให้ร้านนี้)</span>
              </button>
            )}
          </div>
        )}

        {/* Staff Read-only Banner */}
        {!isAdmin && currentUser && (
          <div className="p-4 rounded-2xl bg-sky-50 border border-sky-200 text-sky-900 text-xs font-semibold flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <span className="w-2.5 h-2.5 rounded-full bg-sky-500 animate-pulse" />
              <span>โหมดพนักงานขาย (Staff): คุณมีสิทธิ์ตรวจสอบสต็อกคงเหลือเท่านั้น ไม่สามารถเพิ่ม แก้ไข หรือลบวัตถุดิบได้</span>
            </div>
            <span className="text-[11px] font-bold uppercase px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 border border-sky-300">
              Read-Only
            </span>
          </div>
        )}

        {/* 4 Summary Stat Cards (Matching table status & clean layout) */}
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
          {/* Total Items */}
          <div
            onClick={() => setSelectedStatus('ALL')}
            className={`bg-white p-4 rounded-3xl border shadow-2xs cursor-pointer transition-all ${
              selectedStatus === 'ALL'
                ? 'border-slate-800 ring-2 ring-slate-800/10'
                : 'border-slate-200 hover:border-slate-300'
            }`}
          >
            <div className="text-[11px] font-bold text-slate-400 uppercase tracking-wider">วัตถุดิบทั้งหมด</div>
            <div className="text-2xl font-black text-slate-800 mt-1">
              {totalCount} <span className="text-xs font-semibold text-slate-500">รายการ</span>
            </div>
          </div>

          {/* Active Items */}
          <div
            onClick={() => setSelectedStatus('ACTIVE')}
            className={`bg-white p-4 rounded-3xl border shadow-2xs cursor-pointer transition-all ${
              selectedStatus === 'ACTIVE'
                ? 'border-emerald-600 ring-2 ring-emerald-600/10'
                : 'border-slate-200 hover:border-emerald-300'
            }`}
          >
            <div className="text-[11px] font-bold text-emerald-600 uppercase tracking-wider">พร้อมใช้งาน</div>
            <div className="text-2xl font-black text-emerald-700 mt-1">
              {activeCount} <span className="text-xs font-semibold text-slate-500">รายการ</span>
            </div>
          </div>

          {/* Inactive Items */}
          <div
            onClick={() => setSelectedStatus('INACTIVE')}
            className={`bg-white p-4 rounded-3xl border shadow-2xs cursor-pointer transition-all ${
              selectedStatus === 'INACTIVE'
                ? 'border-red-600 ring-2 ring-red-600/10'
                : 'border-slate-200 hover:border-red-300'
            }`}
          >
            <div className="text-[11px] font-bold text-red-600 uppercase tracking-wider">ระงับใช้งาน</div>
            <div className="text-2xl font-black text-red-600 mt-1">
              {inactiveCount} <span className="text-xs font-semibold text-slate-500">รายการ</span>
            </div>
          </div>

          {/* Store Total Value */}
          <div className="bg-white p-4 rounded-3xl border border-slate-200 shadow-2xs col-span-2 sm:col-span-2 lg:col-span-1">
            <div className="text-[11px] font-bold text-blue-600 uppercase tracking-wider">
              มูลค่าสต็อกร้าน: {currentSelectedStore?.name || ''}
            </div>
            <div className="text-2xl font-black text-blue-700 mt-1">
              ฿{totalValue.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </div>
          </div>
        </div>

        {/* Search & Filter Controls */}
        <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
          {/* Search Input */}
          <div className="relative w-full md:w-96">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="ค้นหารหัส หรือชื่อวัตถุดิบ เช่น ผงไมโล, แก้ว..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-slate-50/50"
            />
          </div>

          {/* Filters */}
          <div className="flex flex-wrap items-center gap-2 w-full md:w-auto">
            {/* Store Searchable Dropdown Filter */}
            <SearchableSelect
              icon="store"
              searchPlaceholder="ค้นหาร้านค้า..."
              value={selectedStoreId}
              onChange={(val) => setSelectedStoreId(val)}
              options={staffStores.map((st) => ({
                value: String(st.id),
                label: `ร้าน: ${st.name}`,
                count: ingredients.filter((i) => i.storeId === st.id).length,
              }))}
              className="flex-1 md:w-56"
            />

            {/* Category Searchable Dropdown Filter */}
            <SearchableSelect
              icon="category"
              defaultValue="ALL"
              searchPlaceholder="ค้นหาหมวดหมู่วัตถุดิบ..."
              value={selectedCategory}
              onChange={(val) => setSelectedCategory(val)}
              options={[
                { value: 'ALL', label: 'ทุกหมวดหมู่', count: categories.length },
                ...categories.map((cat) => ({
                  value: cat,
                  label: cat,
                  count: storeIngredients.filter((i) => i.category === cat).length,
                })),
              ]}
              className="flex-1 md:w-52"
            />

            {/* Status Filter (Matching table status & admin/products) */}
            <select
              value={selectedStatus}
              onChange={(e) => setSelectedStatus(e.target.value)}
              className="px-3 py-2 text-xs rounded-xl border border-slate-200 bg-slate-50/50 text-slate-700 font-medium focus:outline-none cursor-pointer flex-1 md:flex-initial"
            >
              <option value="ALL">ทุกสถานะ</option>
              <option value="ACTIVE">🟢 พร้อมใช้งาน (Active)</option>
              <option value="INACTIVE">🔴 ระงับใช้งาน (Inactive)</option>
            </select>
          </div>
        </div>

        {/* Ingredients Table */}
        <div className="bg-white rounded-3xl border border-slate-200 shadow-2xs overflow-hidden">
          {initialLoading ? (
            <div className="py-20 flex flex-col items-center justify-center gap-2">
              <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
              <span className="text-xs text-slate-400">กำลังโหลดรายการคลังวัตถุดิบ...</span>
            </div>
          ) : filteredIngredients.length === 0 ? (
            currentSelectedStore ? (
              <div className="py-16 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <Store className="w-6 h-6" />
                </div>
                <span className="font-bold text-sm text-slate-700">ยังไม่มีรายการวัตถุดิบในร้าน &ldquo;{currentSelectedStore.name}&rdquo;</span>
                <p className="text-slate-400 max-w-md">
                  ร้านค้านี้ยังไม่มีการรับเข้าหรือบันทึกสต็อกวัตถุดิบ สามารถกดรับเข้าสต็อกเพื่อนำวัตถุดิบเข้าร้านได้ทันที
                </p>
                {isAdmin && (
                  <button
                    onClick={() => openQuickStockIn(null, String(currentSelectedStore.id))}
                    className="mt-2 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
                  >
                    <ArrowDownToLine className="w-4 h-4" />
                    <span>+ บันทึกรับเข้าสต็อกให้ร้านนี้</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="py-20 text-center text-slate-400 text-xs flex flex-col items-center gap-2">
                <Layers className="w-10 h-10 text-slate-300" />
                <span>ไม่พบข้อมูลวัตถุดิบตรงกับเงื่อนไขการค้นหา</span>
                <button
                  onClick={openAddModal}
                  className="mt-2 text-emerald-600 font-bold underline cursor-pointer"
                >
                  + เพิ่มวัตถุดิบใหม่ตัวแรก
                </button>
              </div>
            )
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  {isCentral ? (
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-900 font-bold text-xs">
                      <th className="py-3 px-3 text-center w-12 text-slate-900 font-bold">#</th>
                      <th className="py-3 px-3.5">รหัสวัตถุดิบ</th>
                      <th className="py-3 px-3.5">ชื่อวัตถุดิบ</th>
                      <th className="py-3 px-3.5">หมวดหมู่</th>
                      <th className="py-3 px-3.5 text-right">คงเหลือ</th>
                      <th className="py-3 px-3.5 text-right">ต้นทุน/หน่วย</th>
                      <th className="py-3 px-3.5 text-right">มูลค่ารวม</th>
                      <th className="py-3 px-3.5 text-center">สถานะ</th>
                      <th className="py-3 px-3.5 text-center">ใช้ในเมนู</th>
                      <th className="py-3 px-3.5 text-center">จัดการ</th>
                    </tr>
                  ) : (
                    <tr className="bg-slate-50/80 border-b border-slate-200 text-slate-900 font-bold text-xs">
                      <th className="py-3 px-3 text-center w-12 text-slate-900 font-bold">#</th>
                      <th className="py-3 px-3.5">รหัส/ชื่อวัตถุดิบ</th>
                      <th className="py-3 px-3.5">หมวดหมู่</th>
                      <th className="py-3 px-3 text-right">ยอดยกมา</th>
                      <th className="py-3 px-3 text-right">จำนวนที่เพิ่ม (+)</th>
                      <th className="py-3 px-3 text-right">ขาย POS (-)</th>
                      <th className="py-3 px-3.5 text-right">คงเหลือ</th>
                      <th className="py-3 px-3.5 text-right">ต้นทุน/หน่วย</th>
                      <th className="py-3 px-3.5 text-right">มูลค่าในร้าน</th>
                      <th className="py-3 px-3.5 text-center">สถานะ</th>
                      <th className="py-3 px-3.5 text-center">จัดการ</th>
                    </tr>
                  )}
                </thead>
                <tbody className="divide-y divide-slate-100 font-medium">
                  {paginatedIngredients.map((ing, idx) => {
                    const rowNumber = (currentPage - 1) * pageSize + idx + 1;
                    const isHighlighted = highlightId === ing.id;
                    const b = selectedStoreBalancesMap.get(ing.id);
                    const stock = isCentral ? Number(ing.currentStock) : (b ? Number(b.expectedStock) : 0);
                    const min = Number(ing.minStock);
                    const cost = Number(ing.costPerUnit || 0);
                    const totalIngValue = stock * cost;

                    const isOutOfStock = stock <= 0;
                    const isLowStock = !isOutOfStock && stock <= min;

                    return (
                      <tr
                        key={ing.id}
                        className={`transition-colors duration-500 ${
                          isHighlighted
                            ? 'bg-emerald-50 ring-2 ring-emerald-500/50'
                            : 'hover:bg-slate-50/70'
                        }`}
                      >
                        {isCentral ? (
                          <>
                            {/* Sequence Row Number */}
                            <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                              {rowNumber}
                            </td>

                            {/* Code */}
                            <td className="py-3 px-3.5 font-mono font-bold text-slate-700 text-xs">
                              {ing.code}
                            </td>

                            {/* Name */}
                            <td className="py-3 px-3.5">
                              <div className="font-normal text-slate-700 text-xs">{ing.name}</div>
                              <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-1.5">
                                <span>หน่วย: {ing.unit}</span>
                                {ing.store ? (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] bg-amber-50 text-amber-700 border border-amber-200">
                                    เฉพาะร้าน: {ing.store.name}
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] bg-slate-100 text-slate-600">
                                    ส่วนกลาง
                                  </span>
                                )}
                              </div>
                            </td>

                            {/* Category */}
                            <td className="py-3 px-3.5">
                              <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                                {ing.category}
                              </span>
                            </td>

                            {/* Current Stock (Black Font across all statuses) */}
                            <td className="py-3 px-3.5 text-right font-bold text-xs">
                              <span className="text-black font-bold font-mono text-xs">
                                {stock.toLocaleString()}
                              </span>{' '}
                              <span className="text-[11px] font-normal text-slate-500 ml-0.5">{ing.unit}</span>
                            </td>

                            {/* Cost Per Unit */}
                            <td className="py-3 px-3.5 text-right font-mono text-slate-700 text-xs font-medium">
                              ฿{cost.toFixed(2)}/{ing.unit}
                            </td>

                            {/* Total Value */}
                            <td className="py-3 px-3.5 text-right font-mono font-normal text-slate-700 text-xs tabular-nums">
                              ฿{totalIngValue.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>

                            {/* Status (Clickable Toggle Matching admin/users) */}
                            <td className="py-3 px-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(ing)}
                                title="คลิกเพื่อสลับสถานะการใช้งาน"
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                                  ing.status === 'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                }`}
                              >
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    ing.status === 'ACTIVE' ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'
                                  }`}
                                />
                                <span>{ing.status === 'ACTIVE' ? 'พร้อมใช้งาน' : 'ระงับใช้งาน'}</span>
                              </button>
                            </td>

                            {/* Used in Recipes */}
                            <td className="py-3 px-3.5 text-center">
                              <button
                                onClick={() => viewIngredientDetails(ing.id)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 transition-all cursor-pointer shadow-2xs"
                                title="ดูเมนูที่ใช้วัตถุดิบนี้"
                              >
                                <ChefHat className="w-3.5 h-3.5 text-emerald-600" />
                                <span>{ing._count?.recipeItems || 0} เมนู</span>
                              </button>
                            </td>

                            {/* Actions */}
                            <td className="py-3 px-3.5 text-center">
                              {isAdmin ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  {/* Stock-in quick modal */}
                                  <button
                                    type="button"
                                    onClick={() => openQuickStockIn(ing)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[11px] border border-emerald-200 transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                                    title="รับเข้าสต็อก"
                                  >
                                    <ArrowDownToLine className="w-3 h-3" />
                                    <span>รับเข้า</span>
                                  </button>

                                  <button
                                    onClick={() => openEditModal(ing)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                                    title="แก้ไขวัตถุดิบ"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    onClick={() => handleDelete(ing.id, ing.name)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                                    title="ลบหรือระงับวัตถุดิบ"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <span className="text-[11px] text-slate-400 font-semibold bg-slate-100 px-2.5 py-1 rounded-full">
                                  ดูเท่านั้น
                                </span>
                              )}
                            </td>
                          </>
                        ) : (
                          <>
                            {/* Sequence Row Number */}
                            <td className="py-3 px-3 text-center text-slate-400 font-mono text-[11px] font-bold">
                              {rowNumber}
                            </td>

                            {/* Store Mode: Name & Code */}
                            <td className="py-3 px-3.5">
                              <div className="font-normal text-slate-700 text-xs">{ing.name}</div>
                              <div className="text-[11px] font-mono text-slate-400 mt-0.5 flex items-center gap-1.5">
                                <span>{ing.code}</span>
                                <span className="inline-flex items-center px-1.5 py-0.2 rounded text-[10px] bg-amber-50 text-amber-700 border border-amber-200">
                                  ร้าน: {(ing.store || currentSelectedStore || staffStores[0])?.name || 'หน้าร้าน'}
                                </span>
                              </div>
                            </td>

                            {/* Category */}
                            <td className="py-3 px-3.5">
                              <span className="inline-block px-2.5 py-1 rounded-full text-[11px] font-semibold bg-slate-100 text-slate-700">
                                {ing.category}
                              </span>
                            </td>

                            {/* Opening */}
                            <td className="py-3 px-3 text-right font-mono text-slate-600 text-xs">
                              {(b ? Number(b.openingQuantity) : 0).toLocaleString()} <span className="text-[11px] text-slate-400">{ing.unit}</span>
                            </td>

                            {/* Inbound */}
                            <td className="py-3 px-3 text-right font-mono text-xs text-emerald-700 font-bold">
                              {(b && Number(b.inboundQuantity) > 0) ? `+${Number(b.inboundQuantity).toLocaleString()}` : '0'} <span className="text-[11px] text-slate-400">{ing.unit}</span>
                            </td>

                            {/* Sales */}
                            <td className="py-3 px-3 text-right font-mono text-xs text-red-700 font-bold">
                              {(b && Number(b.salesQuantity) > 0) ? `-${Number(b.salesQuantity).toLocaleString()}` : '0'} <span className="text-[11px] text-slate-400">{ing.unit}</span>
                            </td>

                            {/* Expected In-Store Stock (Black Font across all statuses) */}
                            <td className="py-3 px-3.5 text-right bg-slate-50/60 font-bold text-xs font-mono">
                              <span className="text-black font-bold font-mono text-xs">
                                {stock.toLocaleString()}
                              </span>{' '}
                              <span className="text-[11px] font-normal text-slate-500 ml-0.5">{ing.unit}</span>
                            </td>

                            {/* Cost */}
                            <td className="py-3 px-3.5 text-right font-mono text-slate-700 text-xs font-medium">
                              ฿{cost.toFixed(2)}
                            </td>

                            {/* Total Value */}
                            <td className="py-3 px-3.5 text-right font-mono font-normal text-slate-700 text-xs tabular-nums">
                              ฿{totalIngValue.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                            </td>

                            {/* Status (Clickable Toggle Matching admin/users) */}
                            <td className="py-3 px-3.5 text-center">
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(ing)}
                                title="คลิกเพื่อสลับสถานะการใช้งาน"
                                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-bold border transition-all cursor-pointer ${
                                  ing.status === 'ACTIVE'
                                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100'
                                    : 'bg-red-50 text-red-700 border-red-200 hover:bg-red-100'
                                }`}
                              >
                                <span
                                  className={`w-2 h-2 rounded-full ${
                                    ing.status === 'ACTIVE' ? 'bg-emerald-500 animate-pulse' : 'bg-red-500'
                                  }`}
                                />
                                <span>{ing.status === 'ACTIVE' ? 'พร้อมใช้งาน' : 'ระงับใช้งาน'}</span>
                              </button>
                            </td>

                            {/* Actions in Store Mode: Quick stock-in, Edit, Delete */}
                            <td className="py-3 px-3.5 text-center">
                              {isAdmin ? (
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => openQuickStockIn(ing, selectedStoreId)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 font-bold text-[11px] border border-emerald-200 transition-colors flex items-center gap-1 shadow-2xs cursor-pointer"
                                    title="รับเข้าสต็อก"
                                  >
                                    <ArrowDownToLine className="w-3 h-3" />
                                    <span>รับเข้า</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => openEditModal(ing)}
                                    className="p-1.5 rounded-lg text-slate-500 hover:text-emerald-700 hover:bg-emerald-50 transition-colors cursor-pointer"
                                    title="แก้ไขข้อมูล (ชื่อ/หน่วย/รหัส)"
                                  >
                                    <Edit2 className="w-3.5 h-3.5" />
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => handleDelete(ing.id, ing.name)}
                                    className="p-1.5 rounded-lg text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                                    title="ลบวัตถุดิบ"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <button
                                  type="button"
                                  onClick={() => openQuickStockIn(ing, selectedStoreId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 transition-colors cursor-pointer shadow-2xs"
                                  title="บันทึกรับเข้า"
                                >
                                  <ArrowDownToLine className="w-3.5 h-3.5 text-emerald-700" />
                                  <span>+ รับเข้า</span>
                                </button>
                              )}
                            </td>
                          </>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>

              {/* Pagination (10 items per page) */}
              <Pagination
                currentPage={currentPage}
                totalItems={filteredIngredients.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
              />
            </div>
          )}
        </div>

      {/* Add / Edit Ingredient Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                  <Layers className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    {editingIngredient ? 'แก้ไขข้อมูลวัตถุดิบ' : 'เพิ่มวัตถุดิบใหม่'}
                  </h3>
                  <p className="text-[11px] text-slate-400">กรอกข้อมูลพื้นฐานของวัตถุดิบ</p>
                </div>
              </div>
              <button
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Error Message */}
            {formError && (
              <div className="mt-3 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 flex-shrink-0 text-red-500" />
                <span>{formError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              {/* Row 1: Name with Suggestions */}
              <div className="relative">
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  ชื่อวัตถุดิบ <span className="text-red-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) => {
                    setFormData({ ...formData, name: e.target.value });
                    setShowNameMenu(true);
                  }}
                  onFocus={() => setShowNameMenu(true)}
                  onBlur={() => setTimeout(() => setShowNameMenu(false), 250)}
                  placeholder="เช่น ผงไมโลพรีเมียม, แก้ว 22oz"
                  className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white placeholder:text-slate-400"
                />
                {showNameMenu && formData.name.trim() && (() => {
                  const q = formData.name.trim().toLowerCase();
                  const filtered = ingredients.filter((ing) =>
                    ing.name.toLowerCase().includes(q)
                  );
                  // ถ้าพิมพ์คำใหม่ที่ไม่มีข้อมูลในระบบ ไม่ต้องแสดงกล่อง
                  if (filtered.length === 0) return null;
                  return (
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-44 overflow-y-auto py-1 divide-y divide-slate-100">
                      {filtered.slice(0, 8).map((ing) => (
                        <button
                          key={ing.id}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setFormData((prev) => ({
                              ...prev,
                              name: ing.name,
                              category: prev.category || ing.category || '',
                              unit: prev.unit || ing.unit || '',
                              costPerUnit: prev.costPerUnit || String(ing.costPerUnit || '0'),
                            }));
                            setShowNameMenu(false);
                          }}
                          className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition-colors flex items-center justify-between cursor-pointer"
                        >
                          <div>
                            <span className="font-medium text-slate-800">{ing.name}</span>
                            <span className="text-[11px] text-slate-400 ml-1.5 font-mono">({ing.code})</span>
                          </div>
                          <span className="text-[10px] text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                            {ing.category} · {ing.unit}
                          </span>
                        </button>
                      ))}
                    </div>
                  );
                })()}
              </div>

              {/* Row 2: Category & Unit */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Category */}
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    หมวดหมู่วัตถุดิบ
                  </label>
                  <input
                    type="text"
                    value={formData.category}
                    onChange={(e) => {
                      setFormData({ ...formData, category: e.target.value });
                      setShowCategoryMenu(true);
                    }}
                    onFocus={() => setShowCategoryMenu(true)}
                    onBlur={() => setTimeout(() => setShowCategoryMenu(false), 250)}
                    placeholder="พิมพ์หรือเลือกหมวดหมู่..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white font-medium text-slate-800 placeholder:text-slate-400"
                  />
                  {showCategoryMenu && (() => {
                    const filtered = allAvailableCategories.filter((c) =>
                      !formData.category || c.toLowerCase().includes(formData.category.toLowerCase().trim())
                    );
                    // ถ้าพิมพ์คำใหม่ที่ไม่มีข้อมูลในระบบ ไม่ต้องแสดงกล่อง
                    if (filtered.length === 0) return null;
                    return (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-44 overflow-y-auto py-1 divide-y divide-slate-100">
                        {filtered.map((c) => (
                          <button
                            key={c}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setFormData({ ...formData, category: c });
                              setShowCategoryMenu(false);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition-colors flex items-center justify-between cursor-pointer"
                          >
                            <span className="font-medium">{c}</span>
                            {formData.category === c && <span className="text-xs text-emerald-600 font-bold">✓</span>}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>

                {/* Unit */}
                <div className="relative">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    หน่วยนับ <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.unit}
                    onChange={(e) => {
                      setFormData({ ...formData, unit: e.target.value });
                      setShowUnitMenu(true);
                    }}
                    onFocus={() => setShowUnitMenu(true)}
                    onBlur={() => setTimeout(() => setShowUnitMenu(false), 250)}
                    placeholder="พิมพ์หรือเลือกหน่วยนับ..."
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white font-medium text-slate-800 placeholder:text-slate-400"
                  />
                  {showUnitMenu && (() => {
                    const filtered = allAvailableUnits.filter((u) =>
                      !formData.unit || u.toLowerCase().includes(formData.unit.toLowerCase().trim())
                    );
                    // ถ้าพิมพ์คำใหม่ที่ไม่มีข้อมูลในระบบ ไม่ต้องแสดงกล่อง
                    if (filtered.length === 0) return null;
                    return (
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-slate-200 rounded-lg shadow-xl z-50 max-h-44 overflow-y-auto py-1 divide-y divide-slate-100">
                        {filtered.map((u) => (
                          <button
                            key={u}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setFormData({ ...formData, unit: u });
                              setShowUnitMenu(false);
                            }}
                            className="w-full text-left px-3 py-1.5 text-xs text-slate-700 hover:bg-emerald-50 hover:text-emerald-800 transition-colors flex items-center justify-between cursor-pointer"
                          >
                            <span>{u}</span>
                            {formData.unit === u && <span className="text-xs text-emerald-600 font-bold">✓</span>}
                          </button>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Row 3: Code & Cost */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {/* Code */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    รหัสวัตถุดิบ <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.code}
                    onChange={(e) => setFormData({ ...formData, code: e.target.value })}
                    placeholder="เช่น ING-MILO001"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono uppercase focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white placeholder:text-slate-400"
                  />
                </div>

                {/* Cost Per Unit */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    ต้นทุน/หน่วย (฿)
                  </label>
                  <input
                    type="number"
                    step="0.001"
                    min="0"
                    value={formData.costPerUnit}
                    onChange={(e) => setFormData({ ...formData, costPerUnit: e.target.value })}
                    placeholder="0.00"
                    className="w-full px-3 py-2 text-xs rounded-lg border border-slate-300 font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white placeholder:text-slate-400"
                  />
                </div>
              </div>

              {/* Row 4: Store Owner & Status side-by-side */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    เลือกร้านค้า <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={String(formData.storeId || staffStores[0]?.id || '')}
                    onChange={(e) => setFormData({ ...formData, storeId: e.target.value })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white cursor-pointer font-medium"
                  >
                    {staffStores.map((st) => (
                      <option key={st.id} value={st.id}>
                        🏪 {st.name} (@{st.username})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    สถานะการใช้งาน
                  </label>
                  <select
                    value={formData.status}
                    onChange={(e) => setFormData({ ...formData, status: e.target.value as any })}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white cursor-pointer font-medium"
                  >
                    <option value="ACTIVE">พร้อมใช้งาน (Active)</option>
                    <option value="INACTIVE">ระงับการใช้งาน (Inactive)</option>
                  </select>
                </div>
              </div>

              {/* Submit Buttons */}
              <div className="pt-3 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer transition-colors"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 disabled:opacity-60 cursor-pointer transition-colors"
                >
                  {submitting ? 'กำลังบันทึก...' : 'บันทึกวัตถุดิบ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ingredient Usage Detail Modal */}
      {selectedDetail && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-md w-full p-6 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <ChefHat className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    เมนูสินค้าที่ใช้วัตถุดิบนี้
                  </h3>
                  <p className="text-xs text-slate-500">
                    วัตถุดิบ: <strong className="text-emerald-700">{selectedDetail.name}</strong> ({selectedDetail.code})
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSelectedDetail(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-2">
              {selectedDetail.recipeItems?.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-400">
                  ยังไม่มีสินค้าใดใช้วัตถุดิบนี้ในเมนู
                </div>
              ) : (
                <div className="divide-y divide-slate-100 border border-slate-100 rounded-2xl overflow-hidden">
                  {selectedDetail.recipeItems?.map((ri: any) => (
                    <div key={ri.id} className="p-3 flex items-center justify-between text-xs bg-slate-50/50">
                      <div>
                        <div className="font-bold text-slate-800">{ri.recipe?.product?.name}</div>
                        <div className="text-[11px] text-slate-400 font-mono">{ri.recipe?.product?.code}</div>
                      </div>
                      <div className="font-black text-slate-700">
                        {ri.quantity} <span className="font-normal text-slate-500">{ri.unit}</span> / แก้ว
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-slate-100 mt-4 flex items-center justify-end">
              <button
                onClick={() => setSelectedDetail(null)}
                className="px-4 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Stock-In Modal (Multi-item batch purchase for any/all ingredients) */}
      {stockInModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-900/60 backdrop-blur-xs animate-in fade-in duration-200">
          <div className="bg-white rounded-3xl p-4 sm:p-6 w-full max-w-4xl shadow-2xl border border-slate-100 flex flex-col max-h-[92vh] h-[92vh] overflow-hidden">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center font-bold shadow-xs">
                  <ArrowDownToLine className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base sm:text-lg font-bold text-slate-800 flex items-center gap-2">
                    <span>บันทึกรับสินค้าเข้าสต็อก (ซื้อเข้า)</span>
                    <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200">
                      หน้าร้าน
                    </span>
                  </h3>
                  <p className="text-xs text-slate-500">
                    บันทึกการซื้อวัตถุดิบเข้าร้านโดยตรง สามารถเพิ่มได้หลายรายการในบิลเดียว
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStockInModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message */}
            {stockInError && (
              <div className="mt-3 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 shrink-0">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{stockInError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleQuickStockInSubmit} className="mt-3 flex flex-col flex-1 min-h-0 overflow-hidden">
              {/* Top Settings: Store, PO Number & Supplier */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-2xl bg-slate-50 border border-slate-200/80 shrink-0 mb-3">
                {/* Store Selection */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center gap-1">
                    <Store className="w-3.5 h-3.5 text-emerald-600" />
                    <span>ร้านค้าที่รับเข้า</span>
                    <span className="text-red-500">*</span>
                  </label>
                  <select
                    value={String(stockInStoreId || staffStores[0]?.id || '')}
                    onChange={(e) => setStockInStoreId(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white cursor-pointer font-medium"
                  >
                    {staffStores.map((st) => {
                      const count = ingredients.filter((i) => i.storeId === st.id).length;
                      return (
                        <option key={st.id} value={st.id}>
                          🏪 {st.name} ({count} รายการ)
                        </option>
                      );
                    })}
                  </select>
                </div>

                {/* PO Number */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    <span>เลขที่ใบสั่งซื้อ / PO</span>
                    <span className="text-red-500 ml-0.5">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={stockInInvoice}
                    onChange={(e) => setStockInInvoice(e.target.value)}
                    placeholder="PO-20261114-xxxx"
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 font-mono font-bold bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>

                {/* Supplier */}
                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    แหล่งซื้อ / ผู้จัดจำหน่าย
                  </label>
                  <input
                    type="text"
                    value={stockInSupplier}
                    onChange={(e) => setStockInSupplier(e.target.value)}
                    placeholder="เช่น แม็คโคร (Makro)"
                    className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                  />
                </div>
              </div>

              {/* Store Ingredients Info Banner */}
              {currentStockInStore && (
                <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-2xl bg-emerald-50/80 border border-emerald-200 text-xs shrink-0 mb-3">
                  <div className="flex items-center gap-2 text-emerald-950 font-bold">
                    <Store className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>ร้านที่รับเข้า: <span className="underline decoration-emerald-500">{currentStockInStore.name}</span></span>
                    <span className="text-[11px] font-semibold text-emerald-700 bg-white px-2 py-0.5 rounded-lg border border-emerald-300 ml-1">
                      มีวัตถุดิบในร้านนี้ {currentStockInStoreIngredients.length} รายการ
                    </span>
                  </div>
                  {currentStockInStoreIngredients.length === 0 ? (
                    <span className="text-[11px] text-amber-800 font-semibold bg-amber-100/90 px-2.5 py-0.5 rounded-lg border border-amber-300">
                      ⚠️ ร้านนี้ยังไม่มีรายการวัตถุดิบ สามารถพิมพ์ชื่อใหม่ หรือเลือกจากแม่แบบด้านล่างได้ทันที
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500 hidden sm:inline">
                      แสดงและตัดสต็อกเฉพาะวัตถุดิบของร้านนี้เป็นอันดับแรก
                    </span>
                  )}
                </div>
              )}

              {/* Items List Section Header & Quick Add Buttons */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2 shrink-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-bold text-slate-800">
                    รายการวัตถุดิบ ({stockInItems.length} รายการ)
                  </span>
                  {(() => {
                    const validCount = stockInItems.filter((it) => (parseFloat(it.quantity) || 0) > 0 && it.ingredientId).length;
                    return validCount > 0 ? (
                      <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800">
                        ระบุจำนวนแล้ว {validCount} รายการ
                      </span>
                    ) : null;
                  })()}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={addStockInRow}
                    className="px-2.5 py-1 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-800 font-bold text-xs flex items-center gap-1 cursor-pointer border border-emerald-200 transition-colors"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มแถว</span>
                  </button>

                  <button
                    type="button"
                    onClick={addAllIngredientsToStockIn}
                    disabled={currentStockInStoreIngredients.length === 0}
                    className="px-2.5 py-1 rounded-xl bg-sky-50 hover:bg-sky-100 disabled:opacity-50 disabled:cursor-not-allowed text-sky-800 font-bold text-xs flex items-center gap-1 cursor-pointer border border-sky-200 transition-colors"
                    title={
                      currentStockInStoreIngredients.length === 0
                        ? `ร้านนี้ยังไม่มีวัตถุดิบในระบบ`
                        : `ดึงวัตถุดิบทั้งหมดของร้าน ${currentStockInStore?.name || ''} ลงในรายการ`
                    }
                  >
                    <Layers className="w-3.5 h-3.5" />
                    <span>+ ดึงวัตถุดิบในร้าน ({currentStockInStoreIngredients.length})</span>
                  </button>
                </div>
              </div>

              {/* Table Column Headers (Desktop) */}
              <div className="hidden sm:grid grid-cols-12 gap-2 px-3 py-1.5 text-[11px] font-bold text-slate-500 bg-slate-100 rounded-xl shrink-0 mb-1.5">
                <div className="col-span-1 text-center">#</div>
                <div className="col-span-6">วัตถุดิบ (เลือกจากระบบ หรือพิมพ์เองได้)</div>
                <div className="col-span-2 text-right">จำนวนที่เพิ่ม (ซื้อเข้า)</div>
                <div className="col-span-1 text-right">ต้นทุน/หน่วย (฿)</div>
                <div className="col-span-1 text-right">รวม (฿)</div>
                <div className="col-span-1 text-center">ลบ</div>
              </div>

              {/* Scrollable Items Container */}
              <div className="flex-1 min-h-0 overflow-y-auto pr-2 space-y-2.5 [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400">
                {stockInItems.map((item, idx) => {
                  const selectedIng = currentStockInStoreIngredients.find(
                    (i) => (item.ingredientId && String(i.id) === item.ingredientId) ||
                           (item.customName && i.name.trim().toLowerCase() === item.customName.trim().toLowerCase())
                  );
                  const displayName = typeof item.customName === 'string'
                    ? item.customName
                    : (selectedIng ? selectedIng.name : '');
                  const currentBalance = selectedIng ? getStoreBalanceForItem(selectedIng.id, stockInStoreId) : 0;
                  const qtyNum = parseFloat(item.quantity) || 0;
                  const costNum = parseFloat(item.costPerUnit) || 0;
                  const lineTotal = qtyNum * costNum;
                  const newBalance = currentBalance + qtyNum;

                  return (
                    <div
                      key={idx}
                      className={`p-2.5 sm:p-3 rounded-2xl bg-white border border-slate-200 hover:border-emerald-300 transition-all text-xs shadow-2xs space-y-2 relative ${
                        activeStockInSearchIdx === idx ? 'z-50 ring-2 ring-emerald-500/30' : 'z-0'
                      }`}
                    >
                      <div className="flex flex-col sm:grid sm:grid-cols-12 gap-2 sm:items-center">
                        {/* Number Index */}
                        <div className="hidden sm:flex col-span-1 justify-center">
                          <span className="w-6 h-6 rounded-lg bg-slate-100 text-slate-600 font-mono font-bold text-xs flex items-center justify-center">
                            {idx + 1}
                          </span>
                        </div>

                        {/* Searchable / Writeable Ingredient Combobox */}
                        <div className="col-span-6 relative" data-stock-in-combobox={idx}>
                          <div className="relative flex items-center">
                            <input
                              type="text"
                              value={displayName}
                              title={displayName}
                              onChange={(e) => {
                                const val = e.target.value;
                                const exactMatch = currentStockInStoreIngredients.find(
                                  (ing) =>
                                    ing.name.trim().toLowerCase() === val.trim().toLowerCase() ||
                                    ing.code.trim().toLowerCase() === val.trim().toLowerCase()
                                );
                                if (exactMatch) {
                                  setStockInItems((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      ingredientId: String(exactMatch.id),
                                      customName: exactMatch.name,
                                      unit: exactMatch.unit || next[idx].unit || 'ชิ้น',
                                      costPerUnit: String(exactMatch.costPerUnit || '0'),
                                    };
                                    return next;
                                  });
                                } else {
                                  setStockInItems((prev) => {
                                    const next = [...prev];
                                    next[idx] = {
                                      ...next[idx],
                                      ingredientId: '',
                                      customName: val,
                                      unit: next[idx].unit || 'ชิ้น',
                                    };
                                    return next;
                                  });
                                }
                                setActiveStockInSearchIdx(idx);
                              }}
                              onFocus={() => setActiveStockInSearchIdx(idx)}
                              placeholder={
                                currentStockInStoreIngredients.length === 0
                                  ? "ร้านนี้ยังไม่มีวัตถุดิบ (พิมพ์ชื่อเพื่อเพิ่มใหม่)..."
                                  : `พิมพ์ค้นหา หรือคลิกเลือกวัตถุดิบในร้าน (${currentStockInStoreIngredients.length} รายการ)...`
                              }
                              className="w-full pl-8 pr-14 py-1.5 text-xs rounded-xl border border-slate-300 font-bold text-slate-800 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                            />

                            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                              {item.customName && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setStockInItems((prev) => {
                                      const next = [...prev];
                                      next[idx] = { ...next[idx], ingredientId: '', customName: '', unit: '', costPerUnit: '' };
                                      return next;
                                    });
                                  }}
                                  className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                                  title="ล้างข้อมูล"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setActiveStockInSearchIdx(activeStockInSearchIdx === idx ? null : idx)}
                                className="text-slate-400 hover:text-slate-600 p-0.5 rounded cursor-pointer"
                                title="แสดงรายการวัตถุดิบในร้าน"
                              >
                                <ChevronDown className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Status Indicator: Only show tag when creating new custom ingredient */}
                          {!selectedIng && item.customName && item.customName.trim() ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-blue-700 bg-blue-50 px-2 py-0.5 rounded-md border border-blue-200">
                                <Sparkles className="w-3 h-3 text-blue-600" />
                                <span>วัตถุดิบใหม่: &ldquo;{item.customName.trim()}&rdquo;</span>
                              </span>
                              <select
                                value={item.unit || 'ชิ้น'}
                                onChange={(e) => updateStockInItem(idx, 'unit', e.target.value)}
                                className="text-[10px] font-bold bg-white border border-slate-300 rounded px-1.5 py-0.5 text-slate-700 focus:outline-none"
                              >
                                {PRESET_UNITS.map((u) => (
                                  <option key={u} value={u}>หน่วย: {u}</option>
                                ))}
                              </select>
                            </div>
                          ) : null}

                          {/* Duplicate notice if this ingredient is selected in an earlier row */}
                          {(() => {
                            const earlierIdx = stockInItems.findIndex(
                              (other, oIdx) =>
                                oIdx < idx &&
                                ((other.ingredientId && item.ingredientId && other.ingredientId === item.ingredientId) ||
                                 (other.customName && item.customName && other.customName.trim().toLowerCase() === item.customName.trim().toLowerCase()))
                            );
                            if (earlierIdx !== -1 && (item.ingredientId || item.customName?.trim())) {
                              return (
                                <div className="flex items-center gap-1 mt-1 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-md border border-amber-300">
                                  <AlertCircle className="w-3 h-3 text-amber-600 shrink-0" />
                                  <span>มีในรายการแล้ว (แถวที่ {earlierIdx + 1})</span>
                                </div>
                              );
                            }
                            return null;
                          })()}

                          {/* Dropdown Suggestions Popover (STRICTLY ONLY this store's ingredients) */}
                          {activeStockInSearchIdx === idx && (() => {
                            const hasExactIdMatch = Boolean(item.ingredientId && selectedIng && item.customName === selectedIng.name);
                            const searchKeyword = hasExactIdMatch ? '' : (item.customName || '').trim().toLowerCase();
                            const filtered = currentStockInStoreIngredients.filter(
                              (ing) =>
                                !searchKeyword ||
                                ing.name.toLowerCase().includes(searchKeyword) ||
                                ing.code.toLowerCase().includes(searchKeyword) ||
                                (ing.category && ing.category.toLowerCase().includes(searchKeyword))
                            );
                            const isExactExisting = currentStockInStoreIngredients.some(
                              (ing) => ing.name.trim().toLowerCase() === searchKeyword
                            );

                            return (
                              <div className="absolute top-full left-0 w-[420px] sm:w-[500px] max-w-[90vw] mt-1 bg-white rounded-2xl shadow-2xl border border-slate-200 z-[99] max-h-64 sm:max-h-72 overflow-y-auto divide-y divide-slate-100 ring-4 ring-black/5">
                                {/* Option to use typed text as new ingredient */}
                                {searchKeyword && !isExactExisting && (
                                  <div
                                    onClick={() => {
                                      setStockInItems((prev) => {
                                        const next = [...prev];
                                        next[idx] = {
                                          ...next[idx],
                                          ingredientId: '',
                                          customName: item.customName!.trim(),
                                          unit: next[idx].unit || 'ชิ้น',
                                        };
                                        return next;
                                      });
                                      setActiveStockInSearchIdx(null);
                                    }}
                                    className="p-2.5 bg-emerald-50/90 hover:bg-emerald-100 transition-colors flex items-center justify-between gap-2 cursor-pointer border-b border-emerald-200"
                                  >
                                    <div>
                                      <div className="font-bold text-xs text-emerald-900 flex items-center gap-1">
                                        <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                                        <span>+ เพิ่มเป็นวัตถุดิบใหม่:</span>
                                        <span className="underline decoration-emerald-500 font-black">"{item.customName}"</span>
                                      </div>
                                      <div className="text-[10px] text-emerald-700 mt-0.5">
                                        จะบันทึกเป็นวัตถุดิบใหม่เข้าคลังร้าน {currentStockInStore?.name || ''} อัตโนมัติเมื่อกดบันทึก
                                      </div>
                                    </div>
                                    <span className="text-[10px] font-bold bg-emerald-600 text-white px-2.5 py-1 rounded-lg shrink-0 shadow-2xs">
                                      + ใช้ชื่อนี้
                                    </span>
                                  </div>
                                )}

                                {/* Header */}
                                <div className="px-3 py-1.5 bg-slate-50 text-[10px] font-bold text-slate-700 flex items-center justify-between">
                                  <span className="flex items-center gap-1">
                                    <Store className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>วัตถุดิบในร้าน {currentStockInStore?.name || ''} ({filtered.length} รายการ)</span>
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setActiveStockInSearchIdx(null)}
                                    className="text-slate-400 hover:text-slate-600 font-bold"
                                  >
                                    ปิด ✕
                                  </button>
                                </div>

                                {/* Ingredients List */}
                                {filtered.length === 0 ? (
                                  <div className="p-4 text-center text-xs text-slate-500">
                                    {currentStockInStoreIngredients.length === 0 ? (
                                      <div>
                                        <p className="font-bold text-slate-700">ร้านนี้ยังไม่มีรายการวัตถุดิบในระบบ</p>
                                        <p className="text-[11px] text-slate-400 mt-1">
                                          พิมพ์ชื่อวัตถุดิบที่ต้องการ แล้วคลิก &ldquo;+ ใช้ชื่อนี้&rdquo; ด้านบนเพื่อเพิ่มวัตถุดิบใหม่เข้าร้านนี้
                                        </p>
                                      </div>
                                    ) : (
                                      <div>
                                        <p className="text-slate-500">ไม่พบวัตถุดิบในร้าน {currentStockInStore?.name} ที่ตรงกับ &ldquo;{item.customName}&rdquo;</p>
                                        <p className="text-[11px] text-emerald-700 font-bold mt-1">
                                          คลิก &ldquo;+ ใช้ชื่อนี้&rdquo; ด้านบนเพื่อเพิ่มเป็นวัตถุดิบใหม่เข้าร้านนี้
                                        </p>
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  filtered.map((ing) => {
                                    const storeStock = getStoreBalanceForItem(ing.id, stockInStoreId);
                                    const isSelected = String(ing.id) === item.ingredientId;
                                    const existingInOtherRow = stockInItems.some(
                                      (other, otherIdx) =>
                                        otherIdx !== idx &&
                                        ((other.ingredientId && other.ingredientId === String(ing.id)) ||
                                         (other.customName && other.customName.trim().toLowerCase() === ing.name.trim().toLowerCase()))
                                    );
                                    return (
                                      <div
                                        key={ing.id}
                                        onClick={() => {
                                          updateStockInItem(idx, 'ingredientId', String(ing.id));
                                          updateStockInItem(idx, 'customName', ing.name);
                                          updateStockInItem(idx, 'unit', ing.unit);
                                          updateStockInItem(idx, 'costPerUnit', String(ing.costPerUnit || '0'));
                                          setActiveStockInSearchIdx(null);
                                        }}
                                        className={`p-2.5 hover:bg-slate-50 transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                                          isSelected ? 'bg-emerald-50/70' : ''
                                        }`}
                                      >
                                        <div className="flex-1 min-w-0">
                                          <div className="font-bold text-xs sm:text-sm text-slate-900 break-words whitespace-normal leading-snug">
                                            {ing.name}
                                            {isSelected && (
                                              <span className="text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1.5 py-0.5 rounded-full ml-2">
                                                ✓ เลือกอยู่
                                              </span>
                                            )}
                                            {existingInOtherRow && (
                                              <span className="text-[10px] text-amber-700 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded font-bold shrink-0 ml-1.5">
                                                มีในรายการแล้ว
                                              </span>
                                            )}
                                          </div>
                                          <div className="flex flex-wrap items-center gap-1.5 mt-1 text-[11px] text-slate-500">
                                            {ing.category && (
                                              <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-medium border border-emerald-200/60 text-[10px]">
                                                {ing.category}
                                              </span>
                                            )}
                                            <span className="text-slate-500 text-[10px]">
                                              ต้นทุน ฿{Number(ing.costPerUnit || 0).toFixed(2)} / {ing.unit}
                                            </span>
                                          </div>
                                        </div>
                                        <div className="text-right shrink-0 pt-0.5">
                                          <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                            ในร้าน: {storeStock.toLocaleString()} {ing.unit}
                                          </span>
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            );
                          })()}
                        </div>

                        {/* Quantity with clean suffix box so unit never touches 0 */}
                        <div className="col-span-2">
                          <div className="flex items-center rounded-xl border-2 border-emerald-300 bg-white overflow-hidden focus-within:ring-2 focus-within:ring-emerald-500/20 focus-within:border-emerald-600">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.quantity}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                  updateStockInItem(idx, 'quantity', val);
                                }
                              }}
                              placeholder="0"
                              className="w-full pl-2.5 pr-1.5 py-1.5 text-xs text-right font-mono font-bold text-slate-800 bg-transparent focus:outline-none"
                            />
                            <span className="px-2 text-[10px] font-bold text-slate-500 shrink-0 bg-slate-50 border-l border-slate-200 py-1.5 min-w-[34px] text-center select-none">
                              {item.unit || selectedIng?.unit || 'หน่วย'}
                            </span>
                          </div>
                        </div>

                        {/* Cost per unit */}
                        <div className="col-span-1">
                          <div className="relative">
                            <input
                              type="text"
                              inputMode="decimal"
                              value={item.costPerUnit}
                              onChange={(e) => {
                                const val = e.target.value;
                                if (val === '' || /^\d*\.?\d*$/.test(val)) {
                                  updateStockInItem(idx, 'costPerUnit', val);
                                }
                              }}
                              placeholder={selectedIng ? String(selectedIng.costPerUnit || '0') : '0'}
                              className="w-full px-2.5 py-1.5 pr-6 text-xs text-right font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 bg-white"
                            />
                            <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[10px] font-bold text-slate-400 pointer-events-none">
                              ฿
                            </span>
                          </div>
                        </div>

                        {/* Row Subtotal */}
                        <div className="col-span-1 text-right font-mono font-bold text-slate-700">
                          {lineTotal > 0 ? `฿${lineTotal.toLocaleString(undefined, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}` : '-'}
                        </div>

                        {/* Remove Row Button */}
                        <div className="col-span-1 text-center">
                          <button
                            type="button"
                            onClick={() => removeStockInRow(idx)}
                            className="p-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                            title="ลบแถวนี้"
                          >
                            <Trash2 className="w-4 h-4 mx-auto" />
                          </button>
                        </div>
                      </div>

                      {/* Stock Summary Strip for this Item: แสดงจำนวนที่เพิ่ม และคงเหลือ */}
                      {selectedIng ? (
                        <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 bg-slate-50/80 -mx-2.5 -mb-2.5 sm:-mx-3 sm:-mb-3 px-3 py-1.5 rounded-b-2xl text-[11px]">
                          <div className="flex items-center gap-1.5 text-slate-500">
                            <span>หมวด: <span className="font-semibold text-slate-700">{selectedIng.category || 'ทั่วไป'}</span></span>
                            <span>•</span>
                            <span>ยอดคงเหลือเดิม:</span>
                            <span className="font-mono font-bold text-slate-800">
                              {currentBalance.toLocaleString()} {selectedIng.unit}
                            </span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                              <span>จำนวนที่เพิ่ม:</span>
                              <span className="font-mono text-xs">+{qtyNum > 0 ? qtyNum.toLocaleString() : '0'}</span>
                              <span>{selectedIng.unit}</span>
                            </span>

                            <span className="text-slate-300 font-bold">➔</span>

                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold bg-emerald-600 text-white shadow-2xs">
                              <span>คงเหลือ:</span>
                              <span className="font-mono text-xs font-black">{newBalance.toLocaleString()}</span>
                              <span className="text-emerald-100">{selectedIng.unit}</span>
                            </span>
                          </div>
                        </div>
                      ) : (item.customName && item.customName.trim()) ? (
                        <div className="pt-2 border-t border-emerald-100 flex flex-wrap items-center justify-between gap-2 bg-emerald-50/50 -mx-2.5 -mb-2.5 sm:-mx-3 sm:-mb-3 px-3 py-1.5 rounded-b-2xl text-[11px]">
                          <div className="flex items-center gap-1.5 text-emerald-800">
                            <Sparkles className="w-3.5 h-3.5 text-emerald-600" />
                            <span className="font-bold">วัตถุดิบใหม่:</span>
                            <span className="font-semibold">{item.customName}</span>
                            <span>•</span>
                            <span>ยอดยกมา: <strong className="font-mono">0</strong> {item.unit || 'ชิ้น'}</span>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
                              <span>รับเข้าใหม่:</span>
                              <span className="font-mono text-xs">+{qtyNum > 0 ? qtyNum.toLocaleString() : '0'}</span>
                              <span>{item.unit || 'ชิ้น'}</span>
                            </span>

                            <span className="text-emerald-300 font-bold">➔</span>

                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md font-bold bg-emerald-600 text-white shadow-2xs">
                              <span>คงเหลือในร้าน:</span>
                              <span className="font-mono text-xs font-black">{qtyNum.toLocaleString()}</span>
                              <span className="text-emerald-100">{item.unit || 'ชิ้น'}</span>
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>

              {/* Note input */}
              <div className="mt-2 shrink-0">
                <input
                  type="text"
                  value={stockInNote}
                  onChange={(e) => setStockInNote(e.target.value)}
                  placeholder="หมายเหตุเพิ่มเติม (ถ้ามี) เช่น สาขาแม็คโคร, บิลเงินสด..."
                  className="w-full px-3 py-1.5 text-xs rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                />
              </div>

              {/* Bottom Summary Bar & Actions */}
              {(() => {
                const validRows = stockInItems.filter((it) => (parseFloat(it.quantity) || 0) > 0 && it.ingredientId);
                const totalAddedUnits = validRows.reduce((acc, it) => acc + (parseFloat(it.quantity) || 0), 0);
                const grandTotal = stockInItems.reduce((acc, it) => {
                  const q = parseFloat(it.quantity) || 0;
                  const c = parseFloat(it.costPerUnit) || 0;
                  return acc + (q * c);
                }, 0);
                const targetStore = staffStores.find((s) => String(s.id) === String(stockInStoreId));

                return (
                  <div className="pt-3 border-t border-slate-100 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shrink-0 mt-2">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <div className="px-2.5 py-1 rounded-xl bg-slate-100 text-slate-700 font-bold">
                        รวม: <span className="text-emerald-700 font-mono text-sm">{validRows.length}</span> รายการ
                      </div>
                      <div className="px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold">
                        จำนวนที่เพิ่มทั้งหมด: <span className="text-emerald-700 font-mono text-sm">+{totalAddedUnits.toLocaleString()}</span> หน่วย
                      </div>
                      <div className="px-2.5 py-1 rounded-xl bg-emerald-100/80 border border-emerald-300 text-emerald-950 font-bold">
                        ยอดรวม: <span className="font-mono text-sm text-emerald-800">฿{grandTotal.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>
                      </div>
                      {targetStore && (
                        <div className="hidden md:inline-flex text-[11px] text-slate-500">
                          เข้า: <span className="font-bold text-slate-700 ml-1">{targetStore.name}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center gap-2 w-full sm:w-auto justify-end">
                      <button
                        type="button"
                        onClick={() => setStockInModalOpen(false)}
                        className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 font-bold text-xs cursor-pointer"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="submit"
                        disabled={stockInSubmitting || validRows.length === 0}
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs shadow-md shadow-emerald-700/20 cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                      >
                        <ArrowDownToLine className="w-4 h-4" />
                        <span>
                          {stockInSubmitting
                            ? 'กำลังบันทึก...'
                            : `บันทึกรับเข้า (${validRows.length} รายการ)`}
                        </span>
                      </button>
                    </div>
                  </div>
                );
              })()}
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
