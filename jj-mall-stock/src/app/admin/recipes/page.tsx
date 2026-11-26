'use client';

import React, { useEffect, useState, useMemo, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import useSWR, { useSWRConfig } from 'swr';
import { useAuth } from '@/context/auth-context';
import { confirmDeleteAlert, showSuccessAlert, showErrorAlert } from '@/lib/sweetalert';
import Pagination from '@/components/Pagination';
import SearchableSelect from '@/components/ui/searchable-select';
import {
  ChefHat,
  Search,
  Plus,
  Edit2,
  Trash2,
  Coffee,
  Layers,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  AlertCircle,
  X,
  RefreshCw,
  ArrowRight,
  ArrowLeft,
  TrendingUp,
  Calculator,
  DollarSign,
  PackageCheck,
  Check,
  Sparkles,
  ChevronDown,
  Info,
  Store,
  Warehouse,
} from 'lucide-react';

interface RecipeItemDetail {
  id: number;
  ingredientId: number;
  quantity: number;
  unit: string;
  ingredient: {
    id: number;
    code: string;
    name: string;
    unit: string;
    currentStock: number;
    costPerUnit: number;
    category?: string;
  };
}

interface RecipeData {
  id: number;
  productId: number;
  description: string | null;
  product: {
    id: number;
    code: string;
    name: string;
    category: string;
    unit: string;
    price: number;
    cost: number | null;
    storeId?: number | null;
    store?: {
      id: number;
      name: string;
      username: string;
    } | null;
  };
  items: RecipeItemDetail[];
  totalBOMCost: number;
  margin: number;
  marginPercent: number;
  maxCupsAvailable: number;
  limitingIngredient: {
    name: string;
    code: string;
    currentStock: number;
    qtyPerCup: number;
    unit: string;
  } | null;
}

function RecipesContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const paramProductId = searchParams.get('productId');
  const paramAction = searchParams.get('action');
  const returnUrl = searchParams.get('returnUrl');
  const autoOpenedRef = useRef(false);

  const handleCloseModal = () => {
    setModalOpen(false);
    if (paramProductId || returnUrl) {
      router.push(returnUrl || '/admin/products');
    }
  };

  const { user: currentUser, isAdmin } = useAuth();
  const { mutate: globalMutate } = useSWRConfig();
  const [recipes, setRecipes] = useState<RecipeData[]>([]);
  const [selectedStoreId, setSelectedStoreId] = useState<string>('ALL');

  // SWR: Always fetch all recipes across all stores to keep store counts accurate and stable
  const { data: swrData, isLoading, isValidating, mutate } = useSWR('/api/recipes', {
    revalidateOnFocus: true,
    dedupingInterval: 2000,
  });

  const staffStores: any[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.staffStores) ? swrData.staffStores : [];
  }, [swrData]);

  useEffect(() => {
    if (!selectedStoreId) {
      setSelectedStoreId('ALL');
    }
  }, [selectedStoreId]);

  useEffect(() => {
    if (swrData?.success && Array.isArray(swrData.recipes)) {
      setRecipes(swrData.recipes);
    }
  }, [swrData]);

  const productsWithoutRecipe: any[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.productsWithoutRecipe) ? swrData.productsWithoutRecipe : [];
  }, [swrData]);
  const allProductsList: any[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.allProducts) ? swrData.allProducts : [];
  }, [swrData]);
  const allIngredients: any[] = useMemo(() => {
    return swrData?.success && Array.isArray(swrData.ingredients) ? swrData.ingredients : [];
  }, [swrData]);

  const initialLoading = isLoading && recipes.length === 0;
  const refreshing = isValidating;
  const [search, setSearch] = useState('');

  // Highlight updated or newly added recipe
  const [highlightId, setHighlightId] = useState<number | null>(null);

  // Modal State for Add / Edit
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRecipe, setEditingRecipe] = useState<RecipeData | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [modalStoreFilter, setModalStoreFilter] = useState<string>('ALL');

  // Form State
  const [selectedProductId, setSelectedProductId] = useState<string>('');
  const [description, setDescription] = useState('');
  const [updateProductCost, setUpdateProductCost] = useState(true);
  const [recipeFormItems, setRecipeFormItems] = useState<
    Array<{ ingredientId: string; customName?: string; quantity: string; unit: string }>
  >([
    { ingredientId: '', customName: '', quantity: '', unit: '' },
  ]);

  // Derived selected product info for header/card
  const currentSelectedProduct = useMemo(() => {
    if (editingRecipe) return editingRecipe.product;
    if (!selectedProductId) return null;
    const foundInWithout = productsWithoutRecipe.find((p) => p.id?.toString() === selectedProductId);
    if (foundInWithout) return foundInWithout;
    const foundInAll = allProductsList.find((p) => p.id?.toString() === selectedProductId);
    if (foundInAll) return foundInAll;
    const foundInRecipes = recipes.find((r) => r.productId?.toString() === selectedProductId);
    if (foundInRecipes) return foundInRecipes.product;
    return null;
  }, [editingRecipe, selectedProductId, productsWithoutRecipe, allProductsList, recipes]);

  const modalFilteredProducts = useMemo(() => {
    return productsWithoutRecipe.filter((p) => {
      if (!modalStoreFilter || modalStoreFilter === 'ALL') return true;
      return String(p.storeId) === String(modalStoreFilter);
    });
  }, [productsWithoutRecipe, modalStoreFilter]);

  // Strictly filter available ingredients to ONLY the store of the selected product
  const modalAvailableIngredients = useMemo(() => {
    const prodStoreId = currentSelectedProduct?.storeId ?? null;
    if (prodStoreId) {
      return allIngredients.filter((ing: any) => Number(ing.storeId) === Number(prodStoreId));
    }
    if (modalStoreFilter && modalStoreFilter !== 'ALL') {
      return allIngredients.filter((ing: any) => Number(ing.storeId) === Number(modalStoreFilter));
    }
    return allIngredients;
  }, [allIngredients, currentSelectedProduct, modalStoreFilter]);

  const currentActiveStoreId = useMemo(() => {
    if (modalOpen && currentSelectedProduct?.storeId) {
      return Number(currentSelectedProduct.storeId);
    }
    if (selectedStoreId && selectedStoreId !== 'ALL') {
      return Number(selectedStoreId);
    }
    return Number(currentSelectedProduct?.storeId || staffStores[0]?.id || 0);
  }, [modalOpen, selectedStoreId, currentSelectedProduct, staffStores]);

  const activeStoreName = useMemo(() => {
    if (!currentActiveStoreId) return null;
    return staffStores.find((s) => s.id === currentActiveStoreId)?.name || currentSelectedProduct?.store?.name || null;
  }, [currentActiveStoreId, staffStores, currentSelectedProduct]);

  const storeBalancesMap = useMemo(() => {
    const map = new Map<number, number>();
    if (!currentActiveStoreId || !swrData?.storeBalances) return map;
    const list = swrData.storeBalances[currentActiveStoreId] || [];
    list.forEach((b: any) => map.set(Number(b.ingredientId), Number(b.expectedStock || 0)));
    return map;
  }, [currentActiveStoreId, swrData]);

  const getEffectiveStock = (ing: any) => {
    if (!ing) return 0;
    const numId = Number(ing.id);
    return storeBalancesMap.get(numId) ?? 0;
  };


  // Recipe Modal Scrolling, Highlighting & Active Combobox Index
  const tableContainerRef = React.useRef<HTMLDivElement>(null);
  const [highlightRowIdx, setHighlightRowIdx] = useState<number | null>(null);
  const [activeRecipeSearchIdx, setActiveRecipeSearchIdx] = useState<number | null>(null);
  const [dropdownDirection, setDropdownDirection] = useState<'down' | 'up'>('down');

  const updateSearchDirection = (idx: number, el?: HTMLElement | null) => {
    const target = el || (typeof document !== 'undefined' ? document.getElementById('recipe-ing-input-' + idx) : null);
    if (target) {
      const rect = target.getBoundingClientRect();
      const modalEl = document.getElementById('recipe-modal-dialog');
      const modalBottom = modalEl ? modalEl.getBoundingClientRect().bottom : window.innerHeight;
      const spaceBelowInModal = modalBottom - rect.bottom;
      // If space below inside modal dialog is less than 320px, flip upwards (Drop-up) so it's never cut off
      if (spaceBelowInModal < 320 && rect.top > 220) {
        setDropdownDirection('up');
      } else {
        setDropdownDirection('down');
      }
    } else {
      setDropdownDirection(idx > 0 ? 'up' : 'down');
    }
  };

  const openSearchForIdx = (idx: number, el?: HTMLElement | null) => {
    updateSearchDirection(idx, el);
    setActiveRecipeSearchIdx(idx);
  };

  // Simulation Tool Modal
  const [simRecipe, setSimRecipe] = useState<RecipeData | null>(null);
  const [simCups, setSimCups] = useState<number>(10);

  // System categories extracted from all active ingredients + defaults
  const systemCategories = useMemo(() => {
    const set = new Set<string>([
      'ผงเครื่องดื่ม / ชา / กาแฟ',
      'นมและครีม',
      'ไซรัปและน้ำเชื่อม',
      'ท็อปปิ้งและไข่มุก',
      'บรรจุภัณฑ์และแก้ว',
      'ผลไม้และเบเกอรี่',
      'อุปกรณ์และอื่นๆ',
      'ทั่วไป',
    ]);
    allIngredients.forEach((ing: any) => {
      if (ing?.category && typeof ing.category === 'string' && ing.category.trim()) {
        set.add(ing.category.trim());
      }
    });
    return Array.from(set);
  }, [allIngredients]);

  // System units extracted from all active ingredients + presets
  const systemUnits = useMemo(() => {
    const set = new Set<string>([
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
      'ฟอง',
    ]);
    allIngredients.forEach((ing: any) => {
      if (ing?.unit && typeof ing.unit === 'string' && ing.unit.trim()) {
        set.add(ing.unit.trim());
      }
    });
    return Array.from(set);
  }, [allIngredients]);

  // Quick Add Ingredient Modal State (Add ingredient for store directly without leaving recipe modal)
  const [isQuickAddIngOpen, setIsQuickAddIngOpen] = useState(false);
  const [quickAddStoreId, setQuickAddStoreId] = useState<number | null>(null);
  const [quickAddRowIdx, setQuickAddRowIdx] = useState<number | null>(null);
  const [quickAddName, setQuickAddName] = useState('');
  const [quickAddCode, setQuickAddCode] = useState('');
  const [quickAddCategory, setQuickAddCategory] = useState('');
  const [quickAddUnit, setQuickAddUnit] = useState('');
  const [quickAddCost, setQuickAddCost] = useState('');
  const [showNameSuggestions, setShowNameSuggestions] = useState(false);
  const [showCategorySuggestions, setShowCategorySuggestions] = useState(false);
  const [showUnitSuggestions, setShowUnitSuggestions] = useState(false);
  const [quickAddSubmitting, setQuickAddSubmitting] = useState(false);
  const [quickAddError, setQuickAddError] = useState<string | null>(null);

  // Unique system ingredients template for Quick Add autocomplete
  const systemIngredientTemplates = useMemo(() => {
    const map = new Map<string, any>();
    allIngredients.forEach((ing: any) => {
      if (ing?.name && ing.name.trim()) {
        const key = ing.name.trim().toLowerCase();
        if (!map.has(key)) {
          map.set(key, ing);
        }
      }
    });
    return Array.from(map.values());
  }, [allIngredients]);

  const filteredNameSuggestions = useMemo(() => {
    const q = quickAddName.trim().toLowerCase();
    if (!q) return []; // ยังไม่ต้องแสดงกล่อง ให้ผู้ใช้พิมพ์เองก่อน พอพิมพ์แล้วกล่องจะแสดงเอง
    return systemIngredientTemplates.filter(
      (ing: any) =>
        ing.name.toLowerCase().includes(q) ||
        (ing.code && ing.code.toLowerCase().includes(q)) ||
        (ing.category && ing.category.toLowerCase().includes(q))
    ).slice(0, 20);
  }, [systemIngredientTemplates, quickAddName]);

  const filteredCategories = useMemo(() => {
    const q = quickAddCategory.trim().toLowerCase();
    if (!q) return []; // ยังไม่ต้องแสดงกล่อง ให้ผู้ใช้พิมพ์เองก่อน
    return systemCategories.filter((c) => c.toLowerCase().includes(q));
  }, [systemCategories, quickAddCategory]);

  const filteredUnits = useMemo(() => {
    const q = quickAddUnit.trim().toLowerCase();
    if (!q) return []; // ยังไม่ต้องแสดงกล่อง ให้ผู้ใช้พิมพ์เองก่อน
    return systemUnits.filter((u) => u.toLowerCase().includes(q));
  }, [systemUnits, quickAddUnit]);

  const openQuickAddIngredientModal = (storeId?: number | null, defaultName: string = '', rowIdx: number | null = null) => {
    const targetStore = storeId || (currentSelectedProduct?.storeId ? Number(currentSelectedProduct.storeId) : Number(modalStoreFilter !== 'ALL' ? modalStoreFilter : (staffStores[0]?.id || 1)));
    setQuickAddStoreId(targetStore);
    setQuickAddRowIdx(rowIdx);
    setQuickAddName(defaultName);
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    setQuickAddCode(`ING-${randSuffix}`);
    setQuickAddCategory('');
    setQuickAddUnit('');
    setQuickAddCost('');
    setShowNameSuggestions(false);
    setShowCategorySuggestions(false);
    setShowUnitSuggestions(false);
    setQuickAddError(null);
    setIsQuickAddIngOpen(true);
  };

  const handleQuickAddIngredientSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quickAddName.trim() || !quickAddCode.trim() || !quickAddUnit.trim()) {
      setQuickAddError('กรุณากรอกชื่อวัตถุดิบ รหัสวัตถุดิบ และหน่วยนับ');
      return;
    }
    if (!quickAddStoreId) {
      setQuickAddError('กรุณาระบุร้านค้า');
      return;
    }

    setQuickAddSubmitting(true);
    setQuickAddError(null);

    try {
      const res = await fetch('/api/ingredients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: quickAddCode.trim().toUpperCase(),
          name: quickAddName.trim(),
          category: quickAddCategory.trim() || 'ทั่วไป',
          unit: quickAddUnit.trim(),
          costPerUnit: parseFloat(quickAddCost) || 0,
          currentStock: 0,
          minStock: 0,
          status: 'ACTIVE',
          storeId: quickAddStoreId,
        }),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'เพิ่มวัตถุดิบไม่สำเร็จ');
      }

      const newIng = json.ingredient;

      // Mutate recipe data to re-fetch all active ingredients
      await mutate();

      // If triggered from a specific row, auto-fill it!
      if (quickAddRowIdx !== null && quickAddRowIdx >= 0) {
        setRecipeFormItems((prev) => {
          const next = [...prev];
          if (next[quickAddRowIdx]) {
            next[quickAddRowIdx] = {
              ...next[quickAddRowIdx],
              ingredientId: String(newIng.id),
              customName: newIng.name,
              unit: newIng.unit,
            };
          }
          return next;
        });
      } else {
        // Auto fill the first row that lacks ingredientId
        setRecipeFormItems((prev) => {
          const emptyIdx = prev.findIndex((r) => !r.ingredientId);
          const targetIdx = emptyIdx !== -1 ? emptyIdx : 0;
          const next = [...prev];
          next[targetIdx] = {
            ...next[targetIdx],
            ingredientId: String(newIng.id),
            customName: newIng.name,
            unit: newIng.unit,
          };
          return next;
        });
      }

      setIsQuickAddIngOpen(false);
      setActiveRecipeSearchIdx(null);
      showToast(`เพิ่มวัตถุดิบ "${newIng.name}" ให้ร้านเรียบร้อยแล้ว`);
    } catch (err: any) {
      setQuickAddError(err.message || 'เกิดข้อผิดพลาดในการบันทึกวัตถุดิบ');
    } finally {
      setQuickAddSubmitting(false);
    }
  };

  // Prevent background page scroll when modal is open (removes double scrollbars)
  useEffect(() => {
    if (modalOpen || simRecipe || isQuickAddIngOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = 'unset';
    }
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, [modalOpen, simRecipe]);

  // Auto scroll row into view when search dropdown opens
  useEffect(() => {
    if (activeRecipeSearchIdx !== null) {
      updateSearchDirection(activeRecipeSearchIdx);
      const el = document.getElementById('recipe-ing-input-' + activeRecipeSearchIdx);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    }
  }, [activeRecipeSearchIdx]);

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadRecipes = async (_isBackground = false) => {
    await mutate();
  };

  // Filtered recipes (Search & Store Filter)
  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      const matchSearch =
        !q ||
        r.product.name.toLowerCase().includes(q) ||
        r.product.code.toLowerCase().includes(q) ||
        r.items.some((it) => it.ingredient.name.toLowerCase().includes(q));

      const matchStore =
        !selectedStoreId ||
        selectedStoreId === 'ALL' ||
        String(r.product.storeId) === String(selectedStoreId);

      return matchSearch && matchStore;
    });
  }, [recipes, search, selectedStoreId]);

  const [currentPage, setCurrentPage] = useState(1);
  const pageSize = 10;

  // Reset page when search or store filter changes
  useEffect(() => {
    setCurrentPage(1);
  }, [search, selectedStoreId]);

  // Paginated recipes (10 items per page)
  const paginatedRecipes = useMemo(() => {
    const start = (currentPage - 1) * pageSize;
    return filteredRecipes.slice(start, start + pageSize);
  }, [filteredRecipes, currentPage, pageSize]);

  // Open Add Modal
  const openAddModal = (defaultProdId?: number) => {
    setEditingRecipe(null);
    setSelectedProductId(defaultProdId ? defaultProdId.toString() : '');
    const targetProd = defaultProdId
      ? (productsWithoutRecipe.find((p) => p.id === defaultProdId) || allProductsList.find((p) => p.id === defaultProdId))
      : null;
    const targetStore = targetProd?.storeId
      ? String(targetProd.storeId)
      : (selectedStoreId && selectedStoreId !== 'ALL' ? selectedStoreId : 'ALL');
    setModalStoreFilter(targetStore);
    setDescription('');
    setUpdateProductCost(true);
    setRecipeFormItems([
      { ingredientId: '', customName: '', quantity: '', unit: '' },
    ]);
    setFormError(null);
    setHighlightRowIdx(null);
    setActiveRecipeSearchIdx(null);
    setModalOpen(true);
  };

  // Open Edit Modal
  const openEditModal = (r: RecipeData) => {
    setEditingRecipe(r);
    setSelectedProductId(r.productId.toString());
    const prodStore = r.product?.storeId ? String(r.product.storeId) : 'ALL';
    setModalStoreFilter(prodStore);
    setDescription(r.description || '');
    setUpdateProductCost(true);
    setRecipeFormItems(
      r.items && r.items.length > 0
        ? r.items.map((it) => ({
            ingredientId: it.ingredientId.toString(),
            customName: it.ingredient.name,
            quantity: it.quantity.toString(),
            unit: it.unit || it.ingredient.unit || '',
          }))
        : [{ ingredientId: '', customName: '', quantity: '', unit: '' }]
    );
    setFormError(null);
    setHighlightRowIdx(null);
    setActiveRecipeSearchIdx(null);
    setModalOpen(true);
  };

  // Auto-open modal if productId query parameter is present (e.g. from admin/products)
  useEffect(() => {
    if (!paramProductId || autoOpenedRef.current || !swrData?.success) return;
    const prodIdNum = Number(paramProductId);
    if (!prodIdNum) return;

    const existing = swrData.recipes?.find((r: RecipeData) => r.productId === prodIdNum);
    if (existing && paramAction !== 'new') {
      openEditModal(existing);
      autoOpenedRef.current = true;
    } else {
      openAddModal(prodIdNum);
      autoOpenedRef.current = true;
    }
  }, [swrData, paramProductId, paramAction]);

  // Dynamic Item row controls
  const addIngredientRow = () => {
    const newIdx = recipeFormItems.length;
    setActiveRecipeSearchIdx(null); // ปิดกล่องค้นหา ไม่ให้เปิดค้างหรือเปิดอัตโนมัติ
    setRecipeFormItems((prev) => [
      ...prev,
      { ingredientId: '', customName: '', quantity: '', unit: '' },
    ]);
    setHighlightRowIdx(newIdx);

    // เลื่อนหน้าจอลงมาแสดงแถววัตถุดิบล่าสุดทันที (ไม่เปิดกล่องค้นหา ให้ผู้ใช้กดเอง)
    setTimeout(() => {
      const rowEl = document.getElementById('recipe-row-tr-' + newIdx);
      if (rowEl) {
        rowEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 150);

    setTimeout(() => {
      setHighlightRowIdx(null);
    }, 2500);
  };

  const removeIngredientRow = (index: number) => {
    if (recipeFormItems.length <= 1) {
      setRecipeFormItems([{ ingredientId: '', customName: '', quantity: '', unit: '' }]);
      return;
    }
    setRecipeFormItems((prev) => prev.filter((_, i) => i !== index));
    if (activeRecipeSearchIdx === index) {
      setActiveRecipeSearchIdx(null);
    }
  };

  const updateIngredientRow = (
    index: number,
    field: 'ingredientId' | 'customName' | 'quantity' | 'unit',
    value: string
  ) => {
    const updated = [...recipeFormItems];
    updated[index] = { ...updated[index], [field]: value };

    // Auto-fill unit & customName if ingredientId changed
    if (field === 'ingredientId') {
      const selectedIng = allIngredients.find((ing) => ing.id.toString() === value);
      if (selectedIng) {
        updated[index].customName = selectedIng.name;
        updated[index].unit = selectedIng.unit;
      } else {
        updated[index].unit = '';
      }
    }
    setRecipeFormItems(updated);
  };

  // Live modal BOM cost preview
  const previewModalCost = useMemo(() => {
    return recipeFormItems.reduce((sum, item) => {
      let ing = item.ingredientId ? allIngredients.find((i) => i.id.toString() === item.ingredientId) : null;
      if (!ing && item.customName) {
        ing = allIngredients.find((i) => i.name.trim().toLowerCase() === item.customName!.trim().toLowerCase());
      }
      const costPerUnit = Number(ing?.costPerUnit || 0);
      const qty = Number(item.quantity || 0);
      return sum + qty * costPerUnit;
    }, 0);
  }, [recipeFormItems, allIngredients]);

  // Submit Recipe (Instant in-memory update)
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setSubmitting(true);

    try {
      const isEditing = Boolean(editingRecipe);
      const url = isEditing ? `/api/recipes/${editingRecipe!.id}` : '/api/recipes';
      const method = isEditing ? 'PUT' : 'POST';

      // ตรวจสอบว่าวัตถุดิบทุกแถวต้องเป็นวัตถุดิบที่มีอยู่ในระบบเท่านั้น (ห้ามสร้างใหม่หน้านี้เด็ดขาด)
      const invalidRow = recipeFormItems.find(
        (it) => (it.customName || it.quantity) && (!it.ingredientId || !allIngredients.some((ing: any) => ing.id.toString() === it.ingredientId))
      );
      if (invalidRow) {
        const errorMsg = invalidRow.customName
          ? `วัตถุดิบ "${invalidRow.customName}" ไม่มีในระบบ ไม่สามารถบันทึกได้! กรุณาเลือกวัตถุดิบที่มีในระบบเท่านั้น`
          : 'กรุณาเลือกวัตถุดิบจากระบบให้ครบถ้วน';
        setFormError(errorMsg);
        await showErrorAlert('ไม่สามารถบันทึกได้', errorMsg);
        setSubmitting(false);
        return;
      }

      const filledItems = recipeFormItems.filter(
        (it) => it.ingredientId && Number(it.quantity) > 0
      );
      if (filledItems.length === 0) {
        throw new Error('กรุณาระบุวัตถุดิบและปริมาณที่ใช้อย่างน้อย 1 รายการ');
      }

      // ตรวจสอบว่าวัตถุดิบทุกรายการต้องเป็นของร้านเดียวกันกับสินค้า
      const targetStoreId = currentSelectedProduct?.storeId;
      if (targetStoreId) {
        for (const it of filledItems) {
          const ing = allIngredients.find((i: any) => i.id.toString() === it.ingredientId);
          if (ing && ing.storeId && Number(ing.storeId) !== Number(targetStoreId)) {
            const prodStoreName = currentSelectedProduct.store?.name || staffStores.find((s) => s.id === targetStoreId)?.name || `ร้านรหัส ${targetStoreId}`;
            const ingStoreName = ing.store?.name || staffStores.find((s) => s.id === ing.storeId)?.name || `ร้านรหัส ${ing.storeId}`;
            const errorMsg = `วัตถุดิบ "${ing.name}" สังกัดร้าน "${ingStoreName}" ไม่ตรงกับสินค้าซึ่งสังกัดร้าน "${prodStoreName}" กรุณาเลือกเฉพาะวัตถุดิบของร้าน "${prodStoreName}"`;
            setFormError(errorMsg);
            await showErrorAlert('ร้านวัตถุดิบไม่ตรงกับร้านของสินค้า', errorMsg);
            setSubmitting(false);
            return;
          }
        }
      }



      const payload = {
        productId: Number(selectedProductId),
        description,
        updateProductCost,
        items: filledItems.map((it) => ({
          ingredientId: it.ingredientId ? Number(it.ingredientId) : undefined,
          name: it.customName ? it.customName.trim() : undefined,
          customName: it.customName ? it.customName.trim() : undefined,
          quantity: Number(it.quantity),
          unit: it.unit || 'กรัม',
        })),
      };

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const json = await res.json();
      if (!res.ok || !json.success) {
        throw new Error(json.message || 'บันทึกสูตรการผลิตไม่สำเร็จ');
      }

      // Re-fetch in background to refresh relationships & calculations
      await loadRecipes(true);
      globalMutate('/api/products');
      globalMutate('/api/ingredients');

      setModalOpen(false);
      setHighlightId(json.recipe.id);
      setTimeout(() => setHighlightId(null), 2500);

      await showSuccessAlert(
        isEditing ? 'อัปเดตสูตรสำเร็จ' : 'บันทึกสูตรสำเร็จ',
        isEditing ? 'อัปเดตสูตรการผลิตเรียบร้อยแล้ว' : 'สร้างสูตรการผลิตใหม่เรียบร้อยแล้ว'
      );

      if (paramProductId || returnUrl) {
        router.push(returnUrl || '/admin/products');
      }
    } catch (err: any) {
      setFormError(err.message || 'เกิดข้อผิดพลาดในการบันทึก');
    } finally {
      setSubmitting(false);
    }
  };

  // Delete Recipe
  const handleDelete = async (id: number, prodName: string) => {
    const isConfirmed = await confirmDeleteAlert({
      itemName: `สูตร ${prodName}`,
    });
    if (!isConfirmed) return;

    try {
      const res = await fetch(`/api/recipes/${id}`, { method: 'DELETE' });
      const json = await res.json();
      if (!res.ok || !json.success) {
        await showErrorAlert('ไม่สามารถลบสูตรได้', json.message);
        return;
      }

      setRecipes((prev) => prev.filter((r) => r.id !== id));
      await showSuccessAlert('ลบข้อมูลสำเร็จ', `ลบสูตรสินค้า "${prodName}" เรียบร้อยแล้ว`);
      loadRecipes(true);
      globalMutate('/api/products');
      globalMutate('/api/ingredients');
    } catch (err: any) {
      await showErrorAlert('เกิดข้อผิดพลาดในการลบ', err.message);
    }
  };

  return (
    <div className="space-y-6">
        {/* Toast */}
        {toastMessage && (
          <div className="fixed top-24 right-6 z-50 bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-xl flex items-center gap-2.5 text-xs font-semibold animate-in fade-in slide-in-from-top-4 duration-200">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 flex-shrink-0" />
            <span>{toastMessage}</span>
          </div>
        )}

        {/* Action Header */}
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            {(returnUrl || paramProductId) && (
              <Link
                href={returnUrl || '/admin/products'}
                className="px-3 py-1.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 hover:text-slate-900 transition-colors flex items-center gap-1.5 text-xs font-bold shadow-2xs"
              >
                <ArrowLeft className="w-3.5 h-3.5 text-slate-500" />
                <span>กลับไปหน้าสินค้า</span>
              </Link>
            )}
            <p className="text-xs text-slate-500 hidden sm:block">
              กำหนดสัดส่วนวัตถุดิบและคำนวณต้นทุนมาตรฐาน (BOM) ต่อหน่วยสินค้า
            </p>
          </div>
          <div className="flex items-center gap-2.5 ml-auto">
            <button
              onClick={() => loadRecipes(true)}
              disabled={refreshing}
              className="p-2.5 rounded-2xl bg-white border border-slate-200 hover:bg-slate-50 text-slate-600 transition-colors cursor-pointer flex items-center gap-1.5 text-xs font-semibold"
              title="รีเฟรชข้อมูล"
            >
              <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">รีเฟรช</span>
            </button>

            {isAdmin && (
              <button
                onClick={() => openAddModal()}
                className="px-4 py-2.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-2 shadow-md shadow-emerald-700/20 cursor-pointer transition-all"
              >
                <Plus className="w-4 h-4" />
                <span>กำหนดสูตรสินค้าใหม่</span>
              </button>
            )}
          </div>
        </div>

        {/* Products Without Recipe Banner (Compact 1-Line with Searchable Dropdown Box) */}
        {productsWithoutRecipe.length > 0 && (
          <div className="px-4 py-3 rounded-2xl bg-amber-50/90 border border-amber-200/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-amber-900 shadow-2xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-8 h-8 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center shrink-0">
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="min-w-0">
                <div className="font-bold text-amber-950">
                  มีสินค้า {productsWithoutRecipe.length} รายการ ที่ยังไม่ได้กำหนดสูตรวัตถุดิบ
                </div>
                <p className="text-[11px] text-amber-700 truncate">
                  คลิกเลือกสินค้าจากกล่องด้านขวาเพื่อกำหนดสูตรการผลิต (BOM) ได้ทันที
                </p>
              </div>
            </div>

            <div className="w-full sm:w-80 shrink-0">
              <SearchableSelect
                icon="category"
                searchPlaceholder="ค้นหาชื่อเมนู หรือร้านค้า..."
                value=""
                onChange={(val) => {
                  if (val) openAddModal(Number(val));
                }}
                options={[
                  {
                    value: '',
                    label: `+ เลือกสินค้าเพื่อเพิ่มสูตร (${productsWithoutRecipe.length} รายการ)`,
                  },
                  ...productsWithoutRecipe.map((p) => {
                    const storeName =
                      p.store?.name ||
                      staffStores.find((s) => s.id === p.storeId)?.name ||
                      'ทุกร้านค้า';
                    return {
                      value: String(p.id),
                      label: `${p.name} [${storeName}]`,
                    };
                  }),
                ]}
                className="w-full"
              />
            </div>
          </div>
        )}

        {/* Search & Store Filter Bar (1-Box Searchable Store Dropdown) */}
        <div className="bg-white p-3.5 sm:p-4 rounded-3xl border border-slate-200 shadow-2xs flex flex-col md:flex-row items-center justify-between gap-3">
          <div className="relative w-full max-w-md">
            <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              placeholder="ค้นหาสูตรตามชื่อสินค้า, รหัสสินค้า, หรือชื่อวัตถุดิบ..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-4 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 bg-slate-50/50"
            />
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-between md:justify-end">
            {/* Store Searchable Dropdown Filter */}
            {staffStores.length > 0 && (
              <SearchableSelect
                icon="store"
                defaultValue="ALL"
                prefixLabel="เลือกร้านค้า:"
                searchPlaceholder="ค้นหาร้านค้า..."
                value={selectedStoreId}
                onChange={(val) => setSelectedStoreId(val)}
                options={[
                  { value: 'ALL', label: 'สูตรทั้งหมด', count: recipes.length },
                  ...staffStores.map((st) => ({
                    value: String(st.id),
                    label: st.name,
                    count: recipes.filter((r) => r.product.storeId === st.id).length,
                  })),
                ]}
                className="w-full sm:w-68"
              />
            )}

            <div className="text-xs font-semibold text-slate-500 whitespace-nowrap">
              ทั้งหมด {filteredRecipes.length} สูตร
            </div>
          </div>
        </div>

        {/* Recipes Grid */}
        {initialLoading ? (
          <div className="py-24 flex flex-col items-center justify-center gap-2 bg-white rounded-3xl border border-slate-200">
            <div className="w-8 h-8 border-4 border-emerald-600 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs text-slate-400">กำลังโหลดสูตรการผลิต (BOM)...</span>
          </div>
        ) : filteredRecipes.length === 0 ? (
          <div className="py-20 text-center text-slate-400 text-xs bg-white rounded-3xl border border-slate-200 flex flex-col items-center gap-2">
            <ChefHat className="w-12 h-12 text-slate-300" />
            <span className="font-medium">ไม่พบสูตรการผลิตสินค้าที่ตรงกับการค้นหา</span>
            <button
              onClick={() => openAddModal()}
              className="mt-2 text-emerald-600 font-bold underline cursor-pointer"
            >
              + กำหนดสูตรสินค้าใหม่ตัวแรก
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="columns-1 xl:columns-2 gap-6 [column-fill:balance]">
              {paginatedRecipes.map((recipe) => {
              const isHighlighted = highlightId === recipe.id;

              return (
                <div
                  key={recipe.id}
                  className={`w-full break-inside-avoid mb-6 bg-white rounded-3xl border shadow-2xs overflow-hidden flex flex-col transition-all duration-300 ${
                    isHighlighted
                      ? 'border-emerald-500 ring-2 ring-emerald-500/40 shadow-lg'
                      : 'border-slate-200 hover:border-slate-300 hover:shadow-md'
                  }`}
                >
                  {/* Card Header (Option 3: Clean Standard Recipe Sheet) */}
                  <div className="p-5 sm:p-5.5 border-b border-slate-100 bg-slate-50/50">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="font-mono text-xs font-bold text-slate-400">
                            {recipe.product.code}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-200/70 text-slate-600">
                            {recipe.product.category}
                          </span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                            <Store className="w-3 h-3 text-amber-600" />
                            <span>ร้าน: {recipe.product.store?.name || staffStores.find((s) => s.id === recipe.product.storeId)?.name || 'ไม่ระบุร้าน'}</span>
                          </span>
                        </div>
                        <h3 className="text-lg font-black text-slate-800 mt-1 flex items-center gap-2">
                          <span>{recipe.product.name}</span>
                        </h3>
                        {recipe.description && (
                          <p className="text-xs text-slate-500 mt-0.5">{recipe.description}</p>
                        )}
                      </div>

                      {/* Selling Price */}
                      <div className="text-right shrink-0">
                        <span className="text-[10px] font-bold text-slate-400 uppercase">ราคาขาย</span>
                        <div className="text-xl font-black text-emerald-700">
                          ฿{Number(recipe.product.price).toFixed(2)}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Ingredients Table (Option 3: Standard Recipe Table with BOM Summary Footer) */}
                  <div className="p-5 sm:p-5.5">
                    <div className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-2 flex items-center justify-between">
                      <span>วัตถุดิบในสูตรต่อ 1 {recipe.product.unit} ({recipe.items.length} รายการ):</span>
                    </div>

                    <div className="divide-y divide-slate-100 border border-slate-200/80 rounded-2xl overflow-hidden text-xs">
                      {recipe.items.map((item, idx) => {
                        const itemCost = Number(item.quantity) * Number(item.ingredient.costPerUnit || 0);

                        return (
                          <div
                            key={item.id}
                            className={`p-3 flex items-center justify-between transition-colors ${
                              idx % 2 === 0 ? 'bg-white' : 'bg-slate-50/40'
                            }`}
                          >
                            <div className="flex items-center gap-2.5">
                              <span className="w-5 h-5 rounded-md bg-slate-100 text-slate-600 font-bold text-[10px] flex items-center justify-center">
                                {idx + 1}
                              </span>
                              <div>
                                <div className="font-bold text-slate-800">{item.ingredient.name}</div>
                                <div className="text-[10px] text-slate-400 font-mono">
                                  รหัส: {item.ingredient.code}
                                </div>
                              </div>
                            </div>

                            <div className="text-right">
                              <div className="font-bold text-slate-800 text-xs">
                                {Number(item.quantity).toLocaleString()} {item.unit}
                              </div>
                              <div className="text-[10px] text-slate-400 font-mono">
                                ฿{itemCost.toFixed(2)}
                              </div>
                            </div>
                          </div>
                        );
                      })}

                      {/* Standard Recipe Table Footer: Total BOM Cost */}
                      <div className="p-3.5 bg-emerald-50/70 border-t-2 border-emerald-500/20 flex items-center justify-between text-xs">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-emerald-600" />
                          <span className="font-bold text-emerald-950">
                            รวมต้นทุนวัตถุดิบ BOM (ต่อ 1 {recipe.product.unit}):
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="text-base font-black text-emerald-800 font-mono">
                            ฿{recipe.totalBOMCost.toFixed(2)}
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="px-5 sm:px-5.5 py-3 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      สูตรมาตรฐาน (Master Recipe)
                    </span>

                    {isAdmin ? (
                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openEditModal(recipe)}
                          className="px-3 py-1.5 rounded-xl bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer shadow-2xs"
                          title="แก้ไขสูตร BOM"
                        >
                          <Edit2 className="w-3.5 h-3.5 text-emerald-600" />
                          <span>แก้ไขสูตร</span>
                        </button>
                        <button
                          onClick={() => handleDelete(recipe.id, recipe.product.name)}
                          className="p-1.5 rounded-xl text-slate-400 hover:text-red-700 hover:bg-red-50 transition-colors cursor-pointer"
                          title="ลบสูตรนี้"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <span className="text-[11px] text-slate-400 font-semibold bg-slate-100 px-2.5 py-1 rounded-full">
                        ดูสูตรเท่านั้น
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
            </div>

            {/* Pagination (10 items per page) */}
            <div className="rounded-2xl overflow-hidden border border-slate-200">
              <Pagination
                currentPage={currentPage}
                totalItems={filteredRecipes.length}
                pageSize={pageSize}
                onPageChange={setCurrentPage}
              />
            </div>
          </div>
        )}

      {/* Add / Edit Recipe Modal */}
      {modalOpen && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-start sm:items-center justify-center p-4 overflow-y-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div id="recipe-modal-dialog" className="bg-white rounded-3xl max-w-4xl lg:max-w-5xl w-full p-6 sm:p-8 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 my-auto">
            {/* Modal Header */}
            <div className="flex items-center justify-between pb-4 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                  <ChefHat className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-lg font-bold text-slate-800">
                    {editingRecipe ? `แก้ไขสูตร: ${editingRecipe.product.name}` : 'กำหนดสูตรสินค้าใหม่ (BOM)'}
                  </h3>
                  <p className="text-xs text-slate-400">
                    ระบุวัตถุดิบและปริมาณที่ต้องตัดสต็อกต่อการขาย 1 {currentSelectedProduct?.unit || 'แก้ว'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleCloseModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                title="ปิดหน้าต่างและกลับไปหน้าสินค้า"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error Message */}
            {formError && (
              <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0 text-red-500" />
                <span>{formError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              {/* Product Selection with Store Filter */}
              <div>
                {editingRecipe ? (
                  <div>
                    <label className="block text-xs font-bold text-slate-700 mb-1.5">
                      สินค้าที่กำลังแก้ไขสูตร
                    </label>
                    <div className="p-3 rounded-2xl bg-slate-50 border border-slate-200 font-bold text-slate-800 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span>{editingRecipe.product.name} ({editingRecipe.product.code})</span>
                        <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-50 text-amber-800 border border-amber-200 flex items-center gap-1">
                          <Store className="w-3 h-3 text-amber-600" />
                          <span>ร้าน: {editingRecipe.product.store?.name || staffStores.find((s) => s.id === editingRecipe.product.storeId)?.name || 'ไม่ระบุร้าน'}</span>
                        </span>
                      </div>
                      <span className="text-emerald-700 font-mono">฿{Number(editingRecipe.product.price).toFixed(2)}</span>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mb-1">
                    {/* Column 1: Store Filter Dropdown */}
                    {!paramProductId && (
                      <div>
                        <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                          <span className="flex items-center gap-1.5">
                            <Store className="w-3.5 h-3.5 text-emerald-600" />
                            <span>กรองตามร้านค้า</span>
                          </span>
                          <span className="text-[11px] text-slate-400 font-normal">
                            ({staffStores.length} ร้าน)
                          </span>
                        </label>
                        <SearchableSelect
                          options={[
                            {
                              value: 'ALL',
                              label: `ทุกร้านค้า (${productsWithoutRecipe.length})`,
                            },
                            ...staffStores.map((st) => ({
                              value: String(st.id),
                              label: `🏪 ${st.name}`,
                              count: productsWithoutRecipe.filter((p) => p.storeId === st.id).length,
                            })),
                          ]}
                          value={modalStoreFilter || 'ALL'}
                          onChange={(val) => {
                            setModalStoreFilter(val);
                            const storeProds = productsWithoutRecipe.filter(
                              (p) => val === 'ALL' || String(p.storeId) === String(val)
                            );
                            if (storeProds.length > 0) {
                              setSelectedProductId(String(storeProds[0].id));
                            } else {
                              setSelectedProductId('');
                            }
                          }}
                          searchPlaceholder="พิมพ์ชื่อร้านเพื่อค้นหา..."
                          className="w-full"
                        />
                      </div>
                    )}

                    {/* Column 2: Product Select Dropdown */}
                    <div className={paramProductId ? 'sm:col-span-2' : ''}>
                      <label className="block text-xs font-bold text-slate-700 mb-1 flex items-center justify-between">
                        <span className="flex items-center gap-1.5">
                          <Coffee className="w-3.5 h-3.5 text-emerald-600" />
                          <span>เลือกสินค้าที่ต้องการผูกสูตร</span>
                          <span className="text-red-500">*</span>
                        </span>
                        <span className="text-[11px] text-slate-400 font-normal">
                          (ยังไม่มีสูตร {modalFilteredProducts.length} รายการ)
                        </span>
                      </label>
                      <SearchableSelect
                        options={[
                          ...(modalFilteredProducts.length === 0
                            ? [{ value: '', label: '-- ไม่พบสินค้าที่ยังไม่มีสูตรในร้านนี้ --' }]
                            : []),
                          ...modalFilteredProducts.map((p) => ({
                            value: String(p.id),
                            label: `${p.name} (${p.code}) - ฿${Number(p.price).toFixed(2)} [ร้าน: ${p.store?.name || staffStores.find((s) => s.id === p.storeId)?.name || 'ส่วนกลาง'}]`,
                          })),
                          ...(selectedProductId && !modalFilteredProducts.some((p) => p.id?.toString() === selectedProductId)
                            ? [{ value: selectedProductId, label: `สินค้าที่เลือก (#${selectedProductId})` }]
                            : []),
                        ]}
                        value={selectedProductId}
                        onChange={(newProdId) => {
                          setSelectedProductId(newProdId);
                          const selectedProd =
                            productsWithoutRecipe.find((p) => p.id?.toString() === newProdId) ||
                            allProductsList.find((p) => p.id?.toString() === newProdId);
                          if (selectedProd?.storeId) {
                            const storeIdStr = String(selectedProd.storeId);
                            setModalStoreFilter(storeIdStr);
                            setRecipeFormItems((prev) =>
                              prev.map((it) => {
                                if (!it.ingredientId) return it;
                                const ing = allIngredients.find((i: any) => i.id.toString() === it.ingredientId);
                                if (ing && ing.storeId && Number(ing.storeId) !== Number(selectedProd.storeId)) {
                                  return { ingredientId: '', customName: '', quantity: '', unit: '' };
                                }
                                return it;
                              })
                            );
                          }
                        }}
                        icon="category"
                        searchPlaceholder="พิมพ์ชื่อสินค้า หรือรหัสสินค้า..."
                        className="w-full"
                      />
                    </div>
                  </div>
                )}

                {/* Selected Product Card Banner */}
                {currentSelectedProduct && (
                  <div className="mt-2.5 p-3 rounded-2xl bg-emerald-50/70 border border-emerald-200 text-xs flex items-center justify-between animate-in fade-in">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center font-bold shadow-xs">
                        <Coffee className="w-4 h-4" />
                      </div>
                      <div>
                        <div className="font-bold text-slate-900 text-sm flex items-center gap-2 flex-wrap">
                          <span>{currentSelectedProduct.name}</span>
                          <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1">
                            <Store className="w-3 h-3 text-amber-700" />
                            <span>ร้าน: {currentSelectedProduct.store?.name || staffStores.find((s) => s.id === currentSelectedProduct.storeId)?.name || 'ไม่ระบุร้าน'}</span>
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono mt-0.5">
                          รหัส: {currentSelectedProduct.code} {currentSelectedProduct.category ? `• หมวดหมู่: ${currentSelectedProduct.category}` : ''}
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="text-[10px] text-slate-400">ราคาขาย</div>
                      <div className="font-bold text-emerald-700 font-mono text-sm">
                        ฿{Number(currentSelectedProduct.price || 0).toFixed(2)}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Description */}
              <div>
                <label className="block text-xs font-bold text-slate-700 mb-1">
                  คำอธิบายสูตร (ถ้ามี)
                </label>
                <input
                  type="text"
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="เช่น สูตรมาตรฐานแก้ว 22oz หวานปกติ"
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                />
              </div>

              {/* Ingredients Section */}
              <div className="space-y-3 pt-2">
                {/* Notice if this store has no ingredients */}
                {currentSelectedProduct?.storeId && modalAvailableIngredients.length === 0 && (
                  <div className="p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-amber-900 text-xs flex items-center justify-between gap-3 animate-in fade-in">
                    <div className="flex items-center gap-2.5">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                      <div>
                        <span className="font-bold">ร้านนี้ยังไม่มีรายการวัตถุดิบในระบบ:</span>{' '}
                        <span>
                          ร้าน &ldquo;{currentSelectedProduct.store?.name || staffStores.find((s) => s.id === currentSelectedProduct.storeId)?.name}&rdquo; ยังไม่มีวัตถุดิบ กรุณาเพิ่มวัตถุดิบให้ร้านนี้ก่อน
                        </span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => openQuickAddIngredientModal(currentSelectedProduct.storeId)}
                      className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs shrink-0 cursor-pointer shadow-md shadow-emerald-700/20 inline-flex items-center gap-1.5 transition-all"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>+ เพิ่มวัตถุดิบให้ร้านนี้</span>
                    </button>
                  </div>
                )}

                {/* Header */}
                <div className="flex items-center justify-between pb-1">
                  <div className="flex items-center gap-2">
                    <div className="w-7 h-7 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs">
                      <Layers className="w-4 h-4" />
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-slate-800 flex items-center gap-1.5">
                        <span>วัตถุดิบและปริมาณต่อ 1 {currentSelectedProduct?.unit || 'แก้ว'}</span>
                        <span className="text-red-500 font-bold">*</span>
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        ระบุวัตถุดิบและปริมาณที่จะตัดสต็อกอัตโนมัติเมื่อขายสินค้านี้
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={addIngredientRow}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:scale-95 text-white text-xs font-bold flex items-center gap-1.5 shadow-sm shadow-emerald-600/20 transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>เพิ่มวัตถุดิบ</span>
                  </button>
                </div>

                {/* Ingredients Table */}
                <div className="border border-slate-200 rounded-2xl bg-white shadow-2xs overflow-visible relative">
                  {/* Backdrop for closing search dropdown */}
                  {activeRecipeSearchIdx !== null && (
                    <div
                      className="fixed inset-0 z-30"
                      onClick={() => setActiveRecipeSearchIdx(null)}
                    />
                  )}
                  <div className="overflow-visible">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead className="bg-slate-100/95 text-slate-700 font-bold text-[11px] border-b border-slate-200 sticky top-0 z-10 backdrop-blur-xs [&>tr>th:first-child]:rounded-tl-2xl [&>tr>th:last-child]:rounded-tr-2xl">
                        <tr>
                          <th className="py-2.5 px-3 w-10 text-center text-slate-400">#</th>
                          <th className="py-2.5 px-3 min-w-[280px] sm:min-w-[340px]">เลือกวัตถุดิบ (คงเหลือ)</th>
                          <th className="py-2.5 px-3 w-28 text-center">ปริมาณที่ใช้</th>
                          <th className="py-2.5 px-3 w-28 text-center">หน่วยนับ</th>
                          <th className="py-2.5 px-3 w-24 text-right">ต้นทุน</th>
                          <th className="py-2.5 px-3 w-12 text-center">ลบ</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 [&>tr:last-child>td:first-child]:rounded-bl-2xl [&>tr:last-child>td:last-child]:rounded-br-2xl">
                        {recipeFormItems.map((item, idx) => {
                          const selectedIng = allIngredients.find(
                            (i: any) =>
                              (item.ingredientId && i.id.toString() === item.ingredientId) ||
                              (item.customName && i.name.trim().toLowerCase() === item.customName.trim().toLowerCase())
                          );
                          const displayName = typeof item.customName === 'string'
                            ? item.customName
                            : (selectedIng ? selectedIng.name : '');
                          const itemCost = Number(item.quantity || 0) * Number(selectedIng?.costPerUnit || 0);

                          return (
                            <tr
                              key={idx}
                              id={'recipe-row-tr-' + idx}
                              className={`transition-all duration-300 ${
                                activeRecipeSearchIdx === idx ? 'relative z-40 bg-emerald-50/40' : 'relative z-0'
                              } ${
                                highlightRowIdx === idx
                                  ? 'bg-emerald-100/70 ring-2 ring-emerald-500 font-bold scale-[1.002]'
                                  : 'hover:bg-slate-50/70'
                              }`}
                            >
                              {/* Row Number */}
                              <td className="py-2.5 px-3 text-center font-bold text-slate-400 align-middle">
                                {idx + 1}
                              </td>

                              {/* Searchable & Writeable Combobox */}
                              <td className="py-2.5 px-3 align-middle relative min-w-[280px] sm:min-w-[340px]">
                                <div className="relative flex items-center">
                                  <input
                                    id={'recipe-ing-input-' + idx}
                                    type="text"
                                    value={displayName}
                                    title={displayName}
                                    onChange={(e) => {
                                      const val = e.target.value;
                                      const exactMatch = allIngredients.find(
                                        (ing: any) =>
                                          ing.name.trim().toLowerCase() === val.trim().toLowerCase() ||
                                          ing.code.trim().toLowerCase() === val.trim().toLowerCase()
                                      );
                                      if (exactMatch) {
                                        setRecipeFormItems((prev) => {
                                          const copy = [...prev];
                                          copy[idx] = {
                                            ...copy[idx],
                                            ingredientId: String(exactMatch.id),
                                            customName: exactMatch.name,
                                            unit: exactMatch.unit || copy[idx].unit || '',
                                          };
                                          return copy;
                                        });
                                      } else {
                                        setRecipeFormItems((prev) => {
                                          const copy = [...prev];
                                          copy[idx] = {
                                            ...copy[idx],
                                            ingredientId: '',
                                            customName: val,
                                            unit: copy[idx].unit || '',
                                          };
                                          return copy;
                                        });
                                      }
                                      openSearchForIdx(idx, e.currentTarget);
                                    }}
                                    onFocus={(e) => openSearchForIdx(idx, e.currentTarget)}
                                    onClick={(e) => openSearchForIdx(idx, e.currentTarget)}
                                    placeholder="พิมพ์ชื่อวัตถุดิบเพื่อค้นหาในระบบ..."
                                    className="w-full pl-8 pr-14 py-2 text-xs sm:text-sm rounded-xl border border-slate-300 bg-white font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                                  />

                                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                                  <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
                                    {(item.customName || item.ingredientId) && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setRecipeFormItems((prev) => {
                                            const copy = [...prev];
                                            copy[idx] = { ...copy[idx], ingredientId: '', customName: '', unit: '', quantity: '' };
                                            return copy;
                                          });
                                          openSearchForIdx(idx);
                                        }}
                                        className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
                                        title="ล้างข้อมูลเพื่อเลือกใหม่"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        if (activeRecipeSearchIdx === idx) {
                                          setActiveRecipeSearchIdx(null);
                                        } else {
                                          openSearchForIdx(idx, e.currentTarget);
                                        }
                                      }}
                                      className="text-slate-400 hover:text-slate-600 p-1 rounded cursor-pointer"
                                      title="แสดงรายการวัตถุดิบในระบบ"
                                    >
                                      <ChevronDown className="w-3.5 h-3.5" />
                                    </button>
                                  </div>

                                  {/* Dropdown Suggestions Popover (Attached to input with Smart Up/Down Direction) */}
                                  {activeRecipeSearchIdx === idx && (() => {
                                    const hasExactIdMatch = Boolean(item.ingredientId && selectedIng && item.customName === selectedIng.name);
                                    const searchKeyword = hasExactIdMatch ? '' : (item.customName || '').trim().toLowerCase();

                                    const ingredientSource = modalAvailableIngredients;
                                    const filtered = ingredientSource.filter(
                                      (ing: any) =>
                                        !searchKeyword ||
                                        ing.name.toLowerCase().includes(searchKeyword) ||
                                        ing.code.toLowerCase().includes(searchKeyword) ||
                                        (ing.category && ing.category.toLowerCase().includes(searchKeyword))
                                    );
                                    const isExactExisting = ingredientSource.some(
                                      (ing: any) => ing.name.trim().toLowerCase() === searchKeyword
                                    );

                                    return (
                                      <div
                                        className={'absolute ' +
                                          (dropdownDirection === 'up'
                                            ? 'bottom-full mb-1.5 origin-bottom'
                                            : 'top-full mt-1.5 origin-top') +
                                          ' left-0 w-[540px] sm:w-[620px] max-w-[90vw] bg-white rounded-2xl shadow-2xl border border-slate-200 z-50 overflow-hidden flex flex-col animate-in fade-in zoom-in-95 duration-100 ring-4 ring-black/5'}
                                      >
                                        {/* Header */}
                                        <div className="px-3.5 py-2 bg-slate-50 border-b border-slate-100 text-xs font-bold text-slate-600 flex items-center justify-between shrink-0">
                                          <div className="flex items-center gap-2">
                                            <span className="text-[11px] font-black text-slate-700">รายการวัตถุดิบของร้าน</span>
                                            <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold font-mono">
                                              {filtered.length} รายการ
                                            </span>
                                            {searchKeyword && (
                                              <span className="text-[10px] text-slate-400 font-normal truncate max-w-[140px]">
                                                (ค้นหา: "{searchKeyword}")
                                              </span>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => setActiveRecipeSearchIdx(null)}
                                            className="text-slate-400 hover:text-slate-700 font-bold p-1 rounded cursor-pointer text-[11px]"
                                          >
                                            ✕ ปิด
                                          </button>
                                        </div>

                                        {/* Scrollable list of ingredients (Comfortable compact height) */}
                                        <div className="max-h-64 sm:max-h-72 overflow-y-auto divide-y divide-slate-100 [scrollbar-width:thin] [scrollbar-color:#cbd5e1_transparent] [&::-webkit-scrollbar]:w-2 [&::-webkit-scrollbar-track]:bg-slate-50 [&::-webkit-scrollbar-thumb]:bg-slate-300 hover:[&::-webkit-scrollbar-thumb]:bg-slate-400 [&::-webkit-scrollbar-thumb]:rounded-full">
                                          {filtered.length === 0 ? (
                                            <div className="p-6 text-center text-xs text-slate-500 flex flex-col items-center justify-center gap-2">
                                              <div className="w-10 h-10 rounded-2xl bg-rose-50 border border-rose-200 flex items-center justify-center text-rose-500 shadow-2xs">
                                                <AlertCircle className="w-5 h-5" />
                                              </div>
                                              <div className="font-bold text-slate-800 text-sm">
                                                {ingredientSource.length === 0
                                                  ? 'ร้านนี้ยังไม่มีรายการวัตถุดิบในระบบ'
                                                  : 'ไม่มีชื่อวัตถุดิบนี้ในร้านที่เลือก'}
                                              </div>
                                              <p className="text-[11px] text-slate-400 max-w-xs leading-relaxed">
                                                {ingredientSource.length === 0 ? (
                                                  <>
                                                    ร้าน &ldquo;<strong className="text-slate-700">{currentSelectedProduct?.store?.name || activeStoreName || 'ที่เลือก'}</strong>&rdquo; ยังไม่มีวัตถุดิบในระบบ
                                                  </>
                                                ) : (
                                                  <>
                                                    ไม่พบวัตถุดิบ &ldquo;<strong className="text-slate-700">{item.customName || searchKeyword}</strong>&rdquo; ในร้านนี้ (วัตถุดิบต้องสังกัดร้านเดียวกันกับสินค้า)
                                                  </>
                                                )}
                                              </p>
                                              <button
                                                type="button"
                                                onMouseDown={(e) => {
                                                  e.preventDefault();
                                                  openQuickAddIngredientModal(
                                                    currentSelectedProduct?.storeId || currentActiveStoreId,
                                                    item.customName || searchKeyword,
                                                    idx
                                                  );
                                                }}
                                                className="mt-2.5 px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs flex items-center gap-1.5 cursor-pointer shadow-xs transition-all"
                                              >
                                                <Plus className="w-3.5 h-3.5" />
                                                <span>+ เพิ่มวัตถุดิบใหม่ให้ร้านนี้ทันที</span>
                                              </button>
                                            </div>
                                          ) : (
                                            filtered.map((ing: any) => {
                                              const inStoreStock = getEffectiveStock(ing);
                                              const isSelected = item.ingredientId === ing.id.toString();
                                              const existingInOtherRow = recipeFormItems.some(
                                                (other, otherIdx) => otherIdx !== idx && other.ingredientId === ing.id.toString()
                                              );
                                              return (
                                                <div
                                                  key={ing.id}
                                                  onMouseDown={(e) => {
                                                    e.preventDefault();
                                                    updateIngredientRow(idx, 'ingredientId', ing.id.toString());
                                                    setActiveRecipeSearchIdx(null);
                                                  }}
                                                  className={'p-2.5 sm:p-3 hover:bg-emerald-50/80 transition-colors flex items-start justify-between gap-3 cursor-pointer ' +
                                                    (isSelected ? 'bg-emerald-50/90 border-l-4 border-emerald-600' : '')}
                                                >
                                                  <div className="flex-1 min-w-0">
                                                    {/* Full Name */}
                                                    <div className="font-bold text-xs sm:text-sm text-slate-900 break-words whitespace-normal leading-snug">
                                                      {ing.name}
                                                      {isSelected && (
                                                        <span className="text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1.5 py-0.5 rounded-full ml-2">
                                                          ✓ เลือกอยู่
                                                        </span>
                                                      )}
                                                      {existingInOtherRow && (
                                                        <span className="text-[10px] text-amber-700 bg-amber-100 border border-amber-300 px-1.5 py-0.5 rounded font-bold shrink-0 ml-1.5">
                                                          มีในสูตรแล้ว
                                                        </span>
                                                      )}
                                                    </div>

                                                    {/* Code, Category, Store & Cost Badges */}
                                                    <div className="flex flex-wrap items-center gap-1.5 mt-1.5 text-[11px] text-slate-500">
                                                      <span className="font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px]">
                                                        {ing.code}
                                                      </span>
                                                      <span className="px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-medium border border-amber-200 text-[10px] flex items-center gap-0.5">
                                                        <Store className="w-2.5 h-2.5 text-amber-600" />
                                                        <span>ร้าน: {ing.store?.name || staffStores.find((s) => s.id === ing.storeId)?.name || 'ไม่ระบุร้าน'}</span>
                                                      </span>
                                                      {ing.category && (
                                                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 text-emerald-800 font-medium border border-emerald-200/60 text-[10px]">
                                                          {ing.category}
                                                        </span>
                                                      )}
                                                      <span className="text-slate-500 text-[10px]">
                                                        ต้นทุน ฿{Number(ing.costPerUnit || 0).toFixed(2)} / {ing.unit}
                                                      </span>
                                                      {isSelected && (
                                                        <span className="text-[10px] text-emerald-700 font-bold bg-emerald-100 px-1.5 py-0.5 rounded-full ml-auto">
                                                          ✓ เลือกอยู่
                                                        </span>
                                                      )}
                                                    </div>
                                                  </div>

                                                  {/* Current Stock */}
                                                  <div className="text-right shrink-0 pt-0.5">
                                                    <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                                      คงเหลือ: {inStoreStock.toLocaleString()} {ing.unit}
                                                    </span>
                                                  </div>
                                                </div>
                                              );
                                            })
                                          )}
                                        </div>
                                      </div>
                                    );
                                  })()}
                                </div>

                                {/* Stock calculation: คงเหลือในสต็อก, จำนวนที่ใช้ไป, จำนวนคงเหลือใหม่ */}
                                {selectedIng && (() => {
                                  const availStock = getEffectiveStock(selectedIng);
                                  const usedQty = Number(item.quantity || 0);
                                  const newStock = Number((availStock - usedQty).toFixed(4));
                                  return (
                                    <div className="flex flex-wrap items-center gap-1.5 mt-2 text-[11px]">
                                      {/* 1. คงเหลือในสต็อก */}
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-slate-100 border border-slate-200 text-slate-700 font-medium">
                                        <span className="text-[10px] text-slate-500">คงเหลือในสต็อก:</span>
                                        <span className="font-mono font-bold text-slate-800">
                                          {availStock.toLocaleString()} {selectedIng.unit}
                                        </span>
                                      </span>

                                      {/* 2. จำนวนที่ใช้ไป */}
                                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 font-medium">
                                        <span className="text-[10px] text-amber-700">จำนวนที่ใช้ไป:</span>
                                        <span className="font-mono font-bold text-amber-800">
                                          {usedQty > 0 ? `-${usedQty.toLocaleString()}` : '0'} {selectedIng.unit}
                                        </span>
                                      </span>

                                      <span className="text-slate-400 font-bold">→</span>

                                      {/* 3. จำนวนคงเหลือใหม่ */}
                                      <span
                                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border font-medium ${
                                          newStock < 0
                                            ? 'bg-red-50 border-red-300 text-red-700'
                                            : 'bg-emerald-50 border-emerald-300 text-emerald-800'
                                        }`}
                                      >
                                        <span className="text-[10px]">จำนวนคงเหลือใหม่:</span>
                                        <span className="font-mono font-bold">
                                          {newStock.toLocaleString()} {selectedIng.unit}
                                        </span>
                                      </span>
                                    </div>
                                  );
                                })()}

                                {/* Warning only if not in system */}
                                {!selectedIng && item.customName && item.customName.trim() ? (
                                  <div className="flex items-center gap-1.5 mt-1.5">
                                    <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-lg border border-rose-200 shadow-2xs">
                                      <AlertCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                                      <span>ไม่มีชื่อวัตถุดิบนี้ในระบบ (กรุณาเลือกวัตถุดิบที่มีในระบบ)</span>
                                    </span>
                                  </div>
                                ) : null}

                                {/* Duplicate warning if already in another row of recipe */}
                                {(() => {
                                  const earlierIdx = recipeFormItems.findIndex(
                                    (other, oIdx) => oIdx < idx && other.ingredientId && other.ingredientId === item.ingredientId
                                  );
                                  if (earlierIdx !== -1 && item.ingredientId) {
                                    return (
                                      <div className="flex items-center gap-1.5 mt-1.5">
                                        <span className="inline-flex items-center gap-1.5 text-[10px] font-bold text-amber-800 bg-amber-50 px-2 py-0.5 rounded-lg border border-amber-300 shadow-2xs">
                                          <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                          <span>มีวัตถุดิบนี้ในสูตรแล้ว (รายการ #{earlierIdx + 1})</span>
                                        </span>
                                      </div>
                                    );
                                  }
                                  return null;
                                })()}
                              </td>

                              {/* Quantity */}
                              <td className="py-2.5 px-3 w-28 align-middle">
                                {(() => {
                                  const availStock = selectedIng ? getEffectiveStock(selectedIng) : 0;
                                  const isOverStock = Boolean(selectedIng && Number(item.quantity || 0) > availStock);
                                  return (
                                    <div>
                                      <input
                                        type="number"
                                        step="0.001"
                                        min="0.001"
                                        required
                                        placeholder="0"
                                        value={item.quantity}
                                        onWheel={(e) => e.currentTarget.blur()}
                                        onChange={(e) => updateIngredientRow(idx, 'quantity', e.target.value)}
                                        className={`w-full px-2 py-1.5 text-xs rounded-xl border font-mono font-bold text-center focus:outline-none focus:ring-2 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none ${
                                          isOverStock
                                            ? 'border-red-500 bg-red-50 text-red-700 focus:ring-red-500/30'
                                            : 'border-slate-300 bg-white text-slate-800 focus:ring-emerald-500/30'
                                        }`}
                                      />
                                      {isOverStock && (
                                        <div className="mt-1 text-[10px] font-bold text-amber-600 text-center">
                                          สต็อกปัจจุบันไม่เพียงพอ ({availStock.toLocaleString()} {selectedIng.unit})
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}
                              </td>

                              {/* Unit */}
                              <td className="py-2.5 px-3 w-24 text-center align-middle">
                                <span className="font-semibold text-slate-700 text-xs">
                                  {item.unit || selectedIng?.unit || '-'}
                                </span>
                              </td>

                              {/* Cost */}
                              <td className="py-2.5 px-3 w-24 text-right align-middle">
                                <span className="font-mono text-xs font-bold text-emerald-700">
                                  ฿{itemCost.toFixed(2)}
                                </span>
                              </td>

                              {/* Delete button */}
                              <td className="py-2.5 px-3 w-12 text-center align-middle">
                                <button
                                  type="button"
                                  onClick={() => removeIngredientRow(idx)}
                                  disabled={recipeFormItems.length <= 1}
                                  className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 disabled:opacity-20 transition-colors cursor-pointer"
                                  title="ลบรายการนี้"
                                >
                                  <X className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Total BOM Calculation Summary */}
                <div className="p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200/80 flex items-center justify-between text-xs text-emerald-950">
                  <div className="flex items-center gap-2">
                    <Calculator className="w-4 h-4 text-emerald-700" />
                    <span className="font-bold">
                      ต้นทุนวัตถุดิบ BOM รวม ({recipeFormItems.length} รายการ):
                    </span>
                  </div>
                  <div className="text-base font-black font-mono text-emerald-800">
                    ฿{previewModalCost.toFixed(2)} / {currentSelectedProduct?.unit || 'แก้ว'}
                  </div>
                </div>
              </div>

              {/* Checkbox: Auto-update Product Cost */}
              <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={updateProductCost}
                  onChange={(e) => setUpdateProductCost(e.target.checked)}
                  className="rounded text-emerald-600 focus:ring-emerald-500"
                />
                <span>อัปเดตต้นทุนสินค้า (Cost) ในหน้าจัดการสินค้าให้ตรงกับต้นทุน BOM นี้อัตโนมัติ</span>
              </label>

              {/* Submit Buttons */}
              {(() => {
                const hasInvalidIngredient = recipeFormItems.some(
                  (it) => it.customName && (!it.ingredientId || !allIngredients.some((ing: any) => ing.id.toString() === it.ingredientId))
                );
                const hasOverStock = recipeFormItems.some((it) => {
                  if (!it.ingredientId) return false;
                  const ing = allIngredients.find((i: any) => i.id.toString() === it.ingredientId);
                  if (!ing) return false;
                  const totalQty = recipeFormItems
                    .filter((r) => r.ingredientId === it.ingredientId)
                    .reduce((s, r) => s + Number(r.quantity || 0), 0);
                  return totalQty > getEffectiveStock(ing);
                });

                return (
                  <div className="pt-4 border-t border-slate-100 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      onClick={handleCloseModal}
                      className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || hasInvalidIngredient}
                      className="px-5 py-2.5 rounded-xl font-bold text-xs flex items-center gap-1.5 shadow-md bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                      title={hasInvalidIngredient ? 'มีวัตถุดิบที่ไม่มีในระบบ ไม่สามารถบันทึกได้' : undefined}
                    >
                      {submitting ? 'กำลังบันทึก...' : 'บันทึกสูตรการผลิต'}
                    </button>
                  </div>
                );
              })()}
            </form>
          </div>
        </div>
      )}

      {/* Stock Cut Simulation Modal */}
      {simRecipe && (
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-xs z-50 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-8 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <div className="flex items-center gap-2">
                <Calculator className="w-5 h-5 text-emerald-600" />
                <div>
                  <h3 className="text-base font-bold text-slate-800">
                    จำลองการคำนวณตัดสต็อกตามสูตร (Simulation)
                  </h3>
                  <p className="text-xs text-slate-500">
                    เมนู: <strong className="text-emerald-700">{simRecipe.product.name}</strong>
                  </p>
                </div>
              </div>
              <button
                onClick={() => setSimRecipe(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="mt-4 space-y-4">
              {/* Cup count input */}
              <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <label className="block text-xs font-bold text-slate-700">
                    สมมุติว่าขายสินค้าจำนวน:
                  </label>
                  <p className="text-[11px] text-slate-400">ระบบจะคูณสัดส่วนวัตถุดิบและเช็คสต็อก</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min="1"
                    value={simCups}
                    onChange={(e) => setSimCups(Math.max(1, parseInt(e.target.value, 10) || 1))}
                    className="w-20 px-3 py-1.5 text-sm font-black font-mono text-center rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                  <span className="text-xs font-bold text-slate-700">{simRecipe.product.unit}</span>
                </div>
              </div>

              {/* Calculated Ingredients Deduction List */}
              <div>
                <div className="text-xs font-bold text-slate-700 mb-2">
                  ปริมาณวัตถุดิบที่ต้องใช้รวมสำหรับ {simCups} {simRecipe.product.unit}:
                </div>
                <div className="divide-y divide-slate-100 border border-slate-200 rounded-2xl overflow-hidden text-xs">
                  {simRecipe.items.map((item) => {
                    const requiredQty = Number(item.quantity) * simCups;
                    const simStoreId = simRecipe.product.storeId || simRecipe.product.store?.id || currentActiveStoreId;
                    const recStoreList = (simStoreId && swrData?.storeBalances?.[simStoreId]) || [];
                    const recStoreItem = recStoreList.find((b: any) => b.ingredientId === item.ingredient.id);
                    const stock = recStoreItem ? Number(recStoreItem.expectedStock) : 0;
                    const isEnough = stock >= requiredQty;
                    const diff = stock - requiredQty;

                    return (
                      <div
                        key={item.id}
                        className={`p-3 flex items-center justify-between ${
                          !isEnough ? 'bg-red-50/70' : 'bg-white'
                        }`}
                      >
                        <div>
                          <div className="font-bold text-slate-800">{item.ingredient.name}</div>
                          <div className="text-[11px] text-slate-500">
                            (ใช้ {Number(item.quantity)} {item.unit} × {simCups} {simRecipe.product.unit})
                          </div>
                        </div>

                        <div className="text-right">
                          <div className="font-black text-slate-800 text-sm">
                            ตัดสต็อก {requiredQty.toLocaleString()} {item.unit}
                          </div>
                          <div
                            className={`text-[11px] font-semibold ${
                              isEnough ? 'text-emerald-600' : 'text-red-600 font-bold'
                            }`}
                          >
                            {isEnough
                              ? `สต็อกพอ (เหลือ ~${diff.toLocaleString()} ${item.unit})`
                              : `สต็อกไม่พอ! ขาดอีก ${Math.abs(diff).toLocaleString()} ${item.unit}`}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Total simulated sales */}
              <div className="p-3 rounded-2xl bg-emerald-50 border border-emerald-200 flex items-center justify-between text-xs text-emerald-900 font-bold">
                <span>ยอดขายรวมที่ได้รับ:</span>
                <span className="text-sm font-black font-mono text-emerald-800">
                  ฿{(Number(simRecipe.product.price) * simCups).toFixed(2)}
                </span>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 mt-4 flex items-center justify-end">
              <button
                onClick={() => setSimRecipe(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold text-xs cursor-pointer"
              >
                ปิดหน้าต่าง
              </button>
            </div>
          </div>
        </div>
      )}

      {/* QUICK ADD INGREDIENT MODAL (Direct in-page ingredient creation for this store) */}
      {isQuickAddIngOpen && (
        <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-xs z-60 flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl max-w-lg w-full p-6 sm:p-7 shadow-2xl border border-slate-200 animate-in fade-in zoom-in-95 duration-150 max-h-[92vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-100">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-2xl bg-emerald-100 text-emerald-800 flex items-center justify-center shadow-xs">
                  <Plus className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-slate-900">
                    เพิ่มวัตถุดิบใหม่เข้าคลังร้านค้า
                  </h3>
                  <div className="flex items-center gap-1.5 mt-0.5 text-xs text-slate-500">
                    <Store className="w-3.5 h-3.5 text-slate-400" />
                    <span>
                      ร้าน: <strong className="text-emerald-700">{staffStores.find((s) => s.id === quickAddStoreId)?.name || 'ไม่ระบุร้าน'}</strong>
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickAddIngOpen(false)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Error banner */}
            {quickAddError && (
              <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2 mt-3">
                <AlertCircle className="w-4 h-4 shrink-0 text-red-500" />
                <span>{quickAddError}</span>
              </div>
            )}

            {/* Form */}
            <form onSubmit={handleQuickAddIngredientSubmit} className="space-y-3.5 mt-4">
              {/* Ingredient Name with real-time system suggestions */}
              <div className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    ชื่อวัตถุดิบ <span className="text-red-500">*</span>
                  </label>
                  {systemIngredientTemplates.length > 0 && (
                    <span className="text-[10px] text-slate-400 font-medium">
                      {systemIngredientTemplates.length} รายการในระบบ
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    placeholder="พิมพ์ชื่อวัตถุดิบเพื่อค้นหาในระบบหรือเพิ่มใหม่..."
                    value={quickAddName}
                    onFocus={() => {
                      if (quickAddName.trim()) setShowNameSuggestions(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickAddName(val);
                      setShowNameSuggestions(Boolean(val.trim()));
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white font-medium pr-7"
                    autoFocus
                  />
                  {quickAddName && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddName('');
                        setShowNameSuggestions(false);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1 cursor-pointer"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Suggestions Dropdown for Name */}
                {showNameSuggestions && filteredNameSuggestions.length > 0 && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setShowNameSuggestions(false)}
                    />
                    <div className="absolute left-0 right-0 top-full mt-1 max-h-52 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 divide-y divide-slate-100">
                      <div className="px-3 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50 flex items-center justify-between">
                        <span>วัตถุดิบในระบบ ({filteredNameSuggestions.length})</span>
                        <span className="text-[9px] text-emerald-600 font-bold">คลิกเพื่อดึงข้อมูล</span>
                      </div>
                      {filteredNameSuggestions.map((ing: any) => (
                        <button
                          key={ing.id || ing.name}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setQuickAddName(ing.name);
                            if (ing.category) setQuickAddCategory(ing.category);
                            if (ing.unit) setQuickAddUnit(ing.unit);
                            if (ing.costPerUnit) setQuickAddCost(String(ing.costPerUnit));
                            setShowNameSuggestions(false);
                          }}
                          className="w-full text-left px-3 py-2 hover:bg-emerald-50/80 transition-colors flex items-center justify-between cursor-pointer group"
                        >
                          <div className="flex flex-col min-w-0 pr-2">
                            <span className="text-xs font-bold text-slate-800 group-hover:text-emerald-700 truncate">
                              {ing.name}
                            </span>
                            <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-400">
                              <span className="font-mono">{ing.code}</span>
                              {ing.category && (
                                <span className="px-1.5 py-0.2 rounded bg-slate-100 text-slate-600">
                                  {ing.category}
                                </span>
                              )}
                            </div>
                          </div>
                          <div className="text-right shrink-0">
                            <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-700 text-[11px] font-bold border border-emerald-200">
                              {ing.unit || 'ไม่ระบุหน่วย'}
                            </span>
                            {Number(ing.costPerUnit) > 0 && (
                              <div className="text-[10px] text-slate-400 mt-0.5 font-mono">
                                ฿{Number(ing.costPerUnit).toFixed(2)}
                              </div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Code & Cost */}
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label className="block text-xs font-bold text-slate-700">
                      รหัสวัตถุดิบ <span className="text-red-500">*</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => setQuickAddCode(`ING-${Math.floor(1000 + Math.random() * 9000)}`)}
                      className="text-[10px] text-emerald-600 hover:underline font-bold"
                    >
                      สุ่มใหม่
                    </button>
                  </div>
                  <input
                    type="text"
                    required
                    placeholder="เช่น ING-001"
                    value={quickAddCode}
                    onChange={(e) => setQuickAddCode(e.target.value.toUpperCase())}
                    className="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-slate-50 uppercase"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-slate-700 mb-1">
                    ต้นทุน/หน่วย (฿)
                  </label>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder="0.00"
                    value={quickAddCost}
                    onChange={(e) => setQuickAddCost(e.target.value)}
                    className="w-full px-3 py-2 text-xs text-right font-mono rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white"
                  />
                </div>
              </div>

              {/* Category with real-time system suggestions */}
              <div className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    หมวดหมู่
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {systemCategories.length} หมวดในระบบ
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    placeholder="พิมพ์เพื่อค้นหาหรือระบุหมวดหมู่..."
                    value={quickAddCategory}
                    onFocus={() => {
                      if (quickAddCategory.trim()) setShowCategorySuggestions(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickAddCategory(val);
                      setShowCategorySuggestions(Boolean(val.trim()));
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white pr-7"
                  />
                  {quickAddCategory && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddCategory('');
                        setShowCategorySuggestions(false);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1"
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Suggestions Dropdown */}
                {showCategorySuggestions && filteredCategories.length > 0 && (
                  <>
                    <div
                      className="fixed inset-0 z-10"
                      onClick={() => setShowCategorySuggestions(false)}
                    />
                    <div className="absolute left-0 right-0 top-full mt-1 max-h-40 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-xl z-20 py-1 divide-y divide-slate-50">
                      <div className="px-2.5 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider bg-slate-50">
                        หมวดหมู่ในระบบ ({filteredCategories.length})
                      </div>
                      {filteredCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onMouseDown={(e) => {
                            e.preventDefault();
                            setQuickAddCategory(cat);
                            setShowCategorySuggestions(false);
                          }}
                          className={`w-full text-left px-3 py-1.5 text-xs hover:bg-emerald-50 hover:text-emerald-800 transition-colors flex items-center justify-between cursor-pointer ${
                            quickAddCategory === cat ? 'bg-emerald-50 font-bold text-emerald-700' : 'text-slate-700'
                          }`}
                        >
                          <span>{cat}</span>
                          {quickAddCategory === cat && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Unit with real-time system suggestions */}
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-bold text-slate-700">
                    หน่วยนับ (Unit) <span className="text-red-500">*</span>
                  </label>
                  <span className="text-[10px] text-slate-400 font-medium">
                    {systemUnits.length} หน่วยในระบบ
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="text"
                    required
                    placeholder="พิมพ์เพื่อค้นหาหรือเลือกหน่วยนับ..."
                    value={quickAddUnit}
                    onFocus={() => {
                      if (quickAddUnit.trim()) setShowUnitSuggestions(true);
                    }}
                    onChange={(e) => {
                      const val = e.target.value;
                      setQuickAddUnit(val);
                      setShowUnitSuggestions(Boolean(val.trim()));
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 bg-white font-medium pr-7"
                  />
                  {quickAddUnit && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuickAddUnit('');
                        setShowUnitSuggestions(false);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 text-xs px-1"
                    >
                      ✕
                    </button>
                  )}

                  {/* Drop-up Suggestions Dropdown (Opens above input so it is never hidden by bottom of modal) */}
                  {showUnitSuggestions && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setShowUnitSuggestions(false)}
                      />
                      <div className="absolute left-0 right-0 bottom-full mb-1.5 max-h-48 overflow-y-auto bg-white border border-slate-200 rounded-2xl shadow-2xl z-30 py-1 divide-y divide-slate-100 ring-2 ring-emerald-500/10 animate-in fade-in zoom-in-95 duration-100">
                        <div className="px-3 py-1.5 text-[10px] font-bold text-slate-500 uppercase tracking-wider bg-slate-50 flex items-center justify-between">
                          <span>หน่วยนับในระบบ ({filteredUnits.length})</span>
                          <span className="text-[9px] text-emerald-600 font-bold">คลิกเพื่อเลือก</span>
                        </div>
                        {filteredUnits.length > 0 ? (
                          filteredUnits.map((u) => (
                            <button
                              key={u}
                              type="button"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                setQuickAddUnit(u);
                                setShowUnitSuggestions(false);
                              }}
                              className={`w-full text-left px-3 py-2 text-xs hover:bg-emerald-50 hover:text-emerald-800 transition-colors flex items-center justify-between cursor-pointer ${
                                quickAddUnit === u ? 'bg-emerald-50 font-bold text-emerald-700' : 'text-slate-700'
                              }`}
                            >
                              <span>{u}</span>
                              {quickAddUnit === u && <Check className="w-3.5 h-3.5 text-emerald-600" />}
                            </button>
                          ))
                        ) : (
                          <div className="p-3 text-xs text-slate-500 flex items-center justify-between">
                            <span>ใช้หน่วยนับใหม่: <strong className="text-emerald-700 font-bold">"{quickAddUnit}"</strong></span>
                            <span className="text-[10px] text-slate-400">(พิมพ์บันทึกได้ทันที)</span>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </div>

                {/* Quick Unit Badges */}
                <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-0.5">
                  <span className="text-[10px] font-bold text-slate-400 shrink-0">ยอดนิยม:</span>
                  {['กรัม', 'มล.', 'ชิ้น', 'ซอง', 'แก้ว', 'ฟอง', 'กก.', 'ลิตร'].map((u) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => {
                        setQuickAddUnit(u);
                        setShowUnitSuggestions(false);
                      }}
                      className={`px-2 py-0.5 text-[11px] font-bold rounded-lg border transition-all cursor-pointer shrink-0 ${
                        quickAddUnit === u
                          ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                          : 'bg-slate-100 text-slate-600 border-slate-200 hover:bg-slate-200'
                      }`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
              </div>

              {/* Action Buttons */}
              <div className="pt-3.5 border-t border-slate-100 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsQuickAddIngOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold hover:bg-slate-50 cursor-pointer"
                >
                  ยกเลิก
                </button>
                <button
                  type="submit"
                  disabled={quickAddSubmitting}
                  className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:from-emerald-700 hover:to-teal-800 text-white font-bold text-xs shadow-md shadow-emerald-700/20 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {quickAddSubmitting ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>กำลังบันทึก...</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>บันทึกและใช้วัตถุดิบนี้</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

export default function RecipesPage() {
  return (
    <Suspense
      fallback={
        <div className="flex flex-col items-center justify-center py-24 gap-3">
          <div className="w-8 h-8 border-3 border-emerald-600 border-t-transparent rounded-full animate-spin" />
          <p className="text-xs text-slate-400 font-medium">กำลังเตรียมระบบจัดการสูตร BOM...</p>
        </div>
      }
    >
      <RecipesContent />
    </Suspense>
  );
}
