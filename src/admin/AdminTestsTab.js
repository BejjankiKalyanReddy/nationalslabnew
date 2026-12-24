import React, { useState, useRef, useMemo, useEffect } from 'react';
import * as XLSX from 'xlsx';
import {
  createTest,
  updateTest,
  deleteTest,
  bulkUploadTests,
  uploadReportTemplate,
  getReportTemplateByTest,
  getReportTemplatesByLab,
  updateReportTemplateFields,
  deleteReportTemplate,
  rescanReportTemplate,
  getTemplatePreviewUrl,
  uploadLabReportChromeFile,
  LAB_ID,
} from '../services/api';

const AdminTestsTab = ({ tests = [], currentLab = null, onLabUpdated, onRefresh }) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('ALL');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTest, setEditingTest] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Bulk Excel Upload State
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [selectedFile, setSelectedFile] = useState(null);
  const [parsedTests, setParsedTests] = useState([]);
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkError, setBulkError] = useState('');
  const [bulkSuccess, setBulkSuccess] = useState('');
  const fileInputRef = useRef(null);

  // Report Template PDF State
  const [templateMap, setTemplateMap] = useState({});
  const [templateModalOpen, setTemplateModalOpen] = useState(false);
  const [templateTargetTest, setTemplateTargetTest] = useState(null);
  const [templateData, setTemplateData] = useState(null);
  const [templateMode, setTemplateMode] = useState('FULL_TEMPLATE');
  const [templateFields, setTemplateFields] = useState([]);
  const [templateQrConfig, setTemplateQrConfig] = useState({ enabled: true, page: 1, x: 493, y: 738, size: 74 });
  const [templateLoading, setTemplateLoading] = useState(false);
  const [templateUploading, setTemplateUploading] = useState(false);
  const [templateSaving, setTemplateSaving] = useState(false);
  const [templateError, setTemplateError] = useState('');
  const [templateSuccess, setTemplateSuccess] = useState('');
  const [previewPage, setPreviewPage] = useState(1);
  const [previewCacheBust, setPreviewCacheBust] = useState(Date.now());
  const [placementTarget, setPlacementTarget] = useState({ type: 'none', fieldIndex: -1 });
  const [showVisualEditor, setShowVisualEditor] = useState(true);
  const [chromeUploading, setChromeUploading] = useState('');
  const [selectedTestIds, setSelectedTestIds] = useState([]);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const selectAllCheckboxRef = useRef(null);
  const templatePdfInputRef = useRef(null);
  const modalHeaderInputRef = useRef(null);
  const modalFooterInputRef = useRef(null);

  const activeLabId = currentLab?.labId || LAB_ID;

  const refreshTemplateSummaries = async () => {
    try {
      const list = await getReportTemplatesByLab(activeLabId);
      const map = {};
      (Array.isArray(list) ? list : []).forEach((item) => {
        map[item.testId] = item;
      });
      setTemplateMap(map);
    } catch (err) {
      console.warn('Could not load report template summaries:', err);
    }
  };

  useEffect(() => {
    refreshTemplateSummaries();
  }, [activeLabId]);

  useEffect(() => {
    const validIds = new Set((tests || []).map((t) => t.testId));
    setSelectedTestIds((prev) => prev.filter((id) => validIds.has(id)));
  }, [tests]);

  const handleOpenTemplateModal = async (t) => {
    setTemplateTargetTest(t);
    setTemplateData(null);
    setTemplateMode('FULL_TEMPLATE');
    setTemplateFields([]);
    setTemplateError('');
    setTemplateSuccess('');
    setPreviewPage(1);
    setPreviewCacheBust(Date.now());
    setPlacementTarget({ type: 'none', fieldIndex: -1 });
    setShowVisualEditor(true);
    setTemplateModalOpen(true);
    setTemplateLoading(true);
    try {
      const res = await getReportTemplateByTest(t.testId);
      if (res && res.exists) {
        setTemplateData(res);
        setTemplateMode(res.templateMode || 'FULL_TEMPLATE');
        setTemplateFields(Array.isArray(res.fields) ? res.fields : []);
        if (res.qrConfig) setTemplateQrConfig(res.qrConfig);
      }
    } catch (err) {
      setTemplateError(err.message || 'Could not load template details');
    } finally {
      setTemplateLoading(false);
    }
  };

  const handleUploadTemplatePdf = async (e) => {
    const file = e.target.files?.[0];
    if (!file || !templateTargetTest) return;
    if (file.type && file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
      setTemplateError('Please upload a valid .pdf file');
      return;
    }

    setTemplateUploading(true);
    setTemplateError('');
    setTemplateSuccess('');
    try {
      const res = await uploadReportTemplate(templateTargetTest.testId, file, templateMode);
      setTemplateData(res);
      if (res.templateMode) setTemplateMode(res.templateMode);
      const fields = Array.isArray(res.fields) ? res.fields : [];
      setTemplateFields(fields);
      if (res.qrConfig) setTemplateQrConfig(res.qrConfig);
      setPreviewPage(1);
      setPreviewCacheBust(Date.now());
      setPlacementTarget({ type: 'none', fieldIndex: -1 });
      const modeText = (res.templateMode || templateMode) === 'HEADER_FOOTER_MIDDLE'
        ? 'Modular Middle PDF composed with Lab Header & Footer'
        : 'Full Template PDF uploaded';
      setTemplateSuccess(
        fields.length > 0
          ? `✅ ${modeText} & ${fields.length} field(s) extracted automatically!`
          : `✅ ${modeText}! Click "Add Field" and click anywhere on the PDF preview below to place fields & QR.`
      );
      refreshTemplateSummaries();
    } catch (err) {
      setTemplateError(err.message || 'Failed to inspect & upload template PDF');
    } finally {
      setTemplateUploading(false);
      if (templatePdfInputRef.current) templatePdfInputRef.current.value = '';
    }
  };

  const handleModalChromeUpload = async (kind, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setChromeUploading(kind);
    setTemplateError('');
    setTemplateSuccess('');
    try {
      const updatedLab = await uploadLabReportChromeFile(activeLabId, kind, file);
      if (onLabUpdated && updatedLab) onLabUpdated(updatedLab);
      if (onRefresh) onRefresh();
      setPreviewCacheBust(Date.now());
      setTemplateSuccess(`✅ Shared Lab Report ${kind === 'header' ? 'Header' : 'Footer'} uploaded!`);
    } catch (err) {
      setTemplateError(err?.message || `Failed to upload report ${kind}`);
    } finally {
      setChromeUploading('');
      if (kind === 'header' && modalHeaderInputRef.current) modalHeaderInputRef.current.value = '';
      if (kind === 'footer' && modalFooterInputRef.current) modalFooterInputRef.current.value = '';
    }
  };

  const handleAddCustomTemplateField = () => {
    const nextIdx = templateFields.length + 1;
    setTemplateFields((prev) => [
      ...prev,
      {
        fieldKey: `param_${nextIdx}`,
        label: `Parameter ${nextIdx}`,
        fieldType: 'text',
        source: 'coordinate',
        page: previewPage,
        x: '',
        y: '',
        fontSize: 10,
        unit: '',
        normalRange: '',
        autoFillSource: '',
      },
    ]);
    setShowVisualEditor(true);
    setPlacementTarget({ type: 'field', fieldIndex: templateFields.length });
  };

  const handlePdfPreviewClick = (e) => {
    if (!templateData?.exists || placementTarget.type === 'none') return;
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;

    const pageW = templateData.pageWidth || 595;
    const pageH = templateData.pageHeight || 842;
    const clickX = ((e.clientX - rect.left) / rect.width) * pageW;
    const clickY = ((e.clientY - rect.top) / rect.height) * pageH;

    if (placementTarget.type === 'field' && placementTarget.fieldIndex >= 0) {
      const idx = placementTarget.fieldIndex;
      setTemplateFields((prev) =>
        prev.map((f, i) =>
          i === idx
            ? {
                ...f,
                page: previewPage,
                x: Math.round(clickX),
                y: Math.round(clickY),
                source: f.source === 'acroform' ? 'coordinate' : (f.source || 'coordinate'),
              }
            : f
        )
      );
      setPlacementTarget({ type: 'none', fieldIndex: -1 });
    } else if (placementTarget.type === 'qr') {
      const qrSize = parseFloat(templateQrConfig.size) || 74;
      setTemplateQrConfig((prev) => ({
        ...prev,
        enabled: true,
        page: previewPage,
        x: Math.max(8, Math.round(clickX - qrSize / 2)),
        y: Math.max(8, Math.round(clickY - qrSize / 2)),
      }));
      setPlacementTarget({ type: 'none', fieldIndex: -1 });
    }
  };

  const handleUpdateFieldItem = (idx, patch) => {
    setTemplateFields((prev) => prev.map((f, i) => (i === idx ? { ...f, ...patch } : f)));
  };

  const handleRemoveFieldItem = (idx) => {
    setTemplateFields((prev) => prev.filter((_, i) => i !== idx));
  };

  const handleSaveTemplateConfig = async () => {
    if (!templateTargetTest || !templateData?.exists) return;
    setTemplateSaving(true);
    setTemplateError('');
    setTemplateSuccess('');
    try {
      const cleanedFields = templateFields.map((f) => ({
        ...f,
        page: parseInt(f.page, 10) || 1,
        fontSize: parseFloat(f.fontSize) || 10,
        x: f.x === '' || f.x === null || f.x === undefined ? null : parseFloat(f.x),
        y: f.y === '' || f.y === null || f.y === undefined ? null : parseFloat(f.y),
      }));
      const res = await updateReportTemplateFields(templateTargetTest.testId, {
        templateMode,
        fields: cleanedFields,
        qrConfig: {
          ...templateQrConfig,
          page: parseInt(templateQrConfig.page, 10) || 1,
          x: parseFloat(templateQrConfig.x) || 0,
          y: parseFloat(templateQrConfig.y) || 0,
          size: parseFloat(templateQrConfig.size) || 74,
        },
      });
      setTemplateData(res);
      if (res.templateMode) setTemplateMode(res.templateMode);
      setTemplateFields(Array.isArray(res.fields) ? res.fields : []);
      if (res.qrConfig) setTemplateQrConfig(res.qrConfig);
      setPreviewCacheBust(Date.now());
      setTemplateSuccess('✅ Template fields, mode & QR settings saved!');
      refreshTemplateSummaries();
    } catch (err) {
      setTemplateError(err.message || 'Failed to save template configuration');
    } finally {
      setTemplateSaving(false);
    }
  };

  const handleDeleteTemplateConfig = async () => {
    if (!templateTargetTest) return;
    if (!window.confirm(`Remove the PDF report template for "${templateTargetTest.testName}"?`)) return;
    setTemplateSaving(true);
    setTemplateError('');
    try {
      await deleteReportTemplate(templateTargetTest.testId);
      setTemplateData(null);
      setTemplateFields([]);
      setTemplateSuccess('Template removed.');
      refreshTemplateSummaries();
    } catch (err) {
      setTemplateError(err.message || 'Failed to remove template');
    } finally {
      setTemplateSaving(false);
    }
  };

  const handleRescanTemplatePdf = async () => {
    if (!templateTargetTest) return;
    setTemplateUploading(true);
    setTemplateError('');
    setTemplateSuccess('');
    try {
      const res = await rescanReportTemplate(templateTargetTest.testId);
      setTemplateData(res);
      const fields = Array.isArray(res.fields) ? res.fields : [];
      setTemplateFields(fields);
      if (res.qrConfig) setTemplateQrConfig(res.qrConfig);
      setPreviewCacheBust(Date.now());
      setTemplateSuccess(
        fields.length > 0
          ? `🔍 Re-scanned PDF and detected ${fields.length} field(s) automatically!`
          : 'Re-scan finished: no structured text/form fields found. Add custom fields and click PDF to place.'
      );
      refreshTemplateSummaries();
    } catch (err) {
      setTemplateError(err.message || 'Failed to re-scan template PDF');
    } finally {
      setTemplateUploading(false);
    }
  };

  const initialForm = {
    testName: '',
    testDescription: '',
    testOriginalPrice: '',
    testDiscountedPrice: '',
    categoryName: 'Biochemistry',
    testType: 'Blood Test',
    testReportTime: '24 Hours',
    testAvailability: 1,
    collectionTube: '',
    testCode: '',
    method: '',
    schedule: 'Daily',
    isPackage: 0,
    packageTestIds: '',
    outsourceLab: '',
    outsourelabLprice: '',
    outsourcelabB2b: '',
  };

  const [form, setForm] = useState(initialForm);

  // Live profit/benefit calculation in Add/Edit modal
  const formBenefit = useMemo(() => {
    const disc = parseFloat(form.testDiscountedPrice);
    const b2b = parseFloat(form.outsourcelabB2b);
    if (!isNaN(disc) && !isNaN(b2b)) {
      return Math.round((disc - b2b) * 100) / 100;
    }
    if (!isNaN(disc)) return disc;
    return null;
  }, [form.testDiscountedPrice, form.outsourcelabB2b]);

  const categories = [
    'ALL',
    ...Array.from(new Set(tests.map((t) => t.categoryName).filter(Boolean))),
  ];

  const filteredTests = tests.filter((t) => {
    const q = searchTerm.toLowerCase();
    const matchesSearch =
      (t.testName || '').toLowerCase().includes(q) ||
      (t.testDescription || '').toLowerCase().includes(q) ||
      (t.testCode || '').toLowerCase().includes(q) ||
      (t.outsourceLab || '').toLowerCase().includes(q) ||
      String(t.testId || '').includes(q);
    const matchesCat =
      categoryFilter === 'ALL' ||
      (t.categoryName || '').toLowerCase() === categoryFilter.toLowerCase();
    return matchesSearch && matchesCat;
  });

  const visibleTestIds = useMemo(() => filteredTests.map((t) => t.testId), [filteredTests]);
  const allVisibleSelected =
    visibleTestIds.length > 0 && visibleTestIds.every((id) => selectedTestIds.includes(id));
  const someVisibleSelected =
    visibleTestIds.some((id) => selectedTestIds.includes(id)) && !allVisibleSelected;
  const selectedTestsList = useMemo(
    () => tests.filter((t) => selectedTestIds.includes(t.testId)),
    [tests, selectedTestIds]
  );

  useEffect(() => {
    if (selectAllCheckboxRef.current) {
      selectAllCheckboxRef.current.indeterminate = someVisibleSelected;
    }
  }, [someVisibleSelected]);

  const toggleSelectOne = (testId) => {
    setSelectedTestIds((prev) =>
      prev.includes(testId) ? prev.filter((id) => id !== testId) : [...prev, testId]
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(visibleTestIds);
      setSelectedTestIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedTestIds((prev) => Array.from(new Set([...prev, ...visibleTestIds])));
    }
  };

  const handleOpenAdd = () => {
    setEditingTest(null);
    setForm(initialForm);
    setError('');
    setModalOpen(true);
  };

  const handleOpenEdit = (t) => {
    setEditingTest(t);
    setForm({
      testName: t.testName || '',
      testDescription: t.testDescription || '',
      testOriginalPrice: t.testOriginalPrice ?? '',
      testDiscountedPrice: t.testDiscountedPrice ?? '',
      categoryName: t.categoryName || 'Biochemistry',
      testType: t.testType || 'Blood Test',
      testReportTime: t.testReportTime || '24 Hours',
      testAvailability: t.testAvailability ?? 1,
      collectionTube: t.collectionTube || '',
      testCode: t.testCode || '',
      method: t.method || '',
      schedule: t.schedule || 'Daily',
      isPackage: t.isPackage ?? 0,
      packageTestIds: t.packageTestIds || '',
      outsourceLab: t.outsourceLab || '',
      outsourelabLprice: t.outsourelabLprice ?? '',
      outsourcelabB2b: t.outsourcelabB2b ?? '',
    });
    setError('');
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.testName || !form.testDiscountedPrice) {
      setError('Test name and discounted price are required');
      return;
    }

    setLoading(true);
    setError('');

    const labIdToUse = currentLab?.labId || LAB_ID;
    const discPrice = parseFloat(form.testDiscountedPrice);
    const b2bPrice = form.outsourcelabB2b !== '' && form.outsourcelabB2b != null ? parseFloat(form.outsourcelabB2b) : null;
    const computedBenifit = b2bPrice != null ? Math.round((discPrice - b2bPrice) * 100) / 100 : discPrice;

    const payload = {
      ...(editingTest ? { testId: editingTest.testId } : {}),
      labId: labIdToUse,
      testName: form.testName.trim(),
      testDescription: form.testDescription?.trim() || 'Standard diagnostic analysis',
      testOriginalPrice: parseFloat(form.testOriginalPrice || form.testDiscountedPrice),
      testDiscountedPrice: discPrice,
      categoryName: form.categoryName?.trim() || 'General',
      testType: form.testType?.trim() || 'Blood Test',
      testReportTime: form.testReportTime?.trim() || '24 Hours',
      testAvailability: form.testAvailability ? 1 : 0,
      collectionTube: form.collectionTube?.trim() || '',
      testCode: form.testCode?.trim() || '',
      method: form.method?.trim() || '',
      schedule: form.schedule?.trim() || 'Daily',
      isPackage: form.isPackage ? 1 : 0,
      packageTestIds: form.packageTestIds?.trim() || '',
      outsourceLab: form.outsourceLab?.trim() || '',
      outsourelabLprice: form.outsourelabLprice !== '' && form.outsourelabLprice != null ? parseFloat(form.outsourelabLprice) : null,
      outsourcelabB2b: b2bPrice,
      benifit: computedBenifit,
    };

    try {
      if (editingTest) {
        await updateTest(payload);
      } else {
        await createTest(payload);
      }
      setModalOpen(false);
      onRefresh();
    } catch (err) {
      setError(err.message || 'Failed to save test');
    } finally {
      setLoading(false);
    }
  };

  const handleToggleAvailability = async (t) => {
    try {
      const updated = {
        ...t,
        testAvailability: t.testAvailability === 1 ? 0 : 1,
      };
      await updateTest(updated);
      onRefresh();
    } catch (err) {
      alert(err.message || 'Failed to update test availability');
    }
  };

  const handleDelete = async (t) => {
    if (!window.confirm(`Are you sure you want to delete test "${t.testName}" (ID: #${t.testId})?`)) return;
    try {
      await deleteTest(t.testId);
      setSelectedTestIds((prev) => prev.filter((id) => id !== t.testId));
      onRefresh();
    } catch (err) {
      alert(err.message || 'Failed to delete test');
    }
  };

  const handleBulkDeleteSelected = async () => {
    if (selectedTestsList.length === 0) return;
    const count = selectedTestsList.length;
    if (
      !window.confirm(
        `Are you sure you want to permanently delete ${count} selected test(s) from the catalog? This cannot be undone.`
      )
    ) {
      return;
    }
    setBulkDeleting(true);
    try {
      const results = await Promise.allSettled(
        selectedTestsList.map((t) => deleteTest(t.testId))
      );
      const deletedIds = new Set();
      let failCount = 0;
      results.forEach((r, idx) => {
        if (r.status === 'fulfilled') {
          deletedIds.add(selectedTestsList[idx].testId);
        } else {
          failCount++;
        }
      });
      setSelectedTestIds((prev) => prev.filter((id) => !deletedIds.has(id)));
      onRefresh();
      if (failCount > 0) {
        alert(`Deleted ${deletedIds.size} test(s), but ${failCount} test(s) could not be deleted.`);
      }
    } catch (err) {
      alert(err.message || 'Failed to delete selected tests');
    } finally {
      setBulkDeleting(false);
    }
  };

  // Helper to calculate or read Benefit
  const getTestBenefit = (t) => {
    if (t.benifit != null) return t.benifit;
    if (t.benefit != null) return t.benefit;
    if (t.testDiscountedPrice != null && t.outsourcelabB2b != null) {
      return Math.round((Number(t.testDiscountedPrice) - Number(t.outsourcelabB2b)) * 100) / 100;
    }
    if (t.testDiscountedPrice != null && (t.outsourcelabB2b == null || t.outsourcelabB2b === 0)) {
      return Number(t.testDiscountedPrice);
    }
    return null;
  };

  // Helper to display NA for missing values
  const renderVal = (v) => {
    if (v === null || v === undefined || v === '' || v === 'null') {
      return <span className="na-tag">NA</span>;
    }
    return v;
  };

  // 1. Download Blank/Sample Excel Template
  const handleDownloadTemplate = () => {
    const headers = [
      'Test Name',
      'Original Price',
      'Discounted Price',
      'Category Name',
      'Description',
      'Test Type',
      'Report Time',
      'Availability',
      'Collection Tube',
      'Test Code',
      'Method',
      'Schedule',
      'Is Package',
      'Package Test IDs',
      'Test Image',
      'Outsource Lab',
      'Outsource Lab L-Price',
      'Outsource Lab B2B Price',
    ];

    const sampleRows = [
      [
        'Complete Blood Count (CBC)',
        500,
        450,
        'Hematology',
        'Comprehensive automated CBC checkup with 24 parameters',
        'Blood',
        '12 Hours',
        'Yes',
        'EDTA (Purple)',
        'CBC101',
        'Automated Cell Counter',
        'Daily',
        'No',
        '',
        '',
        'Metropolis',
        220,
        200,
      ],
      [
        'Lipid Profile Basic',
        900,
        699,
        'Biochemistry',
        'Cholesterol, Triglycerides, HDL, LDL, VLDL cholesterol',
        'Blood',
        '12 Hours',
        'Yes',
        'SST / Yellow',
        'LIP102',
        'Spectrophotometry',
        'Daily',
        'No',
        '',
        '',
        'Thyrocare',
        300,
        280,
      ],
      [
        'Liver Function Test (LFT)',
        850,
        650,
        'Biochemistry',
        'Bilirubin, SGOT, SGPT, Alkaline Phosphatase, Total Protein',
        'Blood',
        '12 Hours',
        'Yes',
        'SST / Yellow',
        'LFT103',
        'Photometric',
        'Daily',
        'No',
        '',
        '',
        'Metropolis',
        250,
        220,
      ],
      [
        'Thyroid Profile (T3, T4, TSH)',
        700,
        499,
        'Endocrinology',
        'Screening of thyroid gland hormone regulation and metabolism',
        'Blood',
        '24 Hours',
        'Yes',
        'Clot Activator / Red',
        'THY104',
        'CLIA',
        'Daily',
        'No',
        '',
        '',
        'Thyrocare',
        200,
        180,
      ],
      [
        'Fasting Blood Sugar (FBS)',
        150,
        99,
        'Diabetes',
        'Plasma glucose evaluation after overnight fasting',
        'Blood',
        '6 Hours',
        'Yes',
        'Fluoride / Grey',
        'GLU105',
        'GOD-POD',
        'Daily',
        'No',
        '',
        '',
        '',
        0,
        0,
      ],
    ];

    const data = [headers, ...sampleRows];
    const ws = XLSX.utils.aoa_to_sheet(data);

    ws['!cols'] = [
      { wch: 32 }, { wch: 14 }, { wch: 16 }, { wch: 18 }, { wch: 35 },
      { wch: 14 }, { wch: 14 }, { wch: 12 }, { wch: 18 }, { wch: 12 },
      { wch: 22 }, { wch: 12 }, { wch: 12 }, { wch: 18 }, { wch: 18 },
      { wch: 18 }, { wch: 20 }, { wch: 22 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Test Template');
    XLSX.writeFile(wb, 'NationalsLab_Test_Catalog_Template.xlsx');
  };

  // 2. Export Current or Selected Diagnostic Catalog to Excel
  const handleExportCatalog = (onlySelected = false) => {
    try {
      const dataToExport = onlySelected
        ? selectedTestsList
        : filteredTests.length > 0
          ? filteredTests
          : tests;
      if (dataToExport.length === 0) {
        alert(onlySelected ? 'No tests selected to export.' : 'No diagnostic tests found to export.');
        return;
      }

      const rows = dataToExport.map((t, idx) => {
        const benefitVal = getTestBenefit(t);
        return {
          '#': idx + 1,
          'Test Code': t.testCode || 'NA',
          'Test Name': t.testName || 'NA',
          'Category': t.categoryName || 'NA',
          'Sample Type': t.testType || 'NA',
          'Original MRP (₹)': t.testOriginalPrice != null ? t.testOriginalPrice : 'NA',
          'Discounted Price (₹)': t.testDiscountedPrice != null ? t.testDiscountedPrice : 'NA',
          'Outsource Lab': t.outsourceLab || 'NA',
          'Outsource L-Price (₹)': t.outsourelabLprice != null ? t.outsourelabLprice : 'NA',
          'Outsource B2B Price (₹)': t.outsourcelabB2b != null ? t.outsourcelabB2b : 'NA',
          'Benefit (₹)': benefitVal != null ? benefitVal : 'NA',
          'Availability': t.testAvailability === 1 ? 'Active' : 'Disabled',
          'Report Time': t.testReportTime || 'NA',
          'Collection Tube': t.collectionTube || 'NA',
          'Method': t.method || 'NA',
          'Schedule': t.schedule || 'NA',
          'Is Package': t.isPackage === 1 ? 'Yes' : 'No',
          'Package Test IDs': t.packageTestIds || 'NA',
          'Description': t.testDescription || 'NA',
          'Test ID': t.testId,
        };
      });

      const ws = XLSX.utils.json_to_sheet(rows);

      ws['!cols'] = [
        { wch: 5 },  // #
        { wch: 12 }, // Test Code
        { wch: 34 }, // Test Name
        { wch: 18 }, // Category
        { wch: 14 }, // Sample Type
        { wch: 16 }, // Original MRP
        { wch: 18 }, // Discounted Price
        { wch: 18 }, // Outsource Lab
        { wch: 18 }, // Outsource L-Price
        { wch: 20 }, // Outsource B2B Price
        { wch: 14 }, // Benefit
        { wch: 12 }, // Availability
        { wch: 14 }, // Report Time
        { wch: 18 }, // Collection Tube
        { wch: 18 }, // Method
        { wch: 12 }, // Schedule
        { wch: 12 }, // Is Package
        { wch: 18 }, // Package Test IDs
        { wch: 38 }, // Description
        { wch: 10 }, // Test ID
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Diagnostic Catalog');

      const dateStr = new Date().toISOString().split('T')[0];
      const suffix = onlySelected ? `_Selected_${dataToExport.length}` : '';
      XLSX.writeFile(wb, `NationalsLab_Diagnostic_Catalog${suffix}_${dateStr}.xlsx`);
    } catch (err) {
      console.error('Failed to export catalog:', err);
      alert('Error exporting catalog: ' + err.message);
    }
  };

  // Bulk Excel Upload File Handling
  const handleFileSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setBulkError('');
    setBulkSuccess('');
    setSelectedFile(file);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const bstr = evt.target.result;
        const wb = XLSX.read(bstr, { type: 'binary' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const data = XLSX.utils.sheet_to_json(ws, { header: 1 });

        if (data.length <= 1) {
          setBulkError('Uploaded sheet appears to be empty or has only headers.');
          setParsedTests([]);
          return;
        }

        const rows = data.slice(1).filter((r) => r && r[0]);
        if (rows.length === 0) {
          setBulkError('No valid tests found. Make sure column 1 (Test Name) is filled.');
          setParsedTests([]);
          return;
        }

        setParsedTests(rows);
      } catch (err) {
        setBulkError('Could not parse Excel spreadsheet: ' + err.message);
        setParsedTests([]);
      }
    };
    reader.readAsBinaryString(file);
  };

  const handleExecuteBulkUpload = async () => {
    if (!selectedFile) {
      setBulkError('Please select an Excel file first.');
      return;
    }

    setBulkLoading(true);
    setBulkError('');
    setBulkSuccess('');

    try {
      const labIdToUse = currentLab?.labId || LAB_ID;
      const res = await bulkUploadTests(selectedFile, labIdToUse);
      const count = Array.isArray(res) ? res.length : parsedTests.length;
      setBulkSuccess(`🎉 Success! ${count} diagnostic tests imported into catalog!`);
      setSelectedFile(null);
      setParsedTests([]);
      if (fileInputRef.current) fileInputRef.current.value = '';
      onRefresh();
      setTimeout(() => {
        setBulkModalOpen(false);
        setBulkSuccess('');
      }, 2000);
    } catch (err) {
      setBulkError(err.message || 'Failed to upload tests. Please ensure the Excel columns match the template.');
    } finally {
      setBulkLoading(false);
    }
  };

  return (
    <div className="admin-tests-tab">
      {/* Header and Controls */}
      <div className="admin-tests-controls">
        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <input
            type="text"
            className="admin-search-input"
            placeholder="🔍 Search name, code, outsource lab…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '280px' }}
          />

          <select
            className="admin-form-select"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            style={{ width: '180px' }}
          >
            {categories.map((c) => (
              <option key={c} value={c}>
                {c === 'ALL' ? 'All Categories' : c}
              </option>
            ))}
          </select>
          <span style={{ fontSize: '0.85rem', color: '#64748b', fontWeight: 600 }}>
            Showing {filteredTests.length} of {tests.length} tests
          </span>
        </div>

        <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'center' }}>
          <button
            className="btn-admin-action btn-emerald-action"
            onClick={() => handleExportCatalog(false)}
            title="Export all currently displayed tests to formatted Excel (.xlsx)"
          >
            📊 Download Catalog (.xlsx)
          </button>
          <button
            className="btn-admin-action btn-secondary-action"
            onClick={handleDownloadTemplate}
            title="Download formatted sample Excel sheet for bulk uploads"
          >
            📥 Excel Template
          </button>
          <button
            className="btn-admin-action btn-purple-action"
            onClick={() => {
              setBulkError('');
              setBulkSuccess('');
              setSelectedFile(null);
              setParsedTests([]);
              setBulkModalOpen(true);
            }}
            title="Bulk import tests from Excel spreadsheet"
          >
            📤 Upload Excel
          </button>
          <button className="btn-admin-action btn-primary-action" onClick={handleOpenAdd}>
            ➕ Add New Test
          </button>
        </div>
      </div>

      {/* Multi-Select Action Bar */}
      {selectedTestIds.length > 0 && (
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem',
            padding: '0.7rem 1rem',
            marginBottom: '0.85rem',
            borderRadius: '10px',
            background: '#eff6ff',
            border: '1px solid #bfdbfe',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flexWrap: 'wrap' }}>
            <strong style={{ color: '#1e40af', fontSize: '0.9rem' }}>
              ✓ {selectedTestIds.length} test(s) selected
            </strong>
            {!allVisibleSelected && visibleTestIds.length > 0 && (
              <button
                type="button"
                className="btn-table-action"
                onClick={toggleSelectAllVisible}
                style={{ fontSize: '0.78rem' }}
              >
                Select all {visibleTestIds.length} visible
              </button>
            )}
            <button
              type="button"
              className="btn-table-action"
              onClick={() => setSelectedTestIds([])}
              style={{ fontSize: '0.78rem' }}
            >
              ✕ Clear Selection
            </button>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-admin-action btn-emerald-action"
              style={{ padding: '7px 14px', fontSize: '0.84rem' }}
              onClick={() => handleExportCatalog(true)}
            >
              📊 Download Selected ({selectedTestsList.length}) (.xlsx)
            </button>
            <button
              type="button"
              className="btn-admin-action"
              disabled={bulkDeleting}
              onClick={handleBulkDeleteSelected}
              style={{
                padding: '7px 14px',
                fontSize: '0.84rem',
                background: '#dc2626',
                color: '#ffffff',
                fontWeight: 700,
              }}
            >
              {bulkDeleting ? 'Deleting…' : `🗑️ Delete Selected (${selectedTestsList.length})`}
            </button>
          </div>
        </div>
      )}

      {/* Tests Table - High Density View with All Columns */}
      <div className="admin-panel-card">
        {filteredTests.length === 0 ? (
          <div className="admin-empty-state">
            <span className="empty-state-icon">🔬</span>
            <h4>No tests found</h4>
            <p>Try adjusting your search query or add a new test.</p>
          </div>
        ) : (
          <div className="admin-table-wrap" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
            <table className="admin-table admin-table-dense">
              <thead>
                <tr>
                  <th style={{ width: '38px', textAlign: 'center' }}>
                    <input
                      ref={selectAllCheckboxRef}
                      type="checkbox"
                      checked={allVisibleSelected}
                      onChange={toggleSelectAllVisible}
                      title="Select / Deselect all visible tests"
                      style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                    />
                  </th>
                  <th>Test Code</th>
                  <th style={{ minWidth: '220px' }}>Test Name</th>
                  <th>Category</th>
                  <th>Sample Type</th>
                  <th>Original MRP</th>
                  <th>Discounted Price</th>
                  <th>Outsource Lab</th>
                  <th>Outsource L-Price</th>
                  <th>Outsource B2B</th>
                  <th>Benefit (Margin)</th>
                  <th>Availability</th>
                  <th>Report Time</th>
                  <th>Tube / Vial</th>
                  <th>Method</th>
                  <th>Schedule</th>
                  <th>Package?</th>
                  <th>Package IDs</th>
                  <th style={{ minWidth: '180px' }}>Description</th>
                  <th className="th-sticky-actions" style={{ minWidth: '140px' }}>
                    Actions
                  </th>
                  <th style={{ width: '70px' }}>Test ID</th>
                </tr>
              </thead>
              <tbody>
                {filteredTests.map((t) => {
                  const benefit = getTestBenefit(t);
                  const isSelected = selectedTestIds.includes(t.testId);
                  return (
                    <tr
                      key={t.testId}
                      style={isSelected ? { background: '#eff6ff' } : undefined}
                    >
                      <td style={{ textAlign: 'center' }}>
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(t.testId)}
                          aria-label={`Select ${t.testName}`}
                          style={{ cursor: 'pointer', width: '16px', height: '16px' }}
                        />
                      </td>
                      {/* 14. Test Code */}
                      <td>
                        {t.testCode ? (
                          <code style={{ background: '#f1f5f9', padding: '2px 5px', borderRadius: '4px' }}>
                            {t.testCode}
                          </code>
                        ) : (
                          <span className="na-tag">NA</span>
                        )}
                      </td>

                      {/* 2. Test Name */}
                      <td>
                        <div style={{ fontWeight: 700, color: '#0f172a' }}>{t.testName}</div>
                      </td>

                      {/* 3. Category */}
                      <td>
                        <span className="status-pill status-booked">{renderVal(t.categoryName)}</span>
                      </td>

                      {/* 4. Sample Type */}
                      <td>{renderVal(t.testType)}</td>

                      {/* 5. Original Price */}
                      <td>
                        {t.testOriginalPrice != null ? (
                          <span style={{ textDecoration: 'line-through', color: '#94a3b8' }}>
                            ₹{t.testOriginalPrice}
                          </span>
                        ) : (
                          <span className="na-tag">NA</span>
                        )}
                      </td>

                      {/* 6. Discounted Price */}
                      <td>
                        <strong style={{ color: '#059669', fontSize: '0.9rem' }}>
                          ₹{t.testDiscountedPrice ?? 0}
                        </strong>
                      </td>

                      {/* 7. Outsource Lab */}
                      <td>
                        {t.outsourceLab ? (
                          <strong style={{ color: '#4338ca' }}>{t.outsourceLab}</strong>
                        ) : (
                          <span className="na-tag">NA</span>
                        )}
                      </td>

                      {/* 8. Outsource L-Price */}
                      <td>
                        {t.outsourelabLprice != null ? `₹${t.outsourelabLprice}` : <span className="na-tag">NA</span>}
                      </td>

                      {/* 9. Outsource B2B Price */}
                      <td>
                        {t.outsourcelabB2b != null ? `₹${t.outsourcelabB2b}` : <span className="na-tag">NA</span>}
                      </td>

                      {/* 10. Benefit (test_discounted_price - outsourcelab_b2b) */}
                      <td>
                        {benefit != null ? (
                          <span className={`benefit-badge ${benefit < 0 ? 'negative' : ''}`}>
                            {benefit >= 0 ? `+₹${benefit}` : `-₹${Math.abs(benefit)}`}
                          </span>
                        ) : (
                          <span className="na-tag">NA</span>
                        )}
                      </td>

                      {/* 11. Availability */}
                      <td>
                        <button
                          className="btn-table-action"
                          style={{
                            background: t.testAvailability === 1 ? '#dcfce7' : '#fee2e2',
                            color: t.testAvailability === 1 ? '#15803d' : '#b91c1c',
                            fontWeight: 700,
                            padding: '3px 8px',
                          }}
                          onClick={() => handleToggleAvailability(t)}
                          title="Click to toggle availability"
                        >
                          {t.testAvailability === 1 ? '✓ Active' : '✕ Disabled'}
                        </button>
                      </td>

                      {/* 12. Report Time */}
                      <td>{renderVal(t.testReportTime)}</td>

                      {/* 13. Collection Tube */}
                      <td>{renderVal(t.collectionTube)}</td>

                      {/* 15. Method */}
                      <td>{renderVal(t.method)}</td>

                      {/* 16. Schedule */}
                      <td>{renderVal(t.schedule)}</td>

                      {/* 17. Is Package */}
                      <td>
                        {t.isPackage === 1 ? (
                          <span className="status-pill status-reportsready">Package</span>
                        ) : (
                          <span style={{ color: '#64748b' }}>Single</span>
                        )}
                      </td>

                      {/* 18. Package Test IDs */}
                      <td>{renderVal(t.packageTestIds)}</td>

                      {/* 19. Description */}
                      <td title={t.testDescription || ''}>
                        {t.testDescription ? (
                          <div style={{ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.testDescription}
                          </div>
                        ) : (
                          <span className="na-tag">NA</span>
                        )}
                      </td>

                      {/* 20. Clear Accessible Sticky Action Buttons */}
                      <td className="td-sticky-actions">
                        <div style={{ display: 'flex', gap: '6px', justifyContent: 'center' }}>
                          <button
                            className="btn-table-action"
                            style={{
                              background: templateMap[t.testId] ? '#dcfce7' : '#eef2ff',
                              color: templateMap[t.testId] ? '#15803d' : '#4338ca',
                              border: `1px solid ${templateMap[t.testId] ? '#86efac' : '#c7d2fe'}`,
                            }}
                            onClick={() => handleOpenTemplateModal(t)}
                            title="Upload PDF Report Template & configure report fields"
                          >
                            {templateMap[t.testId]?.templateMode === 'HEADER_FOOTER_MIDDLE' ? '🧩' : '📄'}{' '}
                            {templateMap[t.testId]
                              ? `${templateMap[t.testId].templateMode === 'HEADER_FOOTER_MIDDLE' ? 'H+M+F' : 'Template'} (${templateMap[t.testId].fieldCount || 0})`
                              : 'Template'}
                          </button>
                          <button
                            className="btn-table-edit"
                            onClick={() => handleOpenEdit(t)}
                            title="Edit test details"
                          >
                            ✏️ Edit
                          </button>
                          <button
                            className="btn-table-delete"
                            onClick={() => handleDelete(t)}
                            title="Delete test"
                          >
                            🗑️ Delete
                          </button>
                        </div>
                      </td>

                      {/* 1. Test ID */}
                      <td>
                        <strong style={{ color: '#0891b2', fontFamily: 'monospace' }}>#{t.testId}</strong>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Test Modal */}
      {modalOpen && (
        <div className="admin-modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '820px' }}>
            <div className="admin-modal-header">
              <h3>{editingTest ? `✏️ Edit Diagnostic Test #${editingTest.testId}` : '➕ Add New Diagnostic Test'}</h3>
              <button
                onClick={() => setModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSave}>
              <div className="admin-modal-body" style={{ maxHeight: '72vh', overflowY: 'auto' }}>
                {error && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 14px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem' }}>
                    {error}
                  </div>
                )}

                {/* Section 1: Basic Information */}
                <h4 style={{ margin: '0 0 10px', fontSize: '0.92rem', color: '#0891b2', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
                  📌 Basic Information
                </h4>
                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Test Name *</label>
                    <input
                      type="text"
                      required
                      className="admin-form-input"
                      placeholder="e.g. Complete Blood Count (CBC) with ESR"
                      value={form.testName}
                      onChange={(e) => setForm({ ...form, testName: e.target.value })}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Test Code</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. CBC101, LFT102"
                      value={form.testCode}
                      onChange={(e) => setForm({ ...form, testCode: e.target.value })}
                    />
                  </div>
                </div>

                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Category</label>
                    <input
                      type="text"
                      list="existing-categories-list"
                      className="admin-form-input"
                      placeholder="Type new or select existing (e.g. Biochemistry, Hematology, Vitamins)"
                      value={form.categoryName}
                      onChange={(e) => setForm({ ...form, categoryName: e.target.value })}
                    />
                    <datalist id="existing-categories-list">
                      {categories.filter((c) => c !== 'ALL').map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>
                  <div className="admin-form-group">
                    <label>Sample / Test Type</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. Blood, Serum, Urine"
                      value={form.testType}
                      onChange={(e) => setForm({ ...form, testType: e.target.value })}
                    />
                  </div>
                </div>

                <div className="admin-form-group">
                  <label>Description / Clinical Significance</label>
                  <textarea
                    rows={2}
                    className="admin-form-textarea"
                    placeholder="Brief description of the test and what it diagnoses..."
                    value={form.testDescription}
                    onChange={(e) => setForm({ ...form, testDescription: e.target.value })}
                  />
                </div>

                {/* Section 2: Pricing & Outsource Economics */}
                <h4 style={{ margin: '14px 0 10px', fontSize: '0.92rem', color: '#0891b2', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
                  💰 Pricing, Outsource & Benefit
                </h4>
                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Original MRP (₹)</label>
                    <input
                      type="number"
                      className="admin-form-input"
                      placeholder="e.g. 500"
                      value={form.testOriginalPrice}
                      onChange={(e) => setForm({ ...form, testOriginalPrice: e.target.value })}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Customer Discounted Price (₹) *</label>
                    <input
                      type="number"
                      required
                      className="admin-form-input"
                      placeholder="e.g. 350"
                      value={form.testDiscountedPrice}
                      onChange={(e) => setForm({ ...form, testDiscountedPrice: e.target.value })}
                    />
                  </div>
                </div>

                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Outsource Lab Name</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. Metropolis, Thyrocare"
                      value={form.outsourceLab}
                      onChange={(e) => setForm({ ...form, outsourceLab: e.target.value })}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Outsource Lab L-Price (₹)</label>
                    <input
                      type="number"
                      className="admin-form-input"
                      placeholder="e.g. 180"
                      value={form.outsourelabLprice}
                      onChange={(e) => setForm({ ...form, outsourelabLprice: e.target.value })}
                    />
                  </div>
                </div>

                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Outsource Lab B2B Price (₹)</label>
                    <input
                      type="number"
                      className="admin-form-input"
                      placeholder="e.g. 150"
                      value={form.outsourcelabB2b}
                      onChange={(e) => setForm({ ...form, outsourcelabB2b: e.target.value })}
                    />
                  </div>

                  {/* Benefit Live Preview */}
                  <div className="admin-form-group" style={{ display: 'flex', flexDirection: 'column', justifyContent: 'center' }}>
                    <label>Net Benefit / Profit Margin (₹)</label>
                    <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', padding: '8px 12px', borderRadius: '8px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.85rem', color: '#166534', fontWeight: 600 }}>
                        Discounted (₹{form.testDiscountedPrice || 0}) - B2B (₹{form.outsourcelabB2b || 0}) =
                      </span>
                      <strong style={{ fontSize: '1.05rem', color: formBenefit != null && formBenefit < 0 ? '#dc2626' : '#059669' }}>
                        {formBenefit != null ? `₹${formBenefit}` : '₹0'}
                      </strong>
                    </div>
                  </div>
                </div>

                {/* Section 3: Lab Operations & Logistics */}
                <h4 style={{ margin: '14px 0 10px', fontSize: '0.92rem', color: '#0891b2', borderBottom: '1px solid #e2e8f0', paddingBottom: '4px' }}>
                  🧪 Lab Operations & Logistics
                </h4>
                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Turnaround / Report Time</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. 12 Hours, 24 Hours"
                      value={form.testReportTime}
                      onChange={(e) => setForm({ ...form, testReportTime: e.target.value })}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Collection Tube / Vial</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. EDTA (Purple), SST (Yellow)"
                      value={form.collectionTube}
                      onChange={(e) => setForm({ ...form, collectionTube: e.target.value })}
                    />
                  </div>
                </div>

                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Methodology / Technology</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. CLIA, Photometric, HPLC"
                      value={form.method}
                      onChange={(e) => setForm({ ...form, method: e.target.value })}
                    />
                  </div>
                  <div className="admin-form-group">
                    <label>Schedule / Frequency</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. Daily, Mon & Thu"
                      value={form.schedule}
                      onChange={(e) => setForm({ ...form, schedule: e.target.value })}
                    />
                  </div>
                </div>

                <div className="admin-form-row-2">
                  <div className="admin-form-group">
                    <label>Availability Status</label>
                    <select
                      className="admin-form-select"
                      value={form.testAvailability}
                      onChange={(e) => setForm({ ...form, testAvailability: Number(e.target.value) })}
                    >
                      <option value={1}>Available for Booking (Active)</option>
                      <option value={0}>Disabled / Unavailable</option>
                    </select>
                  </div>
                  <div className="admin-form-group">
                    <label>Is Package?</label>
                    <select
                      className="admin-form-select"
                      value={form.isPackage}
                      onChange={(e) => setForm({ ...form, isPackage: Number(e.target.value) })}
                    >
                      <option value={0}>No (Individual Diagnostic Test)</option>
                      <option value={1}>Yes (Diagnostic Health Package)</option>
                    </select>
                  </div>
                </div>

                {form.isPackage === 1 && (
                  <div className="admin-form-group">
                    <label>Package Sub-Test IDs (Comma Separated)</label>
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. 101, 102, 103"
                      value={form.packageTestIds}
                      onChange={(e) => setForm({ ...form, packageTestIds: e.target.value })}
                    />
                  </div>
                )}
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={loading}
                >
                  {loading ? 'Saving…' : editingTest ? 'Update Test' : 'Create Test'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Excel Upload Modal */}
      {bulkModalOpen && (
        <div className="admin-modal-overlay" onClick={() => !bulkLoading && setBulkModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '720px' }}>
            <div className="admin-modal-header">
              <h3>📊 Bulk Import Tests via Excel</h3>
              <button
                disabled={bulkLoading}
                onClick={() => setBulkModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>

            <div className="admin-modal-body">
              <div
                style={{
                  background: '#f8fafc',
                  border: '1px solid #e2e8f0',
                  padding: '12px 16px',
                  borderRadius: '8px',
                  fontSize: '0.85rem',
                  color: '#475569',
                  marginBottom: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: '8px',
                }}
              >
                <div>
                  <strong>Need the Excel format?</strong> Download our pre-formatted sample spreadsheet, fill in your tests, and upload it here.
                </div>
                <button
                  type="button"
                  onClick={handleDownloadTemplate}
                  className="btn-admin-action btn-secondary-action"
                  style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                >
                  📥 Download Template
                </button>
              </div>

              {bulkError && (
                <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 14px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem' }}>
                  {bulkError}
                </div>
              )}

              {bulkSuccess && (
                <div style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', color: '#16a34a', padding: '10px 14px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem', fontWeight: 600 }}>
                  {bulkSuccess}
                </div>
              )}

              {/* Dropzone */}
              <input
                type="file"
                ref={fileInputRef}
                accept=".xlsx, .xls"
                onChange={handleFileSelect}
                style={{ display: 'none' }}
              />

              <div
                className="excel-dropzone"
                onClick={() => !bulkLoading && fileInputRef.current?.click()}
              >
                <span className="excel-dropzone-icon">📑</span>
                {selectedFile ? (
                  <div>
                    <strong style={{ color: '#0f172a', fontSize: '1rem' }}>{selectedFile.name}</strong>
                    <div style={{ color: '#64748b', fontSize: '0.82rem', marginTop: '4px' }}>
                      {(selectedFile.size / 1024).toFixed(1)} KB • Click to change file
                    </div>
                  </div>
                ) : (
                  <div>
                    <strong style={{ color: '#0f172a', fontSize: '0.95rem' }}>Click to browse Excel catalog (.xlsx / .xls)</strong>
                    <div style={{ color: '#64748b', fontSize: '0.82rem', marginTop: '4px' }}>
                      Supports all 18 standard diagnostic parameters matching NationalsLab catalog
                    </div>
                  </div>
                )}
              </div>

              {/* Live Preview Table */}
              {parsedTests.length > 0 && (
                <div className="excel-preview-box">
                  <div className="excel-preview-header">
                    <span>Preview ({parsedTests.length} tests found in sheet)</span>
                    <span style={{ color: '#059669', fontSize: '0.78rem' }}>✓ Header validated</span>
                  </div>
                  <div className="excel-preview-table-wrap">
                    <table className="admin-table admin-table-dense">
                      <thead>
                        <tr>
                          <th>#</th>
                          <th>Test Name</th>
                          <th>Original MRP</th>
                          <th>Discounted Price</th>
                          <th>Category</th>
                          <th>Sample Type</th>
                          <th>Outsource Lab</th>
                          <th>B2B Price</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedTests.map((row, idx) => (
                          <tr key={idx}>
                            <td>{idx + 1}</td>
                            <td><strong>{row[0] || '—'}</strong></td>
                            <td>₹{row[1] || '0'}</td>
                            <td style={{ color: '#059669', fontWeight: 700 }}>₹{row[2] || '0'}</td>
                            <td>{row[3] || 'General'}</td>
                            <td>{row[5] || 'Blood'}</td>
                            <td>{row[15] || 'NA'}</td>
                            <td>{row[17] != null ? `₹${row[17]}` : 'NA'}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-admin-action btn-secondary-action"
                disabled={bulkLoading}
                onClick={() => setBulkModalOpen(false)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="btn-admin-action btn-purple-action"
                disabled={bulkLoading || !selectedFile}
                onClick={handleExecuteBulkUpload}
              >
                {bulkLoading
                  ? 'Importing Tests…'
                  : selectedFile
                    ? `Import ${parsedTests.length || ''} Tests`
                    : 'Select Excel File'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Report Template PDF & Auto-Fields Modal */}
      {templateModalOpen && templateTargetTest && (
        <div
          className="admin-modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !templateUploading && !templateSaving) {
              setTemplateModalOpen(false);
            }
          }}
        >
          <div
            className="admin-modal-box admin-modal-box--fixed-chrome"
            style={{ maxWidth: '880px' }}
          >
            <div className="admin-modal-header">
              <div>
                <h3>📄 Report Template PDF — {templateTargetTest.testName}</h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Upload a fillable PDF template (auto-extracts fields) or static PDF + configure result fields & QR verification box.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setTemplateModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <div className="admin-modal-body" style={{ gap: '1rem' }}>
              {templateError && (
                <div style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '0.88rem' }}>
                  ⚠️ {templateError}
                </div>
              )}
              {templateSuccess && (
                <div style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#dcfce7', color: '#166534', fontSize: '0.88rem' }}>
                  {templateSuccess}
                </div>
              )}

              {templateLoading ? (
                <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                  Loading report template configuration…
                </div>
              ) : (
                <>
                  {/* Template Reporting Mode Switcher */}
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
                    <button
                      type="button"
                      onClick={() => setTemplateMode('FULL_TEMPLATE')}
                      style={{
                        textAlign: 'left',
                        padding: '0.75rem 0.9rem',
                        borderRadius: '10px',
                        border: templateMode === 'FULL_TEMPLATE' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                        background: templateMode === 'FULL_TEMPLATE' ? '#e0f2fe' : '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                        📄 Entire Template PDF (Standard)
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '2px' }}>
                        Single complete A4 PDF with header, test body, and footer included.
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => setTemplateMode('HEADER_FOOTER_MIDDLE')}
                      style={{
                        textAlign: 'left',
                        padding: '0.75rem 0.9rem',
                        borderRadius: '10px',
                        border: templateMode === 'HEADER_FOOTER_MIDDLE' ? '2px solid #0284c7' : '1px solid #cbd5e1',
                        background: templateMode === 'HEADER_FOOTER_MIDDLE' ? '#e0f2fe' : '#ffffff',
                        cursor: 'pointer',
                      }}
                    >
                      <div style={{ fontWeight: 800, fontSize: '0.88rem', color: '#0f172a' }}>
                        🧩 Header + Middle + Footer Mode
                      </div>
                      <div style={{ fontSize: '0.76rem', color: '#475569', marginTop: '2px' }}>
                        Reuses your Lab Header &amp; Footer (uploaded once) + Middle PDF with test variables.
                      </div>
                    </button>
                  </div>

                  {/* Lab Header & Footer Quick Status / Upload Strip (for Modular Mode) */}
                  {templateMode === 'HEADER_FOOTER_MIDDLE' && (
                    <div style={{ background: '#f0f9ff', padding: '0.85rem 1rem', borderRadius: '10px', border: '1px solid #bae6fd' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '6px', marginBottom: '0.55rem' }}>
                        <strong style={{ fontSize: '0.85rem', color: '#0369a1' }}>
                          🏥 Shared Lab Header &amp; Footer (Uploaded Once Per Lab)
                        </strong>
                        <span style={{ fontSize: '0.73rem', color: '#0284c7', fontWeight: 600 }}>
                          Ideal: Header 210×40 mm (2480×472 px) • Footer 210×22 mm (2480×260 px)
                        </span>
                      </div>

                      <input ref={modalHeaderInputRef} type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={(e) => handleModalChromeUpload('header', e)} />
                      <input ref={modalFooterInputRef} type="file" accept="image/*,application/pdf" style={{ display: 'none' }} onChange={(e) => handleModalChromeUpload('footer', e)} />

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.7rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #e2e8f0', gap: '8px' }}>
                          <div style={{ fontSize: '0.78rem' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>Report Header</div>
                            <div style={{ color: currentLab?.reportHeaderUrl ? '#15803d' : '#d97706', fontWeight: 600 }}>
                              {currentLab?.reportHeaderUrl ? '✓ Uploaded' : '⚠️ Not uploaded yet'}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-table-action btn-view"
                            disabled={!!chromeUploading}
                            onClick={() => modalHeaderInputRef.current?.click()}
                          >
                            {chromeUploading === 'header' ? '⏳…' : currentLab?.reportHeaderUrl ? 'Replace Header' : 'Upload Header'}
                          </button>
                        </div>

                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fff', padding: '0.55rem 0.75rem', borderRadius: '8px', border: '1px solid #e2e8f0', gap: '8px' }}>
                          <div style={{ fontSize: '0.78rem' }}>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>Report Footer</div>
                            <div style={{ color: currentLab?.reportFooterUrl ? '#15803d' : '#d97706', fontWeight: 600 }}>
                              {currentLab?.reportFooterUrl ? '✓ Uploaded' : '⚠️ Not uploaded yet'}
                            </div>
                          </div>
                          <button
                            type="button"
                            className="btn-table-action btn-view"
                            disabled={!!chromeUploading}
                            onClick={() => modalFooterInputRef.current?.click()}
                          >
                            {chromeUploading === 'footer' ? '⏳…' : currentLab?.reportFooterUrl ? 'Replace Footer' : 'Upload Footer'}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Upload PDF Box */}
                  <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
                    <div>
                      <div style={{ fontWeight: 700, color: '#0f172a', fontSize: '0.92rem' }}>
                        {templateData?.exists
                          ? (templateMode === 'HEADER_FOOTER_MIDDLE' ? '✅ Middle Template PDF Configured (Header + Middle + Footer)' : '✅ Template PDF Configured')
                          : (templateMode === 'HEADER_FOOTER_MIDDLE' ? 'Upload Middle Body Template PDF' : 'Upload Test Report Template PDF')}
                      </div>
                      <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: '4px' }}>
                        {templateData?.exists
                          ? `${templateData.pageCount || 1} page(s) • ${Math.round(templateData.pageWidth || 595)} × ${Math.round(templateData.pageHeight || 842)} pt • ${templateData.hasAcroform ? 'AcroForm Fields Detected' : 'Static PDF Mode'}`
                          : (templateMode === 'HEADER_FOOTER_MIDDLE'
                            ? 'Upload only the middle body PDF with test variables/table. Lab Header & Footer wrap every page automatically.'
                            : 'Supports fillable PDF forms (AcroForm) with instant field extraction or static PDFs.')}
                      </div>
                      {templateData?.templatePdfUrl && (
                        <a
                          href={templateData.templatePdfUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          style={{ display: 'inline-block', marginTop: '6px', fontSize: '0.82rem', fontWeight: 600, color: '#0891b2' }}
                        >
                          View Uploaded {templateMode === 'HEADER_FOOTER_MIDDLE' ? 'Middle ' : ''}Template PDF ↗
                        </a>
                      )}
                    </div>

                    <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                      <input
                        ref={templatePdfInputRef}
                        type="file"
                        accept="application/pdf"
                        onChange={handleUploadTemplatePdf}
                        style={{ display: 'none' }}
                      />
                      <button
                        type="button"
                        className="btn-admin-action btn-primary-action"
                        disabled={templateUploading}
                        onClick={() => templatePdfInputRef.current?.click()}
                      >
                        {templateUploading
                          ? 'Inspecting PDF…'
                          : templateData?.exists
                            ? (templateMode === 'HEADER_FOOTER_MIDDLE' ? '🔄 Replace Middle PDF' : '🔄 Replace Template PDF')
                            : (templateMode === 'HEADER_FOOTER_MIDDLE' ? '📤 Upload Middle Template PDF' : '📤 Upload Template PDF')}
                      </button>
                      {templateData?.exists && (
                        <>
                          <button
                            type="button"
                            className="btn-admin-action btn-secondary-action"
                            disabled={templateUploading || templateSaving}
                            onClick={handleRescanTemplatePdf}
                            title="Re-scan uploaded PDF for AcroForm, header fields, and result tables"
                          >
                            🔍 Re-Scan Fields
                          </button>
                          <button
                            type="button"
                            className="btn-admin-action"
                            style={{ background: '#fee2e2', color: '#dc2626', border: '1px solid #fca5a5' }}
                            disabled={templateSaving}
                            onClick={handleDeleteTemplateConfig}
                          >
                            Remove
                          </button>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Fields & Visual Click-to-Place Editor */}
                  {templateData?.exists && (
                    <>
                      {/* Interactive Visual PDF Click-to-Place Editor */}
                      <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', flexWrap: 'wrap', gap: '8px' }}>
                          <div>
                            <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#1e293b' }}>
                              🖼️ Visual PDF Layout &amp; Click-to-Place Editor
                            </h4>
                            <span style={{ fontSize: '0.77rem', color: '#64748b' }}>
                              Works with both AcroForm PDFs and flat/static PDFs (Canva/Word). Click &quot;📍 Place&quot; on any field or QR, then click on the PDF below.
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: '6px', alignItems: 'center' }}>
                            {(templateData.pageCount || 1) > 1 && (
                              <div style={{ display: 'flex', gap: '4px', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  className="admin-date-chip"
                                  disabled={previewPage <= 1}
                                  onClick={() => setPreviewPage((p) => Math.max(1, p - 1))}
                                >
                                  ◀
                                </button>
                                <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#334155' }}>
                                  Page {previewPage} / {templateData.pageCount}
                                </span>
                                <button
                                  type="button"
                                  className="admin-date-chip"
                                  disabled={previewPage >= (templateData.pageCount || 1)}
                                  onClick={() => setPreviewPage((p) => Math.min(templateData.pageCount || 1, p + 1))}
                                >
                                  ▶
                                </button>
                              </div>
                            )}
                            <button
                              type="button"
                              className="admin-date-chip"
                              onClick={() => setShowVisualEditor((v) => !v)}
                            >
                              {showVisualEditor ? 'Hide Preview' : 'Show Visual PDF Preview'}
                            </button>
                          </div>
                        </div>

                        {placementTarget.type !== 'none' && (
                          <div style={{ marginBottom: '0.65rem', padding: '0.6rem 0.9rem', borderRadius: '8px', background: '#eef2ff', border: '1px solid #6366f1', color: '#3730a3', fontSize: '0.83rem', fontWeight: 700, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                            <span>
                              🎯 Click anywhere on the PDF page below to place{' '}
                              {placementTarget.type === 'qr'
                                ? 'the Verification QR Code'
                                : `"${templateFields[placementTarget.fieldIndex]?.label || templateFields[placementTarget.fieldIndex]?.fieldKey || 'Field'}"`}
                            </span>
                            <button
                              type="button"
                              onClick={() => setPlacementTarget({ type: 'none', fieldIndex: -1 })}
                              style={{ background: '#fff', border: '1px solid #a5b4fc', borderRadius: '6px', padding: '3px 8px', cursor: 'pointer', fontSize: '0.76rem', color: '#4338ca', fontWeight: 700 }}
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        {showVisualEditor && (
                          <div style={{ display: 'flex', justifyContent: 'center', background: '#e2e8f0', padding: '0.75rem', borderRadius: '8px', overflow: 'auto', maxHeight: '420px' }}>
                            <div
                              onClick={handlePdfPreviewClick}
                              style={{
                                position: 'relative',
                                width: '100%',
                                maxWidth: '520px',
                                cursor: placementTarget.type !== 'none' ? 'crosshair' : 'default',
                                boxShadow: '0 8px 24px rgba(15, 23, 42, 0.18)',
                                background: '#fff',
                                userSelect: 'none',
                              }}
                            >
                              <img
                                src={getTemplatePreviewUrl(templateTargetTest.testId, previewPage, previewCacheBust)}
                                alt={`Template Page ${previewPage}`}
                                style={{ display: 'block', width: '100%', height: 'auto', pointerEvents: 'none' }}
                              />

                              {/* Placed Field Pins */}
                              {templateFields.map((f, idx) => {
                                const fPage = parseInt(f.page, 10) || 1;
                                const fx = parseFloat(f.x);
                                const fy = parseFloat(f.y);
                                if (fPage !== previewPage || isNaN(fx) || isNaN(fy)) return null;
                                const leftPct = (fx / (templateData.pageWidth || 595)) * 100;
                                const topPct = (fy / (templateData.pageHeight || 842)) * 100;
                                const isPlacingThis = placementTarget.type === 'field' && placementTarget.fieldIndex === idx;
                                return (
                                  <button
                                    key={`pin_${f.fieldKey}_${idx}`}
                                    type="button"
                                    onClick={(ev) => {
                                      ev.stopPropagation();
                                      setPlacementTarget({ type: 'field', fieldIndex: idx });
                                    }}
                                    title="Click to reposition this field"
                                    style={{
                                      position: 'absolute',
                                      left: `${leftPct}%`,
                                      top: `${topPct}%`,
                                      background: isPlacingThis ? '#4f46e5' : 'rgba(14, 165, 233, 0.9)',
                                      color: '#fff',
                                      border: '1px solid #fff',
                                      borderRadius: '4px',
                                      padding: '1px 5px',
                                      fontSize: '10px',
                                      fontWeight: 700,
                                      whiteSpace: 'nowrap',
                                      cursor: 'pointer',
                                      boxShadow: '0 1px 4px rgba(0,0,0,0.25)',
                                    }}
                                  >
                                    {f.label || f.fieldKey}
                                  </button>
                                );
                              })}

                              {/* QR Placement Box Overlay */}
                              {templateQrConfig.enabled !== false && (parseInt(templateQrConfig.page, 10) || 1) === previewPage && (
                                <div
                                  onClick={(ev) => {
                                    ev.stopPropagation();
                                    setPlacementTarget({ type: 'qr', fieldIndex: -1 });
                                  }}
                                  title="Click to reposition QR Code"
                                  style={{
                                    position: 'absolute',
                                    left: `${((parseFloat(templateQrConfig.x) || 493) / (templateData.pageWidth || 595)) * 100}%`,
                                    top: `${((parseFloat(templateQrConfig.y) || 738) / (templateData.pageHeight || 842)) * 100}%`,
                                    width: `${((parseFloat(templateQrConfig.size) || 74) / (templateData.pageWidth || 595)) * 100}%`,
                                    height: `${((parseFloat(templateQrConfig.size) || 74) / (templateData.pageHeight || 842)) * 100}%`,
                                    border: '2px dashed #10b981',
                                    background: 'rgba(16, 185, 129, 0.18)',
                                    borderRadius: '4px',
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    color: '#065f46',
                                    fontSize: '10px',
                                    fontWeight: 800,
                                    cursor: 'pointer',
                                  }}
                                >
                                  QR
                                </div>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                          <div>
                            <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#1e293b' }}>
                              Report Fields ({templateFields.length})
                            </h4>
                            <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              Fields marked with an Auto-Fill Source populate automatically from order/patient data.
                            </span>
                          </div>
                          <button
                            type="button"
                            className="btn-admin-action btn-secondary-action"
                            onClick={handleAddCustomTemplateField}
                            style={{ padding: '6px 12px', fontSize: '0.8rem' }}
                          >
                            ➕ Add Field &amp; Place
                          </button>
                        </div>

                        {templateFields.length === 0 ? (
                          <div style={{ padding: '1rem', textAlign: 'center', background: '#fff', borderRadius: '8px', border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '0.84rem' }}>
                            No fields configured yet. Click <strong>&quot;Add Field &amp; Place&quot;</strong> above, then click on the PDF preview to place fields for test values.
                          </div>
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                            {templateFields.map((f, idx) => {
                              const isPlacing = placementTarget.type === 'field' && placementTarget.fieldIndex === idx;
                              return (
                                <div
                                  key={`${f.fieldKey}_${idx}`}
                                  style={{
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '6px',
                                    background: isPlacing ? '#eef2ff' : '#fff',
                                    padding: '10px',
                                    borderRadius: '8px',
                                    border: isPlacing ? '1.5px solid #4f46e5' : '1px solid #e2e8f0',
                                  }}
                                >
                                  {/* Row 1: Identity, Label, Type, Auto-Fill, Actions */}
                                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1.25fr 0.75fr 1fr auto auto', gap: '6px', alignItems: 'center' }}>
                                    <input
                                      type="text"
                                      className="admin-form-input"
                                      style={{ padding: '6px 8px', fontSize: '0.8rem', minWidth: 0 }}
                                      placeholder="Field Key"
                                      value={f.fieldKey || ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { fieldKey: e.target.value })}
                                      title="PDF Field Name / Key"
                                    />
                                    <input
                                      type="text"
                                      className="admin-form-input"
                                      style={{ padding: '6px 8px', fontSize: '0.8rem', minWidth: 0 }}
                                      placeholder="Display Label"
                                      value={f.label || ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { label: e.target.value })}
                                      title="Label shown in Admin Form"
                                    />
                                    <select
                                      className="admin-form-input"
                                      style={{ padding: '6px 8px', fontSize: '0.8rem', minWidth: 0 }}
                                      value={f.fieldType || 'text'}
                                      onChange={(e) => handleUpdateFieldItem(idx, { fieldType: e.target.value })}
                                      title="Input Type"
                                    >
                                      <option value="text">Text</option>
                                      <option value="textarea">Notes</option>
                                      <option value="checkbox">Checkbox</option>
                                    </select>
                                    <select
                                      className="admin-form-input"
                                      style={{ padding: '6px 8px', fontSize: '0.8rem', minWidth: 0 }}
                                      value={f.autoFillSource || ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { autoFillSource: e.target.value })}
                                      title="Auto-fill from Order/Patient"
                                    >
                                      <option value="">Manual Input</option>
                                      <option value="patient_name">Patient Name</option>
                                      <option value="age_gender">Age / Gender</option>
                                      <option value="age">Age</option>
                                      <option value="dob">Date of Birth (DOB)</option>
                                      <option value="gender">Gender</option>
                                      <option value="mobile">Mobile</option>
                                      <option value="referring_doctor">Referring Doctor</option>
                                      <option value="order_id">Order ID</option>
                                      <option value="collected_at">Collected Time</option>
                                      <option value="received_at">Received Time</option>
                                      <option value="reported_at">Reported Time</option>
                                      <option value="date">Order Date</option>
                                      <option value="collection_type">Collection Type</option>
                                      <option value="lab_id">Lab ID / Client Name</option>
                                      <option value="lab_name">Lab Name</option>
                                      <option value="test_name">Test Name</option>
                                      <option value="address">Address</option>
                                    </select>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setShowVisualEditor(true);
                                        setPreviewPage(parseInt(f.page, 10) || 1);
                                        setPlacementTarget(isPlacing ? { type: 'none', fieldIndex: -1 } : { type: 'field', fieldIndex: idx });
                                      }}
                                      style={{
                                        background: isPlacing ? '#4f46e5' : '#e0f2fe',
                                        color: isPlacing ? '#fff' : '#0369a1',
                                        border: 'none',
                                        borderRadius: '6px',
                                        padding: '6px 10px',
                                        cursor: 'pointer',
                                        fontWeight: 700,
                                        fontSize: '0.75rem',
                                        whiteSpace: 'nowrap',
                                      }}
                                      title="Click PDF preview to place this field"
                                    >
                                      {isPlacing ? 'Click PDF…' : '📍 Place'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveFieldItem(idx)}
                                      style={{ background: '#fee2e2', color: '#dc2626', border: 'none', borderRadius: '6px', padding: '6px 9px', cursor: 'pointer', fontWeight: 700 }}
                                      title="Delete field"
                                    >
                                      ✕
                                    </button>
                                  </div>

                                  {/* Row 2: Unit, Normal Range, Page, X, Y, Sample Masking */}
                                  <div style={{ display: 'grid', gridTemplateColumns: '0.8fr 1.2fr 0.45fr 0.55fr 0.55fr auto', gap: '6px', alignItems: 'center' }}>
                                    <input
                                      type="text"
                                      className="admin-form-input"
                                      style={{ padding: '5px 8px', fontSize: '0.76rem', minWidth: 0 }}
                                      placeholder="Unit (e.g. ng/dL)"
                                      value={f.unit || ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { unit: e.target.value })}
                                      title="Unit"
                                    />
                                    <input
                                      type="text"
                                      className="admin-form-input"
                                      style={{ padding: '5px 8px', fontSize: '0.76rem', minWidth: 0 }}
                                      placeholder="Reference Range (e.g. 80 - 200)"
                                      value={f.normalRange || ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { normalRange: e.target.value })}
                                      title="Normal Reference Range"
                                    />
                                    <input
                                      type="number"
                                      className="admin-form-input"
                                      style={{ padding: '5px 6px', fontSize: '0.76rem', minWidth: 0 }}
                                      placeholder="Pg"
                                      value={f.page ?? 1}
                                      onChange={(e) => handleUpdateFieldItem(idx, { page: e.target.value })}
                                      title="PDF Page (1-based)"
                                    />
                                    <input
                                      type="number"
                                      className="admin-form-input"
                                      style={{ padding: '5px 6px', fontSize: '0.76rem', minWidth: 0 }}
                                      placeholder="X (pt)"
                                      value={f.x ?? ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { x: e.target.value })}
                                      title="PDF X coordinate"
                                    />
                                    <input
                                      type="number"
                                      className="admin-form-input"
                                      style={{ padding: '5px 6px', fontSize: '0.76rem', minWidth: 0 }}
                                      placeholder="Y (pt)"
                                      value={f.y ?? ''}
                                      onChange={(e) => handleUpdateFieldItem(idx, { y: e.target.value })}
                                      title="PDF Y coordinate from top"
                                    />
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.74rem', color: '#475569', whiteSpace: 'nowrap', cursor: 'pointer' }} title="White-mask existing sample text on template PDF before writing new value">
                                      <input
                                        type="checkbox"
                                        checked={Boolean(f.maskOriginal)}
                                        onChange={(e) => handleUpdateFieldItem(idx, { maskOriginal: e.target.checked })}
                                      />
                                      Overwrite Sample
                                    </label>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* QR Code Position Config */}
                      <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.65rem', flexWrap: 'wrap', gap: '8px' }}>
                          <div>
                            <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', fontWeight: 700, color: '#1e293b', cursor: 'pointer' }}>
                              <input
                                type="checkbox"
                                checked={templateQrConfig.enabled !== false}
                                onChange={(e) => setTemplateQrConfig((p) => ({ ...p, enabled: e.target.checked }))}
                              />
                              Embed QR Code Linking to NationalsLab Website Report
                            </label>
                            {templateQrConfig.detectedExistingQr && (
                              <span style={{ display: 'inline-block', marginTop: '4px', fontSize: '0.75rem', fontWeight: 700, color: '#047857', background: '#d1fae5', padding: '2px 8px', borderRadius: '999px' }}>
                                ✓ Auto-detected existing QR on sample PDF (Page {templateQrConfig.page || 1}, X:{templateQrConfig.x}, Y:{templateQrConfig.y}) — will replace automatically
                              </span>
                            )}
                          </div>

                          <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                            <button
                              type="button"
                              className={`admin-date-chip ${placementTarget.type === 'qr' ? 'selected' : ''}`}
                              onClick={() => {
                                setShowVisualEditor(true);
                                setPlacementTarget(placementTarget.type === 'qr' ? { type: 'none', fieldIndex: -1 } : { type: 'qr', fieldIndex: -1 });
                              }}
                            >
                              {placementTarget.type === 'qr' ? 'Click PDF to Place QR…' : '📍 Click PDF to Place QR'}
                            </button>
                            <button
                              type="button"
                              className="admin-date-chip"
                              onClick={() =>
                                setTemplateQrConfig((p) => ({
                                  ...p,
                                  page: 1,
                                  x: Math.max(20, Math.round((templateData.pageWidth || 595) - (p.size || 74) - 28)),
                                  y: Math.max(20, Math.round((templateData.pageHeight || 842) - (p.size || 74) - 32)),
                                }))
                              }
                            >
                              Bottom-Right
                            </button>
                            <button
                              type="button"
                              className="admin-date-chip"
                              onClick={() =>
                                setTemplateQrConfig((p) => ({
                                  ...p,
                                  page: 1,
                                  x: Math.max(20, Math.round((templateData.pageWidth || 595) - (p.size || 74) - 28)),
                                  y: 28,
                                }))
                              }
                            >
                              Top-Right
                            </button>
                            <button
                              type="button"
                              className="admin-date-chip"
                              onClick={() =>
                                setTemplateQrConfig((p) => ({
                                  ...p,
                                  page: 1,
                                  x: 28,
                                  y: Math.max(20, Math.round((templateData.pageHeight || 842) - (p.size || 74) - 32)),
                                }))
                              }
                            >
                              Bottom-Left
                            </button>
                          </div>
                        </div>

                        {templateQrConfig.enabled !== false && (
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '0.75rem' }}>
                            <div className="admin-form-group" style={{ margin: 0 }}>
                              <label style={{ fontSize: '0.76rem' }}>QR Page</label>
                              <input
                                type="number"
                                className="admin-form-input"
                                value={templateQrConfig.page ?? 1}
                                onChange={(e) => setTemplateQrConfig((p) => ({ ...p, page: e.target.value }))}
                              />
                            </div>
                            <div className="admin-form-group" style={{ margin: 0 }}>
                              <label style={{ fontSize: '0.76rem' }}>X (pt)</label>
                              <input
                                type="number"
                                className="admin-form-input"
                                value={templateQrConfig.x ?? 493}
                                onChange={(e) => setTemplateQrConfig((p) => ({ ...p, x: e.target.value }))}
                              />
                            </div>
                            <div className="admin-form-group" style={{ margin: 0 }}>
                              <label style={{ fontSize: '0.76rem' }}>Y from Top (pt)</label>
                              <input
                                type="number"
                                className="admin-form-input"
                                value={templateQrConfig.y ?? 738}
                                onChange={(e) => setTemplateQrConfig((p) => ({ ...p, y: e.target.value }))}
                              />
                            </div>
                            <div className="admin-form-group" style={{ margin: 0 }}>
                              <label style={{ fontSize: '0.76rem' }}>Size (pt)</label>
                              <input
                                type="number"
                                className="admin-form-input"
                                value={templateQrConfig.size ?? 74}
                                onChange={(e) => setTemplateQrConfig((p) => ({ ...p, size: e.target.value }))}
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    </>
                  )}
                </>
              )}
            </div>

            <div className="admin-modal-footer">
              <button
                type="button"
                className="btn-admin-action btn-secondary-action"
                onClick={() => setTemplateModalOpen(false)}
              >
                Close
              </button>
              {templateData?.exists && (
                <button
                  type="button"
                  className="btn-admin-action btn-primary-action"
                  disabled={templateSaving}
                  onClick={handleSaveTemplateConfig}
                >
                  {templateSaving ? 'Saving…' : '💾 Save Fields & QR Settings'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminTestsTab;
