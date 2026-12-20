import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  updateOrderStatus,
  confirmOrderPayment,
  verifyOrderOtp,
  rescheduleOrder,
  uploadFile,
  getAvailableSlotsByDate,
  getOrderReportSchema,
  generateOrderReport,
  downloadOrderInvoice,
  shareOrderPdfOnWhatsApp,
  LAB_ID,
} from '../services/api';
import { formatAgeDisplay } from '../utils/ageUtils';

const AdminOrdersTab = ({ orders = [], agents = [], tests = [], slots = [], currentLab, onRefresh, onNavigateTab, onEditOrderInDesk }) => {
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [sortBy, setSortBy] = useState('newest');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [detailsModalOpen, setDetailsModalOpen] = useState(false);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [otpModalOpen, setOtpModalOpen] = useState(false);
  const [paymentModalOrder, setPaymentModalOrder] = useState(null);
  const [payAmountInput, setPayAmountInput] = useState('');
  const [payModeInput, setPayModeInput] = useState('CASH');
  const [payError, setPayError] = useState('');
  const [paySubmitting, setPaySubmitting] = useState(false);

  // Hover "More" dropdown state & WhatsApp PDF sharing state
  const [openMoreOrderId, setOpenMoreOrderId] = useState(null);
  const [moreMenuPos, setMoreMenuPos] = useState({ top: 0, right: 24, openUp: false });
  const moreCloseTimerRef = useRef(null);
  const [waShareNotice, setWaShareNotice] = useState('');
  const [waSharingKey, setWaSharingKey] = useState('');

  useEffect(() => {
    const closeMenu = () => setOpenMoreOrderId(null);
    window.addEventListener('scroll', closeMenu, true);
    return () => {
      window.removeEventListener('scroll', closeMenu, true);
      if (moreCloseTimerRef.current) clearTimeout(moreCloseTimerRef.current);
    };
  }, []);

  const cancelCloseMoreMenu = () => {
    if (moreCloseTimerRef.current) {
      clearTimeout(moreCloseTimerRef.current);
      moreCloseTimerRef.current = null;
    }
  };

  const scheduleCloseMoreMenu = () => {
    cancelCloseMoreMenu();
    moreCloseTimerRef.current = setTimeout(() => {
      setOpenMoreOrderId(null);
    }, 160);
  };

  const handleOpenMoreMenu = (ord, anchorEl) => {
    cancelCloseMoreMenu();
    if (anchorEl) {
      const rect = anchorEl.getBoundingClientRect();
      const approxMenuHeight = 320;
      const spaceBelow = window.innerHeight - rect.bottom;
      const openUp = spaceBelow < approxMenuHeight && rect.top > approxMenuHeight * 0.65;
      setMoreMenuPos({
        top: openUp ? rect.top - 4 : rect.bottom + 4,
        right: Math.max(12, window.innerWidth - rect.right),
        openUp,
      });
    }
    setOpenMoreOrderId(ord.orderId);
  };

  const handleShareWhatsAppPdf = async (ord, type, overrideReportUrl = null) => {
    if (!ord) return;
    const key = `${ord.orderId}_${type}`;
    setWaSharingKey(key);
    setWaShareNotice('');
    try {
      const res = await shareOrderPdfOnWhatsApp({
        orderId: ord.orderId,
        mobile: ord.mobile,
        fullname: ord.fullname || 'Patient',
        labName: currentLab?.labName || 'NationalsLab',
        type,
        reportUrl: overrideReportUrl || ord.reportUrl,
      });
      if (res?.method === 'download-and-chat') {
        setWaShareNotice(
          `Downloaded ${res.filename} for Order #${ord.orderId} and opened WhatsApp chat — drop or attach the downloaded PDF file into the chat.`
        );
      }
    } catch (err) {
      alert(err?.message || `Could not share ${type} PDF on WhatsApp`);
    } finally {
      setWaSharingKey('');
    }
  };

  // Dynamic Lab Report Generator Modal State
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [reportSchema, setReportSchema] = useState(null);
  const [reportValuesByTest, setReportValuesByTest] = useState({});
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [generateSuccessUrl, setGenerateSuccessUrl] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);

  // Assignment form state
  const [assignedAgentName, setAssignedAgentName] = useState('');
  const [assignedAgentPhone, setAssignedAgentPhone] = useState('');

  // Report upload state
  const [reportFile, setReportFile] = useState(null);
  const [uploadingReport, setUploadingReport] = useState(false);

  // OTP & Reschedule state
  const [inputOtp, setInputOtp] = useState('');
  const [rescheduleModalOpen, setRescheduleModalOpen] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleSlotId, setRescheduleSlotId] = useState('');
  const [rescheduleSlotTime, setRescheduleSlotTime] = useState('');
  const [rescheduleSlots, setRescheduleSlots] = useState([]);
  const [rescheduleSlotsLoading, setRescheduleSlotsLoading] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const handleOpenGenerateReportModal = async (ord) => {
    setSelectedOrder(ord);
    setReportSchema(null);
    setReportValuesByTest({});
    setGenerateError('');
    setGenerateSuccessUrl('');
    setPreviewOpen(false);
    setGenerateModalOpen(true);
    setSchemaLoading(true);
    try {
      const schema = await getOrderReportSchema(ord.orderId);
      setReportSchema(schema);
      const initVals = {};
      (schema?.tests || []).forEach((t) => {
        initVals[String(t.testId)] = { ...(t.initialValues || {}) };
      });
      setReportValuesByTest(initVals);
    } catch (err) {
      setGenerateError(err.message || 'Could not load test report templates for this order.');
    } finally {
      setSchemaLoading(false);
    }
  };

  const handleReportFieldChange = (testId, fieldKey, value) => {
    const tKey = String(testId);
    setReportValuesByTest((prev) => ({
      ...prev,
      [tKey]: {
        ...(prev[tKey] || {}),
        [fieldKey]: value,
      },
    }));
  };

  const handleSubmitGenerateReport = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setGeneratingReport(true);
    setGenerateError('');
    setGenerateSuccessUrl('');
    try {
      const res = await generateOrderReport(selectedOrder.orderId, {
        markCompleted: true,
        testValues: reportValuesByTest,
      });
      setGenerateSuccessUrl(res.reportUrl);
      setPreviewOpen(true);
      onRefresh();
    } catch (err) {
      setGenerateError(err.message || 'Failed to generate PDF report');
    } finally {
      setGeneratingReport(false);
    }
  };

  const activeLabId = currentLab?.labId || orders[0]?.labId || LAB_ID;

  const formatClockTime = (t) => {
    if (!t) return '';
    const parts = String(t).split(':');
    let h = parseInt(parts[0], 10);
    if (isNaN(h)) return String(t);
    const m = parts[1] || '00';
    const ampm = h >= 12 ? 'PM' : 'AM';
    h = h % 12 || 12;
    return `${h}:${m} ${ampm}`;
  };

  const formatSlotLabel = (slot) => {
    if (!slot) return '';
    if (slot.startTime && slot.endTime) {
      return `${formatClockTime(slot.startTime)} - ${formatClockTime(slot.endTime)}`;
    }
    return slot.slotTime || 'Operational Window';
  };

  useEffect(() => {
    if (!rescheduleModalOpen || !rescheduleDate) return;
    let cancelled = false;

    const loadRescheduleSlots = async () => {
      setRescheduleSlotsLoading(true);
      try {
        const res = await getAvailableSlotsByDate(rescheduleDate, activeLabId);
        if (cancelled) return;
        const list = (Array.isArray(res) ? res : [])
          .slice()
          .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));
        setRescheduleSlots(list);
      } catch (_) {
        if (!cancelled) setRescheduleSlots([]);
      } finally {
        if (!cancelled) setRescheduleSlotsLoading(false);
      }
    };

    loadRescheduleSlots();
    return () => {
      cancelled = true;
    };
  }, [rescheduleModalOpen, rescheduleDate, activeLabId]);

  const handleOpenReschedule = (ord) => {
    setSelectedOrder(ord);
    setRescheduleDate(ord.slotDate || new Date().toISOString().split('T')[0]);
    setRescheduleSlotId(ord.slotId ? String(ord.slotId) : '');
    setRescheduleSlotTime(ord.slotTime || '');
    setActionError('');
    setRescheduleModalOpen(true);
  };

  const handleSaveReschedule = async (e) => {
    e.preventDefault();
    if (!selectedOrder || !rescheduleDate || !rescheduleSlotTime.trim()) {
      setActionError('Please select a date and time slot');
      return;
    }
    setActionLoading(true);
    setActionError('');
    try {
      await rescheduleOrder(
        selectedOrder.orderId,
        rescheduleDate,
        rescheduleSlotTime.trim(),
        rescheduleSlotId ? parseInt(rescheduleSlotId, 10) : null
      );
      setRescheduleModalOpen(false);
      onRefresh();
    } catch (err) {
      setActionError(err.message || 'Failed to reschedule order');
    } finally {
      setActionLoading(false);
    }
  };

  const filterTabs = [
    'ALL',
    'PENDING',
    'BOOKED',
    'EN-ROUTE',
    'ARRIVED',
    'SAMPLE COLLECTED',
    'RECEIVED',
    'COMPLETED',
    'CANCELLED',
  ];

  const filteredOrders = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    const list = (orders || []).filter((o) => {
      const s = (o.orderStatus || '').toUpperCase();
      const matchesFilter = filterStatus === 'ALL' || s === filterStatus;
      const matchesSearch =
        !term ||
        (o.orderId?.toString() || '').includes(term) ||
        (o.fullname || '').toLowerCase().includes(term) ||
        (o.mobile || '').includes(term) ||
        (o.addressDetails || '').toLowerCase().includes(term);

      const bookedDate =
        (o.createdAt ? String(o.createdAt).slice(0, 10) : '') ||
        (o.slotDate ? String(o.slotDate).slice(0, 10) : '');
      const matchesFrom = !dateFrom || (bookedDate && bookedDate >= dateFrom);
      const matchesTo = !dateTo || (bookedDate && bookedDate <= dateTo);

      return matchesFilter && matchesSearch && matchesFrom && matchesTo;
    });

    const sorted = list.slice();
    sorted.sort((a, b) => {
      if (sortBy === 'oldest') {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : Number(a.orderId || 0);
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : Number(b.orderId || 0);
        return ta - tb;
      }
      if (sortBy === 'slot_asc') {
        const da = `${a.slotDate || ''} ${a.slotTime || ''}`;
        const db = `${b.slotDate || ''} ${b.slotTime || ''}`;
        return da.localeCompare(db);
      }
      if (sortBy === 'amount_desc') {
        return Number(b.totalAmount || 0) - Number(a.totalAmount || 0);
      }
      if (sortBy === 'amount_asc') {
        return Number(a.totalAmount || 0) - Number(b.totalAmount || 0);
      }
      if (sortBy === 'name_asc') {
        return (a.fullname || '').localeCompare(b.fullname || '');
      }
      // newest default
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : Number(a.orderId || 0);
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : Number(b.orderId || 0);
      return tb - ta;
    });
    return sorted;
  }, [orders, filterStatus, searchTerm, dateFrom, dateTo, sortBy]);

  const getStatusClass = (status) => {
    const s = (status || '').toLowerCase().replace(/[^a-z]/g, '');
    return `status-${s || 'pending'}`;
  };

  const handleOpenAssign = (ord) => {
    setSelectedOrder(ord);
    setAssignedAgentName(ord.agentName || (agents[0]?.agentName || ''));
    setAssignedAgentPhone(ord.agentPhone || agents[0]?.agentPhone || agents[0]?.agentMobileNumber || '');
    setActionError('');
    setAssignModalOpen(true);
  };

  const handleSaveAssignment = async (e) => {
    e.preventDefault();
    if (!assignedAgentName || !assignedAgentPhone) {
      setActionError('Please specify phlebotomist name and phone');
      return;
    }
    setActionLoading(true);
    setActionError('');
    try {
      await updateOrderStatus(
        selectedOrder.orderId,
        'BOOKED',
        assignedAgentName.trim(),
        assignedAgentPhone.trim()
      );
      setAssignModalOpen(false);
      onRefresh();
    } catch (err) {
      setActionError(err.message || 'Failed to assign agent');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUpdateStatusDirect = async (ord, newStatus) => {
    if (!window.confirm(`Update order #${ord.orderId} status to "${newStatus}"?`)) return;
    try {
      await updateOrderStatus(ord.orderId, newStatus, ord.agentName, ord.agentPhone, ord.reportUrl);
      onRefresh();
    } catch (err) {
      alert(err.message || 'Failed to update status');
    }
  };

  const getOrderPaidAmount = (ord) => {
    const total = Number(ord?.totalAmount || 0);
    if (ord?.paidAmount !== null && ord?.paidAmount !== undefined) return Number(ord.paidAmount);
    return ord?.paymentStatus === 'PAID' ? total : 0;
  };

  const getOrderRemainingAmount = (ord) => {
    const total = Number(ord?.totalAmount || 0);
    if (ord?.remainingAmount !== null && ord?.remainingAmount !== undefined) return Number(ord.remainingAmount);
    return Math.max(0, total - getOrderPaidAmount(ord));
  };

  const handleConfirmPayment = (ord) => {
    const remaining = getOrderRemainingAmount(ord);
    setPaymentModalOrder(ord);
    setPayAmountInput(remaining > 0 ? String(remaining) : '');
    setPayModeInput(ord.paymentMode || 'CASH');
    setPayError('');
  };

  const handleSubmitPaymentModal = async (e) => {
    e.preventDefault();
    if (!paymentModalOrder) return;
    const parsedAmt = parseFloat(payAmountInput);
    if (isNaN(parsedAmt) || parsedAmt <= 0) {
      setPayError('Please enter a valid positive amount.');
      return;
    }
    setPaySubmitting(true);
    setPayError('');
    try {
      await confirmOrderPayment(paymentModalOrder.orderId, 'LAB_ADMIN', parsedAmt, payModeInput);
      setPaymentModalOrder(null);
      onRefresh();
    } catch (err) {
      setPayError(err.message || 'Failed to record payment');
    } finally {
      setPaySubmitting(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    if (!inputOtp || inputOtp.trim().length !== 4) {
      setActionError('Please enter the 4-digit code provided by the patient');
      return;
    }
    setActionLoading(true);
    setActionError('');
    try {
      await verifyOrderOtp(selectedOrder.orderId, inputOtp.trim());
      setOtpModalOpen(false);
      setInputOtp('');
      onRefresh();
    } catch (err) {
      setActionError(err.message || 'Invalid verification code');
    } finally {
      setActionLoading(false);
    }
  };

  const handleUploadReport = async (e) => {
    e.preventDefault();
    if (!reportFile) {
      setActionError('Please select a report PDF or image file');
      return;
    }
    setUploadingReport(true);
    setActionError('');
    try {
      const originalName = reportFile.name || 'report.pdf';
      const match = /\.(\w+)$/.exec(originalName);
      const ext = match ? match[1].toLowerCase() : 'pdf';
      const customerName = (selectedOrder?.fullname || 'customer')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '_')
        .replace(/_+/g, '_')
        .replace(/^_|_$/g, '') || 'customer';
      const orderId = selectedOrder?.orderId || 'order';
      const custId = selectedOrder?.userId || 'cust';
      const now = new Date();
      const pad = (n) => String(n).padStart(2, '0');
      const timestamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
      const templateFilename = `report_${orderId}_${customerName}_${custId}_${timestamp}.${ext}`;

      const upRes = await uploadFile(reportFile, 'reports', templateFilename);
      const fileUrl = upRes.url || upRes.fileUrl;
      await updateOrderStatus(
        selectedOrder.orderId,
        'COMPLETED',
        selectedOrder.agentName,
        selectedOrder.agentPhone,
        fileUrl
      );
      setReportModalOpen(false);
      setReportFile(null);
      onRefresh();
    } catch (err) {
      setActionError(err.message || 'Report upload failed');
    } finally {
      setUploadingReport(false);
    }
  };

  return (
    <div className="admin-orders-tab">
      {/* Search, Date Range, Sort & Actions Bar */}
      <div className="panel-card-header" style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.85rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', flex: 1, flexWrap: 'wrap', minWidth: '260px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flex: '1 1 230px', maxWidth: '300px' }}>
            <input
              type="text"
              className="admin-search-input"
              placeholder="Search Patient, Order #, Phone, Address…"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{ width: '100%' }}
            />
            {searchTerm && (
              <button
                onClick={() => setSearchTerm('')}
                style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#94a3b8' }}
              >
                ✕
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }} title="Filter by order booked date">Booked From:</label>
            <input
              type="date"
              className="admin-form-input"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              style={{ width: '140px', padding: '6px 8px', fontSize: '0.82rem' }}
            />
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }} title="Filter by order booked date">To:</label>
            <input
              type="date"
              className="admin-form-input"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              style={{ width: '140px', padding: '6px 8px', fontSize: '0.82rem' }}
            />
            {(dateFrom || dateTo) && (
              <button
                type="button"
                className="btn-table-action"
                onClick={() => { setDateFrom(''); setDateTo(''); }}
                style={{ padding: '5px 8px', fontSize: '0.75rem', background: '#f1f5f9', color: '#475569' }}
              >
                Clear
              </button>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
            <label style={{ fontSize: '0.78rem', fontWeight: 700, color: '#475569' }}>Sort:</label>
            <select
              className="admin-form-input"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{ width: '165px', padding: '6px 8px', fontSize: '0.82rem' }}
            >
              <option value="newest">Newest First</option>
              <option value="oldest">Oldest First</option>
              <option value="slot_asc">Slot Date (Earliest)</option>
              <option value="amount_desc">Amount (High → Low)</option>
              <option value="amount_asc">Amount (Low → High)</option>
              <option value="name_asc">Patient Name (A → Z)</option>
            </select>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <button
            className="btn-admin-action"
            style={{
              background: '#4f46e5',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              fontWeight: 600,
            }}
            onClick={() => onNavigateTab && onNavigateTab('book-test')}
          >
            <span>➕</span> Book Test for Customer
          </button>
          <button className="btn-admin-action btn-secondary-action" onClick={onRefresh}>
            🔄 Refresh Orders
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="admin-filter-tabs">
        {filterTabs.map((tab) => {
          const count = tab === 'ALL'
            ? orders.length
            : orders.filter((o) => (o.orderStatus || '').toUpperCase() === tab).length;
          return (
            <button
              key={tab}
              className={`admin-tab-btn ${filterStatus === tab ? 'active' : ''}`}
              onClick={() => setFilterStatus(tab)}
            >
              <span>{tab}</span>
              <span style={{ opacity: 0.8, fontSize: '0.74rem' }}>({count})</span>
            </button>
          );
        })}
      </div>

      {waShareNotice && (
        <div
          style={{
            marginBottom: '0.85rem',
            padding: '0.75rem 1rem',
            borderRadius: '10px',
            background: '#dcfce7',
            border: '1px solid #86efac',
            color: '#166534',
            fontSize: '0.86rem',
            fontWeight: 600,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span>💬 {waShareNotice}</span>
          <button
            type="button"
            onClick={() => setWaShareNotice('')}
            style={{ background: 'transparent', border: 'none', color: '#166534', cursor: 'pointer', fontWeight: 700 }}
          >
            ✕
          </button>
        </div>
      )}

      {/* Orders Table Panel */}
      <div className="admin-panel-card">
        {filteredOrders.length === 0 ? (
          <div className="admin-empty-state">
            <span className="empty-state-icon">📋</span>
            <h4>No {filterStatus !== 'ALL' ? filterStatus : ''} orders found</h4>
            <p>Orders matching your filter will be displayed here.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Patient & Contact</th>
                  <th>Address & Collection</th>
                  <th>Scheduled Slot</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Assigned Agent</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredOrders.map((ord) => (
                  <tr key={ord.orderId}>
                    <td>
                      <strong style={{ color: '#0891b2', fontSize: '0.95rem' }}>#{ord.orderId}</strong>
                      {ord.createdAt && (
                        <div style={{ fontSize: '0.7rem', color: '#64748b', marginTop: '2px' }}>
                          Booked: {new Date(ord.createdAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}
                        </div>
                      )}
                      {ord.prescriptionUrl && (
                        <div style={{ marginTop: '4px' }}>
                          <button
                            className="btn-table-action btn-view"
                            style={{ fontSize: '0.7rem', padding: '2px 6px' }}
                            onClick={() => { setSelectedOrder(ord); setRxModalOpen(true); }}
                          >
                            📄 View Rx
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      <div style={{ fontWeight: 700, color: '#0f172a' }}>{ord.fullname}</div>
                      <div style={{ color: '#64748b', fontSize: '0.8rem' }}>📱 {ord.mobile}</div>
                    </td>
                    <td>
                      <div style={{ maxWidth: '240px', fontSize: '0.82rem', lineHeight: '1.3' }}>
                        {ord.addressDetails || 'Clinic Visit'}
                      </div>
                      <small style={{ color: '#0891b2', fontWeight: 600 }}>
                        {ord.collectionType === 'home' ? '🏠 Home Collection' : '🏥 Clinic Visit'}
                      </small>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{ord.slotDate}</div>
                      <small style={{ color: '#64748b' }}>{ord.slotTime || '9 AM - 1 PM'}</small>
                    </td>
                    <td>
                      <span className={`status-pill ${getStatusClass(ord.orderStatus)}`}>
                        {ord.orderStatus || 'PENDING'}
                      </span>
                    </td>
                    <td>
                      <div><strong>₹{ord.totalAmount || 0}</strong></div>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          color:
                            ord.paymentStatus === 'PAID'
                              ? '#15803d'
                              : ord.paymentStatus === 'PARTIAL'
                              ? '#d97706'
                              : '#b45309',
                        }}
                      >
                        {ord.paymentStatus === 'PAID'
                          ? '✓ PAID'
                          : ord.paymentStatus === 'PARTIAL'
                          ? '🌗 PARTIAL'
                          : 'PENDING'}
                      </span>
                      {ord.paymentStatus !== 'PAID' && (
                        <div style={{ fontSize: '0.71rem', color: '#475569', marginTop: '2px' }}>
                          Paid: ₹{getOrderPaidAmount(ord)} • Due: <strong style={{ color: '#dc2626' }}>₹{getOrderRemainingAmount(ord)}</strong>
                        </div>
                      )}
                      {ord.paymentStatus !== 'PAID' && (
                        <div>
                          <button
                            className="btn-table-action"
                            style={{ background: '#ecfdf5', color: '#059669', fontSize: '0.68rem', marginTop: '3px' }}
                            onClick={() => handleConfirmPayment(ord)}
                          >
                            + Record Payment
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      {(ord.collectionType || '').toLowerCase() === 'clinic' ? (
                        <span style={{ color: '#0369a1', fontWeight: 600, fontSize: '0.78rem' }}>
                          🏥 Clinic Walk-in
                        </span>
                      ) : ord.agentName ? (
                        <div>
                          <div style={{ fontWeight: 600, color: '#047857' }}>🛵 {ord.agentName}</div>
                          <small style={{ color: '#64748b' }}>{ord.agentPhone}</small>
                        </div>
                      ) : (
                        <button
                          className="btn-table-action btn-assign"
                          onClick={() => handleOpenAssign(ord)}
                        >
                          + Assign Agent
                        </button>
                      )}
                    </td>
                    <td>
                      <div className="table-actions">
                        <button
                          className="btn-table-action btn-view"
                          onClick={() => {
                            setOpenMoreOrderId(null);
                            setSelectedOrder(ord);
                            setDetailsModalOpen(true);
                          }}
                          title="View order details"
                        >
                          Details
                        </button>

                        <button
                          type="button"
                          className="btn-table-action"
                          style={{
                            background: openMoreOrderId === ord.orderId ? '#0f172a' : '#f1f5f9',
                            color: openMoreOrderId === ord.orderId ? '#ffffff' : '#0f172a',
                            borderColor: openMoreOrderId === ord.orderId ? '#0f172a' : '#cbd5e1',
                            fontWeight: 600,
                          }}
                          onMouseEnter={(e) => handleOpenMoreMenu(ord, e.currentTarget)}
                          onMouseLeave={scheduleCloseMoreMenu}
                          onClick={(e) => {
                            e.stopPropagation();
                            if (openMoreOrderId === ord.orderId) {
                              setOpenMoreOrderId(null);
                            } else {
                              handleOpenMoreMenu(ord, e.currentTarget);
                            }
                          }}
                          title="Hover or click for Edit, Report, Invoice, WhatsApp & Status Actions"
                        >
                          More ▾
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ─── Modal 1: Order Details Modal ───────────────────────────────────── */}
      {detailsModalOpen && selectedOrder && !assignModalOpen && !reportModalOpen && !rxModalOpen && !otpModalOpen && !generateModalOpen && !rescheduleModalOpen && !paymentModalOrder && (
        <div className="admin-modal-overlay" onClick={() => { setDetailsModalOpen(false); setSelectedOrder(null); }}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '680px' }}>
            <div className="admin-modal-header">
              <div>
                <h3 style={{ margin: 0 }}>Order Details #{selectedOrder.orderId}</h3>
                <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                  Lab ID: {selectedOrder.labId || activeLabId} • Booked: {selectedOrder.createdAt ? new Date(selectedOrder.createdAt).toLocaleString('en-IN') : '—'}
                </span>
              </div>
              <button
                onClick={() => { setDetailsModalOpen(false); setSelectedOrder(null); }}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div className="admin-modal-body" style={{ maxHeight: '78vh', overflowY: 'auto' }}>
              <div className="order-details-box">
                <div className="order-detail-line">
                  <span>Order ID / Status:</span>
                  <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <strong>#{selectedOrder.orderId}</strong>
                    <span className={`status-pill ${getStatusClass(selectedOrder.orderStatus)}`}>
                      {selectedOrder.orderStatus || 'PENDING'}
                    </span>
                  </span>
                </div>
                <div className="order-detail-line">
                  <span>Booked Date &amp; Time:</span>
                  <span>{selectedOrder.createdAt ? new Date(selectedOrder.createdAt).toLocaleString('en-IN') : '—'}</span>
                </div>
                {selectedOrder.updatedAt && (
                  <div className="order-detail-line">
                    <span>Last Updated:</span>
                    <span>{new Date(selectedOrder.updatedAt).toLocaleString('en-IN')}</span>
                  </div>
                )}
                <div className="order-detail-line">
                  <span>Patient Name:</span>
                  <span><strong>{selectedOrder.fullname || '—'}</strong> {selectedOrder.userId ? `(User #${selectedOrder.userId})` : ''}</span>
                </div>
                <div className="order-detail-line">
                  <span>Phone Number:</span>
                  <span>{selectedOrder.mobile || '—'}</span>
                </div>
                <div className="order-detail-line">
                  <span>Email ID:</span>
                  <span>{selectedOrder.email || '—'}</span>
                </div>
                <div className="order-detail-line">
                  <span>Age / DOB / Gender:</span>
                  <span>
                    {[
                      formatAgeDisplay(selectedOrder) || 'Age —',
                      selectedOrder.dob ? `DOB: ${String(selectedOrder.dob).slice(0, 10)}` : 'DOB —',
                      selectedOrder.gender || 'Gender —',
                    ].join(' / ')}
                  </span>
                </div>
                <div className="order-detail-line">
                  <span>Referring Doctor:</span>
                  <span>{selectedOrder.referringDoctor || 'SELF'}</span>
                </div>
                <div className="order-detail-line">
                  <span>Collection Mode:</span>
                  <span>{(selectedOrder.collectionType || '').toLowerCase() === 'clinic' ? '🏥 Walk-in Clinic Visit' : '🏠 Home Sample Collection'}</span>
                </div>
                <div className="order-detail-line">
                  <span>Address Details:</span>
                  <span style={{ maxWidth: '340px', textAlign: 'right' }}>{selectedOrder.addressDetails || '—'}</span>
                </div>
                <div className="order-detail-line">
                  <span>Appointment Slot:</span>
                  <span>{selectedOrder.slotDate || '—'} • {selectedOrder.slotTime || '—'} {selectedOrder.slotId ? `(Slot #${selectedOrder.slotId})` : ''}</span>
                </div>
                <div className="order-detail-line">
                  <span>Assigned Phlebotomist:</span>
                  <span>
                    {(selectedOrder.collectionType || '').toLowerCase() === 'clinic'
                      ? '🏥 Clinic Walk-in (No Field Agent)'
                      : selectedOrder.agentName
                      ? `${selectedOrder.agentName} (${selectedOrder.agentPhone || ''})`
                      : 'Unassigned'}
                  </span>
                </div>
                <div className="order-detail-line">
                  <span>Verification PIN (OTP):</span>
                  <span><strong>{selectedOrder.otpCode || '—'}</strong></span>
                </div>

                {/* Billing Section */}
                <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div className="order-detail-line">
                    <span>Payment Mode / Status:</span>
                    <span>{selectedOrder.paymentMode || 'CASH'} ({selectedOrder.paymentStatus || 'PENDING'})</span>
                  </div>
                  <div className="order-detail-line">
                    <span>Total Amount:</span>
                    <span style={{ fontSize: '1.05rem', color: '#0891b2' }}><strong>₹{selectedOrder.totalAmount || 0}</strong></span>
                  </div>
                  {Number(selectedOrder.walletDiscount || 0) > 0 && (
                    <div className="order-detail-line">
                      <span>Wallet Discount:</span>
                      <span style={{ color: '#7c3aed', fontWeight: 600 }}>- ₹{selectedOrder.walletDiscount}</span>
                    </div>
                  )}
                  <div className="order-detail-line">
                    <span>Paid Amount:</span>
                    <span style={{ color: '#16a34a', fontWeight: 700 }}>₹{getOrderPaidAmount(selectedOrder)}</span>
                  </div>
                  <div className="order-detail-line">
                    <span>Remaining Due:</span>
                    <span style={{ color: getOrderRemainingAmount(selectedOrder) > 0 ? '#dc2626' : '#16a34a', fontWeight: 700 }}>
                      ₹{getOrderRemainingAmount(selectedOrder)}
                    </span>
                  </div>
                  {(selectedOrder.paymentCollectedBy || selectedOrder.paymentCollectedAt) && (
                    <div className="order-detail-line" style={{ fontSize: '0.84rem' }}>
                      <span>Payment Collected:</span>
                      <span>
                        {selectedOrder.paymentCollectedBy || 'Admin'}
                        {selectedOrder.paymentCollectedAt ? ` on ${new Date(selectedOrder.paymentCollectedAt).toLocaleString('en-IN')}` : ''}
                      </span>
                    </div>
                  )}
                </div>

                {/* Sample & Report Lifecycle Timestamps */}
                <div style={{ marginTop: '8px', paddingTop: '8px', borderTop: '1px dashed #cbd5e1', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div className="order-detail-line" style={{ fontSize: '0.84rem' }}>
                    <span>🧪 Sample Collected At:</span>
                    <span>{selectedOrder.collectedAt ? new Date(selectedOrder.collectedAt).toLocaleString('en-IN') : 'Pending'}</span>
                  </div>
                  <div className="order-detail-line" style={{ fontSize: '0.84rem' }}>
                    <span>📦 Lab Received At:</span>
                    <span>{selectedOrder.receivedAt ? new Date(selectedOrder.receivedAt).toLocaleString('en-IN') : 'Pending'}</span>
                  </div>
                  <div className="order-detail-line" style={{ fontSize: '0.84rem' }}>
                    <span>📄 Report Generated At:</span>
                    <span>{selectedOrder.reportedAt ? new Date(selectedOrder.reportedAt).toLocaleString('en-IN') : 'Pending'}</span>
                  </div>
                </div>
              </div>

              {/* Items List */}
              <div>
                <h4 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>Booked Tests ({selectedOrder.items?.length || 0})</h4>
                {selectedOrder.items && selectedOrder.items.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {selectedOrder.items.map((it, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          background: '#f8fafc',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                          {it.testCode && (
                            <span style={{ fontSize: '0.72rem', fontWeight: 700, padding: '2px 7px', borderRadius: '4px', background: '#e0f2fe', color: '#0369a1' }}>
                              {it.testCode}
                            </span>
                          )}
                          <span>{it.testName || it.name}</span>
                        </div>
                        <strong>₹{it.price || it.currate || 0}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: '#64748b', fontSize: '0.85rem' }}>Tests details bundled under lab collection.</p>
                )}
              </div>

              {selectedOrder.reportUrl && (
                <div style={{ marginTop: '0.75rem' }}>
                  <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Published Lab Report</h4>
                  <a
                    href={selectedOrder.reportUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-admin-action"
                    style={{ background: '#ecfdf5', color: '#047857', border: '1px solid #a7f3d0', fontSize: '0.85rem', textDecoration: 'none' }}
                  >
                    📄 Open / View Generated Report PDF ↗
                  </a>
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', flexWrap: 'wrap', marginTop: '0.75rem' }}>
                {onEditOrderInDesk && selectedOrder.orderStatus?.toLowerCase() !== 'cancelled' && (
                  <button
                    type="button"
                    className="btn-admin-action"
                    style={{ background: '#fef3c7', color: '#92400e', fontWeight: 700, padding: '0.55rem 1rem' }}
                    onClick={() => {
                      const target = selectedOrder;
                      setSelectedOrder(null);
                      onEditOrderInDesk(target);
                    }}
                  >
                    ✏️ Edit in Front Desk
                  </button>
                )}
                <button
                  type="button"
                  className="btn-admin-action"
                  style={{ background: '#25d366', color: '#fff', fontWeight: 700, padding: '0.55rem 1rem' }}
                  disabled={waSharingKey === `${selectedOrder.orderId}_invoice`}
                  onClick={() => handleShareWhatsAppPdf(selectedOrder, 'invoice')}
                >
                  {waSharingKey === `${selectedOrder.orderId}_invoice` ? 'Preparing PDF…' : '💬 WhatsApp Invoice PDF'}
                </button>
                {selectedOrder.reportUrl && (
                  <button
                    type="button"
                    className="btn-admin-action"
                    style={{ background: '#16a34a', color: '#fff', fontWeight: 700, padding: '0.55rem 1rem' }}
                    disabled={waSharingKey === `${selectedOrder.orderId}_report`}
                    onClick={() => handleShareWhatsAppPdf(selectedOrder, 'report')}
                  >
                    {waSharingKey === `${selectedOrder.orderId}_report` ? 'Preparing PDF…' : '💬 WhatsApp Report PDF'}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-admin-action"
                  style={{ background: '#0ea5e9', color: '#fff', fontWeight: 700, padding: '0.55rem 1.1rem' }}
                  onClick={async () => {
                    try {
                      await downloadOrderInvoice(selectedOrder.orderId);
                    } catch (err) {
                      alert(err.message || 'Could not download invoice PDF');
                    }
                  }}
                >
                  🧾 Download Invoice (PDF)
                </button>
              </div>

              {selectedOrder.prescriptionUrl && (
                <div>
                  <h4 style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Doctor's Prescription</h4>
                  <a
                    href={selectedOrder.prescriptionUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn-admin-action btn-secondary-action"
                    style={{ fontSize: '0.85rem' }}
                  >
                    📄 View Uploaded Prescription
                  </a>
                </div>
              )}
            </div>

            <div className="admin-modal-footer">
              <button
                className="btn-admin-action btn-secondary-action"
                onClick={() => setSelectedOrder(null)}
              >
                Close
              </button>
              <button
                className="btn-admin-action btn-primary-action"
                onClick={() => handleOpenAssign(selectedOrder)}
              >
                Assign / Re-Assign Agent
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal 2: Assign Phlebotomist Modal ─────────────────────────────── */}
      {assignModalOpen && selectedOrder && (
        <div className="admin-modal-overlay" onClick={() => setAssignModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Assign Field Agent (Order #{selectedOrder.orderId})</h3>
              <button
                onClick={() => setAssignModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveAssignment}>
              <div className="admin-modal-body">
                {actionError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '8px 12px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    {actionError}
                  </div>
                )}

                {agents.length > 0 && (
                  <div className="admin-form-group">
                    <label>Select From Registered Phlebotomists</label>
                    <select
                      className="admin-form-select"
                      onChange={(e) => {
                        const ag = agents.find((a) => a.agentName === e.target.value);
                        if (ag) {
                          setAssignedAgentName(ag.agentName);
                          setAssignedAgentPhone(ag.agentPhone || ag.agentMobileNumber || '');
                        }
                      }}
                    >
                      <option value="">-- Choose Phlebotomist --</option>
                      {agents.map((ag) => {
                        const phone = ag.agentPhone || ag.agentMobileNumber || '';
                        return (
                          <option key={ag.agentId} value={ag.agentName}>
                            {ag.agentName} ({phone}) {ag.approved ? '✓ Verified' : ''}
                          </option>
                        );
                      })}
                    </select>
                  </div>
                )}

                <div className="admin-form-group">
                  <label>Agent / Phlebotomist Name *</label>
                  <input
                    type="text"
                    required
                    className="admin-form-input"
                    placeholder="e.g. Ramesh Kumar"
                    value={assignedAgentName}
                    onChange={(e) => setAssignedAgentName(e.target.value)}
                  />
                </div>

                <div className="admin-form-group">
                  <label>Agent Phone Number *</label>
                  <input
                    type="tel"
                    required
                    className="admin-form-input"
                    placeholder="e.g. 9876543210"
                    value={assignedAgentPhone}
                    onChange={(e) => setAssignedAgentPhone(e.target.value)}
                  />
                </div>

                <p style={{ fontSize: '0.82rem', color: '#64748b', margin: 0 }}>
                  Assigning will update the order status to <strong>BOOKED</strong> and send patient collection details to the field technician.
                </p>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setAssignModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Assigning…' : 'Confirm Assignment'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Modal 3: Upload Report Modal ───────────────────────────────────── */}
      {reportModalOpen && selectedOrder && (
        <div className="admin-modal-overlay" onClick={() => setReportModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Upload Diagnostic Report (Order #{selectedOrder.orderId})</h3>
              <button
                onClick={() => setReportModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleUploadReport}>
              <div className="admin-modal-body">
                {actionError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '8px 12px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    {actionError}
                  </div>
                )}

                <div className="admin-form-group">
                  <label>Select Report File (PDF or Image) *</label>
                  <input
                    type="file"
                    required
                    accept="application/pdf,image/*"
                    onChange={(e) => setReportFile(e.target.files[0])}
                    className="admin-form-input"
                  />
                  <small style={{ color: '#64748b' }}>Maximum file size: 15MB</small>
                </div>

                <div className="order-details-box">
                  <div className="order-detail-line">
                    <span>Patient:</span>
                    <span>{selectedOrder.fullname}</span>
                  </div>
                  <div className="order-detail-line">
                    <span>Tests:</span>
                    <span>{selectedOrder.items?.map(it => it.testName).join(', ') || 'Diagnostic tests'}</span>
                  </div>
                </div>

                <p style={{ fontSize: '0.82rem', color: '#059669', margin: 0 }}>
                  Once uploaded, the report will be instantly available in the patient's profile and mobile app.
                </p>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setReportModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={uploadingReport}
                >
                  {uploadingReport ? 'Uploading Report…' : 'Upload & Mark Completed'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Modal 4: Verify OTP Modal ──────────────────────────────────────── */}
      {otpModalOpen && selectedOrder && (
        <div className="admin-modal-overlay" onClick={() => setOtpModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '420px' }}>
            <div className="admin-modal-header">
              <h3>Verify Patient Collection Code</h3>
              <button
                onClick={() => setOtpModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleVerifyOtp}>
              <div className="admin-modal-body">
                {actionError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '8px 12px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    {actionError}
                  </div>
                )}
                <p style={{ fontSize: '0.88rem', color: '#475569', margin: 0 }}>
                  Ask patient <strong>{selectedOrder.fullname}</strong> for their 4-digit safety code shown on their tracking screen.
                </p>

                <div className="admin-form-group">
                  <label>4-Digit Verification Code</label>
                  <input
                    type="text"
                    maxLength={4}
                    required
                    placeholder="e.g. 4821"
                    className="admin-form-input"
                    value={inputOtp}
                    onChange={(e) => setInputOtp(e.target.value)}
                    style={{ fontSize: '1.5rem', textAlign: 'center', letterSpacing: '8px', fontWeight: 800 }}
                  />
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setOtpModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Verifying…' : 'Verify & Collect Sample'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Modal 5: Prescription Viewer Modal ──────────────────────────────── */}
      {rxModalOpen && selectedOrder && (
        <div className="admin-modal-overlay" onClick={() => setRxModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '680px' }}>
            <div className="admin-modal-header">
              <h3>Doctor's Prescription (Order #{selectedOrder.orderId})</h3>
              <button
                onClick={() => setRxModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div className="admin-modal-body" style={{ textAlign: 'center' }}>
              <img
                src={selectedOrder.prescriptionUrl}
                alt="Prescription"
                style={{ maxWidth: '100%', maxHeight: '480px', objectFit: 'contain', borderRadius: '8px' }}
              />
              <div style={{ marginTop: '1rem' }}>
                <a
                  href={selectedOrder.prescriptionUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn-admin-action btn-secondary-action"
                >
                  Open in New Tab ↗
                </a>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── Modal 6: Reschedule Appointment Modal ─────────────────────────── */}
      {rescheduleModalOpen && selectedOrder && (
        <div className="admin-modal-overlay" onClick={() => !actionLoading && setRescheduleModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px' }}>
            <div className="admin-modal-header">
              <h3>🗓️ Reschedule Order #{selectedOrder.orderId}</h3>
              <button
                onClick={() => !actionLoading && setRescheduleModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSaveReschedule}>
              <div className="admin-modal-body">
                {actionError && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '8px 12px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    {actionError}
                  </div>
                )}

                <div className="admin-form-group">
                  <label>New Collection Date *</label>
                  <input
                    type="date"
                    className="admin-form-input"
                    value={rescheduleDate}
                    onChange={(e) => {
                      setRescheduleDate(e.target.value);
                      setRescheduleSlotId('');
                      setRescheduleSlotTime('');
                    }}
                    required
                  />
                </div>

                <div className="admin-form-group">
                  <label>Time Slot *</label>
                  {rescheduleSlotsLoading ? (
                    <div style={{ fontSize: '0.85rem', color: '#64748b' }}>Loading available slots…</div>
                  ) : rescheduleSlots.length > 0 ? (
                    <div className="admin-slot-grid">
                      {rescheduleSlots.map((s) => {
                        const label = formatSlotLabel(s);
                        const isSelected = String(rescheduleSlotId) === String(s.slotId);
                        return (
                          <button
                            key={s.slotId}
                            type="button"
                            className={`admin-slot-card ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              setRescheduleSlotId(String(s.slotId));
                              setRescheduleSlotTime(label);
                            }}
                          >
                            <span className="admin-slot-time">🕒 {label}</span>
                            <span className="admin-slot-meta">{isSelected ? '✓ Selected' : 'Available'}</span>
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <input
                      type="text"
                      className="admin-form-input"
                      placeholder="e.g. 09:00 AM - 11:00 AM"
                      value={rescheduleSlotTime}
                      onChange={(e) => {
                        setRescheduleSlotId('');
                        setRescheduleSlotTime(e.target.value);
                      }}
                      required
                    />
                  )}
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setRescheduleModalOpen(false)}
                  disabled={actionLoading}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Saving…' : 'Save New Slot'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── Modal 7: Dynamic Lab Report Generator (Template PDF + QR) ────── */}
      {generateModalOpen && selectedOrder && (
        <div
          className="admin-modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !generatingReport) {
              setGenerateModalOpen(false);
              setPreviewOpen(false);
              setDetailsModalOpen(false);
              setSelectedOrder(null);
            }
          }}
        >
          <div className="admin-modal-box admin-modal-box--fixed-chrome" style={{ maxWidth: '940px' }}>
            <div className="admin-modal-header">
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🧪</span> Generate Lab Report PDF — Order #{selectedOrder.orderId}
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Enter diagnostic test field values. Output matches each test&apos;s Template PDF with an embedded QR verification link.
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!generatingReport) {
                    setGenerateModalOpen(false);
                    setPreviewOpen(false);
                    setDetailsModalOpen(false);
                    setSelectedOrder(null);
                  }
                }}
                style={{ background: 'transparent', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <form className="admin-modal-form" onSubmit={handleSubmitGenerateReport}>
              <div className="admin-modal-body" style={{ gap: '1rem' }}>
                {generateError && (
                  <div style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '0.88rem' }}>
                    ⚠️ {generateError}
                  </div>
                )}

                {(generateSuccessUrl || selectedOrder?.reportUrl) && (
                  <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: '#dcfce7', border: '1px solid #86efac', color: '#166534', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                        {generateSuccessUrl
                          ? '✅ Report PDF saved & published! Preview is ready below.'
                          : '📄 Existing Report PDF is attached to this order.'}
                      </span>
                      <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
                        <button
                          type="button"
                          className="btn-admin-action"
                          style={{ background: '#0ea5e9', color: '#fff', padding: '6px 12px', fontSize: '0.82rem', fontWeight: 700 }}
                          onClick={() => setPreviewOpen((p) => !p)}
                        >
                          {previewOpen ? 'Hide PDF Preview' : '👁️ Preview PDF'}
                        </button>
                        <button
                          type="button"
                          className="btn-admin-action"
                          style={{ background: '#25d366', color: '#fff', padding: '6px 12px', fontSize: '0.82rem' }}
                          disabled={waSharingKey === `${selectedOrder.orderId}_report`}
                          onClick={() => handleShareWhatsAppPdf(selectedOrder, 'report', generateSuccessUrl || selectedOrder.reportUrl)}
                        >
                          {waSharingKey === `${selectedOrder.orderId}_report` ? 'Preparing PDF…' : '💬 Send Report PDF (WhatsApp)'}
                        </button>
                        <a
                          href={generateSuccessUrl || selectedOrder.reportUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn-admin-action"
                          style={{ background: '#15803d', color: '#fff', textDecoration: 'none', padding: '6px 12px', fontSize: '0.82rem' }}
                        >
                          Open Full PDF ↗
                        </a>
                      </div>
                    </div>

                    {previewOpen && (
                      <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid #cbd5e1', overflow: 'hidden' }}>
                        <iframe
                          src={generateSuccessUrl || selectedOrder.reportUrl}
                          title={`Report Preview Order #${selectedOrder.orderId}`}
                          style={{ width: '100%', height: '420px', border: 'none', display: 'block' }}
                        />
                      </div>
                    )}
                  </div>
                )}

                {/* Patient Summary Bar */}
                <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px', fontSize: '0.84rem' }}>
                  <div><span style={{ color: '#64748b' }}>Patient:</span> <strong>{selectedOrder.fullname}</strong></div>
                  <div><span style={{ color: '#64748b' }}>Mobile:</span> <strong>{selectedOrder.mobile}</strong></div>
                  <div><span style={{ color: '#64748b' }}>Date:</span> <strong>{selectedOrder.slotDate}</strong></div>
                  <div><span style={{ color: '#64748b' }}>Order ID:</span> <strong>#{selectedOrder.orderId}</strong></div>
                </div>

                {schemaLoading ? (
                  <div style={{ padding: '2rem', textAlign: 'center', color: '#64748b' }}>
                    Loading test templates & report fields…
                  </div>
                ) : (
                  <>
                    {(reportSchema?.tests || []).map((testItem) => {
                      const tIdKey = String(testItem.testId);
                      const vals = reportValuesByTest[tIdKey] || {};
                      return (
                        <div
                          key={tIdKey}
                          style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '6px' }}>
                            <h4 style={{ margin: 0, fontSize: '0.94rem', color: '#0f172a', fontWeight: 700 }}>
                              🔬 {testItem.testName}
                            </h4>
                            {testItem.hasTemplate ? (
                              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#059669', background: '#d1fae5', padding: '3px 8px', borderRadius: '999px' }}>
                                Template Ready ({(testItem.fields || []).length} fields)
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.74rem', fontWeight: 700, color: '#b45309', background: '#fef3c7', padding: '3px 8px', borderRadius: '999px' }}>
                                No Template Uploaded
                              </span>
                            )}
                          </div>

                          {!testItem.hasTemplate ? (
                            <div style={{ padding: '0.75rem', background: '#fff', borderRadius: '8px', border: '1px dashed #cbd5e1', fontSize: '0.83rem', color: '#64748b' }}>
                              No Template PDF is configured for <strong>{testItem.testName}</strong>. Upload a Template PDF in <strong>Diagnostic Catalog → Template</strong> to enter fields here.
                            </div>
                          ) : (testItem.fields || []).length === 0 ? (
                            <div style={{ padding: '0.75rem', background: '#fff', borderRadius: '8px', border: '1px dashed #cbd5e1', fontSize: '0.83rem', color: '#64748b' }}>
                              Template PDF exists with 0 fields (QR verification stamp will still be applied to the PDF).
                            </div>
                          ) : (
                            (() => {
                              const metaKeys = new Set([
                                'name', 'patient_name', 'fullname', 'patient',
                                'age_gender', 'age_sex', 'age', 'dob', 'date_of_birth', 'gender', 'sex',
                                'mobile', 'phone', 'ref_doctor', 'referring_doctor', 'referred_by', 'doctor',
                                'collected', 'collected_at', 'collected_on', 'collected_date',
                                'received', 'received_at', 'received_on', 'received_date',
                                'reported', 'reported_at', 'reported_on', 'reported_date',
                                'sample_id', 'order_id', 'bill_no', 'client_name', 'client_id', 'lab_id',
                                'lab_name', 'sample_type', 'collection_type', 'address', 'date',
                              ]);
                              const isMetaField = (f) => {
                                const normKey = String(f.fieldKey || '').toLowerCase().replace(/[^a-z0-9]+/g, '_');
                                return Boolean(f.autoFillSource) || metaKeys.has(normKey);
                              };
                              const metaFields = testItem.fields.filter(isMetaField);
                              const clinicalFields = testItem.fields.filter((f) => !isMetaField(f));

                              const renderResultControl = (f, compactBox = false) => {
                                const val = vals[f.fieldKey] ?? '';
                                const boxInputStyle = compactBox
                                  ? undefined
                                  : {
                                      width: '100%',
                                      padding: '7px 10px',
                                      fontSize: '0.88rem',
                                      fontWeight: 600,
                                      border: '1px solid #cbd5e1',
                                      borderRadius: '6px',
                                      background: '#ffffff',
                                      boxSizing: 'border-box',
                                    };
                                if (f.fieldType === 'checkbox') {
                                  return (
                                    <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 10px', background: '#fff', borderRadius: '6px', border: '1px solid #cbd5e1', fontWeight: 500, fontSize: '0.85rem', cursor: 'pointer' }}>
                                      <input
                                        type="checkbox"
                                        checked={val === true || val === 'true' || val === 'yes' || val === '1'}
                                        onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.checked ? 'true' : 'false')}
                                      />
                                      Present / Checked
                                    </label>
                                  );
                                }
                                if (f.fieldType === 'select' && Array.isArray(f.options) && f.options.length > 0) {
                                  return (
                                    <select
                                      className="admin-form-input"
                                      style={boxInputStyle}
                                      value={val}
                                      onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.value)}
                                    >
                                      <option value="">Select…</option>
                                      {f.options.map((opt) => (
                                        <option key={opt} value={opt}>{opt}</option>
                                      ))}
                                    </select>
                                  );
                                }
                                if (f.fieldType === 'textarea') {
                                  return (
                                    <textarea
                                      className="admin-form-input"
                                      style={boxInputStyle}
                                      rows="2"
                                      value={val}
                                      onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.value)}
                                      placeholder={`Enter ${f.label || f.fieldKey}`}
                                    />
                                  );
                                }
                                return (
                                  <input
                                    type="text"
                                    className="admin-form-input"
                                    style={boxInputStyle}
                                    value={val}
                                    onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.value)}
                                    placeholder={compactBox ? `Enter ${f.label || f.fieldKey}` : 'Enter result'}
                                  />
                                );
                              };

                              return (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                                  {metaFields.length > 0 && (
                                    <div style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.75rem 0.9rem' }}>
                                      <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', letterSpacing: '0.5px', marginBottom: '0.6rem' }}>
                                        Patient &amp; Sample Metadata (Auto-Filled)
                                      </div>
                                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(195px, 1fr))', gap: '0.65rem' }}>
                                        {metaFields.map((f) => (
                                          <div key={f.fieldKey} className="admin-form-group" style={{ margin: 0 }}>
                                            <label style={{ fontSize: '0.75rem', fontWeight: 600, color: '#475569' }}>
                                              {f.label || f.fieldKey}
                                            </label>
                                            {renderResultControl(f, true)}
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {clinicalFields.length > 0 && (
                                    <div style={{ background: '#ffffff', border: '1px solid #94a3b8', borderRadius: '8px', overflow: 'hidden' }}>
                                      <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                                        <thead>
                                          <tr style={{ background: '#f1f5f9', borderBottom: '2px solid #94a3b8' }}>
                                            <th style={{ width: '38%', padding: '9px 12px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #cbd5e1', letterSpacing: '0.4px' }}>
                                              TEST DESCRIPTION
                                            </th>
                                            <th style={{ width: '27%', padding: '9px 12px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #cbd5e1', letterSpacing: '0.4px' }}>
                                              RESULT
                                            </th>
                                            <th style={{ width: '13%', padding: '9px 12px', textAlign: 'center', fontSize: '0.74rem', fontWeight: 800, color: '#0f172a', borderRight: '1px solid #cbd5e1', letterSpacing: '0.4px' }}>
                                              UNITS
                                            </th>
                                            <th style={{ width: '22%', padding: '9px 12px', textAlign: 'left', fontSize: '0.74rem', fontWeight: 800, color: '#0f172a', letterSpacing: '0.4px' }}>
                                              BIOLOGICAL REFERENCE INTERVAL
                                            </th>
                                          </tr>
                                        </thead>
                                        <tbody>
                                          {clinicalFields.map((f, rowIdx) => {
                                            const labelText = f.label || f.fieldKey || '';
                                            const isSectionHeading = labelText.trim().endsWith(':') && !f.unit && !f.normalRange;
                                            return (
                                              <tr
                                                key={f.fieldKey}
                                                style={{
                                                  background: isSectionHeading ? '#f8fafc' : rowIdx % 2 === 0 ? '#ffffff' : '#fcfdff',
                                                  borderBottom: '1px solid #cbd5e1',
                                                }}
                                              >
                                                <td style={{
                                                  padding: '8px 12px',
                                                  fontSize: '0.84rem',
                                                  fontWeight: isSectionHeading ? 800 : 600,
                                                  color: '#0f172a',
                                                  borderRight: '1px solid #cbd5e1',
                                                  verticalAlign: 'middle',
                                                  textDecoration: isSectionHeading ? 'underline' : 'none',
                                                  wordBreak: 'break-word',
                                                }}>
                                                  {labelText}
                                                </td>
                                                <td style={{ padding: '6px 8px', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle' }}>
                                                  {renderResultControl(f, false)}
                                                </td>
                                                <td style={{ padding: '8px 10px', textAlign: 'center', fontSize: '0.82rem', fontWeight: 600, color: '#334155', borderRight: '1px solid #cbd5e1', verticalAlign: 'middle' }}>
                                                  {f.unit || '—'}
                                                </td>
                                                <td style={{ padding: '8px 12px', fontSize: '0.82rem', color: '#334155', verticalAlign: 'middle', wordBreak: 'break-word' }}>
                                                  {f.normalRange || '—'}
                                                </td>
                                              </tr>
                                            );
                                          })}
                                        </tbody>
                                      </table>
                                    </div>
                                  )}
                                </div>
                              );
                            })()
                          )}
                        </div>
                      );
                    })}

                    <div style={{ padding: '0.65rem 0.9rem', borderRadius: '8px', background: '#ecfdf5', border: '1px solid #a7f3d0', color: '#065f46', fontSize: '0.82rem', fontWeight: 600 }}>
                      ✓ Publishing automatically marks this order as <strong>COMPLETED</strong> and embeds the QR code linking to NationalsLab.
                    </div>
                  </>
                )}
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => {
                    setGenerateModalOpen(false);
                    setPreviewOpen(false);
                    setDetailsModalOpen(false);
                    setSelectedOrder(null);
                  }}
                  disabled={generatingReport}
                >
                  Save &amp; Close
                </button>
                {(generateSuccessUrl || selectedOrder?.reportUrl) && (
                  <button
                    type="button"
                    className="btn-admin-action"
                    style={{ background: '#0ea5e9', color: '#fff', fontWeight: 700 }}
                    onClick={() => setPreviewOpen((p) => !p)}
                  >
                    {previewOpen ? 'Hide Preview' : '👁️ Preview PDF'}
                  </button>
                )}
                <button
                  type="submit"
                  className="btn-admin-action"
                  style={{ background: '#4f46e5', color: '#fff', fontWeight: 700, padding: '0.6rem 1.25rem' }}
                  disabled={generatingReport || schemaLoading || !(reportSchema?.tests || []).some((t) => t.hasTemplate)}
                >
                  {generatingReport ? 'Saving & Generating PDF…' : (generateSuccessUrl ? '↻ Re-Save & Regenerate PDF' : '💾 Save & Generate PDF Report')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ─── Modal: Inline Payment Recording Modal ──────────────────────────── */}
      {paymentModalOrder && (
        <div className="admin-modal-overlay" onClick={() => setPaymentModalOrder(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '460px' }}>
            <div className="admin-modal-header">
              <h3>💰 Record Payment — Order #{paymentModalOrder.orderId}</h3>
              <button
                onClick={() => setPaymentModalOrder(null)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleSubmitPaymentModal}>
              <div className="admin-modal-body" style={{ gap: '0.9rem' }}>
                <div style={{ background: '#f8fafc', padding: '0.85rem 1rem', borderRadius: '10px', border: '1px solid #e2e8f0', display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px', textAlign: 'center' }}>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>TOTAL</div>
                    <strong style={{ fontSize: '1rem', color: '#0f172a' }}>₹{Number(paymentModalOrder.totalAmount || 0)}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>ALREADY PAID</div>
                    <strong style={{ fontSize: '1rem', color: '#16a34a' }}>₹{getOrderPaidAmount(paymentModalOrder)}</strong>
                  </div>
                  <div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>REMAINING DUE</div>
                    <strong style={{ fontSize: '1rem', color: '#dc2626' }}>₹{getOrderRemainingAmount(paymentModalOrder)}</strong>
                  </div>
                </div>

                {payError && (
                  <div style={{ padding: '0.65rem 0.9rem', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '0.85rem' }}>
                    ⚠️ {payError}
                  </div>
                )}

                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Payment Mode</label>
                  <select
                    className="admin-form-input"
                    value={payModeInput}
                    onChange={(e) => setPayModeInput(e.target.value)}
                  >
                    <option value="CASH">💵 Cash at Desk / Collection</option>
                    <option value="UPI">📱 UPI / QR Scan</option>
                    <option value="ONLINE">💳 Online / Card / Bank</option>
                  </select>
                </div>

                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span>Amount Collected Now (₹)</span>
                    {getOrderRemainingAmount(paymentModalOrder) > 0 && (
                      <button
                        type="button"
                        onClick={() => setPayAmountInput(String(getOrderRemainingAmount(paymentModalOrder)))}
                        style={{
                          border: 'none',
                          background: '#e0f2fe',
                          color: '#0369a1',
                          fontSize: '0.74rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '6px',
                          cursor: 'pointer',
                        }}
                      >
                        Collect Full Remaining ₹{getOrderRemainingAmount(paymentModalOrder)}
                      </button>
                    )}
                  </label>
                  <input
                    type="number"
                    min="1"
                    step="0.01"
                    className="admin-form-input"
                    placeholder="Enter amount collected"
                    value={payAmountInput}
                    onChange={(e) => setPayAmountInput(e.target.value)}
                    required
                  />
                </div>
              </div>
              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setPaymentModalOrder(null)}
                  disabled={paySubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={paySubmitting}
                >
                  {paySubmitting ? 'Recording...' : '✓ Confirm Collection'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* ─── Hover Floating "More" Actions Menu ───────────────────────────── */}
      {(() => {
        const activeMoreOrd = openMoreOrderId
          ? filteredOrders.find((o) => o.orderId === openMoreOrderId)
          : null;
        if (!activeMoreOrd) return null;
        const statusLower = (activeMoreOrd.orderStatus || '').toLowerCase();
        const isClinicOrder = (activeMoreOrd.collectionType || '').toLowerCase() === 'clinic';
        const menuBtnStyle = {
          width: '100%',
          textAlign: 'left',
          background: 'transparent',
          border: 'none',
          padding: '8px 12px',
          borderRadius: '7px',
          fontSize: '0.82rem',
          fontWeight: 600,
          color: '#0f172a',
          cursor: 'pointer',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
        };
        const hoverIn = (e) => { e.currentTarget.style.background = '#f1f5f9'; };
        const hoverOut = (e) => { e.currentTarget.style.background = 'transparent'; };

        return (
          <div
            onMouseEnter={cancelCloseMoreMenu}
            onMouseLeave={scheduleCloseMoreMenu}
            style={{
              position: 'fixed',
              top: moreMenuPos.openUp ? 'auto' : `${moreMenuPos.top}px`,
              bottom: moreMenuPos.openUp ? `${window.innerHeight - moreMenuPos.top}px` : 'auto',
              right: `${moreMenuPos.right}px`,
              zIndex: 2500,
              minWidth: '235px',
              background: '#ffffff',
              border: '1px solid #cbd5e1',
              borderRadius: '11px',
              boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16)',
              padding: '6px',
              display: 'flex',
              flexDirection: 'column',
              gap: '2px',
            }}
          >
            <div style={{ padding: '4px 10px 6px', fontSize: '0.71rem', fontWeight: 700, color: '#64748b', borderBottom: '1px solid #e2e8f0', marginBottom: '2px' }}>
              ORDER #{activeMoreOrd.orderId} ACTIONS
            </div>

            {onEditOrderInDesk && statusLower !== 'cancelled' && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#92400e' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); onEditOrderInDesk(activeMoreOrd); }}
              >
                ✏️ Edit Order
              </button>
            )}

            {(statusLower === 'pending' || statusLower === 'booked') && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#0369a1' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleOpenReschedule(activeMoreOrd); }}
              >
                🗓️ Reschedule Slot
              </button>
            )}

            {!isClinicOrder && statusLower === 'pending' && (
              <button
                type="button"
                style={menuBtnStyle}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleOpenAssign(activeMoreOrd); }}
              >
                🛵 Assign Phlebotomist
              </button>
            )}

            {!isClinicOrder && statusLower === 'booked' && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#a16207' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleUpdateStatusDirect(activeMoreOrd, 'EN-ROUTE'); }}
              >
                🚗 Mark En-Route
              </button>
            )}

            {!isClinicOrder && statusLower === 'en-route' && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#1d4ed8' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleUpdateStatusDirect(activeMoreOrd, 'ARRIVED'); }}
              >
                📍 Mark Arrived
              </button>
            )}

            {!isClinicOrder && statusLower === 'arrived' && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#7e22ce' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); setSelectedOrder(activeMoreOrd); setOtpModalOpen(true); }}
              >
                🔐 Verify OTP
              </button>
            )}

            {isClinicOrder && (statusLower === 'pending' || statusLower === 'booked') && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#0369a1' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleUpdateStatusDirect(activeMoreOrd, 'SAMPLE COLLECTED'); }}
              >
                🧪 Mark Sample Collected
              </button>
            )}

            {statusLower !== 'cancelled' &&
              statusLower !== 'completed' &&
              statusLower !== 'reports ready' &&
              statusLower !== 'received' &&
              statusLower !== 'sample received' && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#3730a3' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleUpdateStatusDirect(activeMoreOrd, 'RECEIVED'); }}
              >
                📦 Sample Received
              </button>
            )}

            {(statusLower === 'sample collected' ||
              statusLower === 'received' ||
              statusLower === 'sample received' ||
              statusLower === 'arrived') && (
              <button
                type="button"
                style={menuBtnStyle}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); setSelectedOrder(activeMoreOrd); setReportModalOpen(true); }}
              >
                📤 Upload Report PDF
              </button>
            )}

            {statusLower !== 'cancelled' && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#4338ca' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => { setOpenMoreOrderId(null); handleOpenGenerateReportModal(activeMoreOrd); }}
              >
                {activeMoreOrd.reportUrl ? '🧪 Edit Report PDF' : '🧪 Generate Report PDF'}
              </button>
            )}

            {activeMoreOrd.reportUrl && (
              <a
                href={activeMoreOrd.reportUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{ ...menuBtnStyle, color: '#047857', textDecoration: 'none' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => setOpenMoreOrderId(null)}
              >
                📄 Open Report PDF
              </a>
            )}

            <div style={{ borderTop: '1px solid #e2e8f0', margin: '3px 0' }} />

            <button
              type="button"
              style={{ ...menuBtnStyle, color: '#0369a1' }}
              onMouseEnter={hoverIn}
              onMouseLeave={hoverOut}
              onClick={async () => {
                const targetId = activeMoreOrd.orderId;
                setOpenMoreOrderId(null);
                try {
                  await downloadOrderInvoice(targetId);
                } catch (err) {
                  alert(err.message || 'Could not download invoice PDF');
                }
              }}
            >
              🧾 Download Invoice PDF
            </button>

            <button
              type="button"
              style={{ ...menuBtnStyle, color: '#15803d' }}
              onMouseEnter={hoverIn}
              onMouseLeave={hoverOut}
              onClick={() => {
                const target = activeMoreOrd;
                setOpenMoreOrderId(null);
                handleShareWhatsAppPdf(target, 'invoice');
              }}
            >
              💬 Send Invoice PDF (WhatsApp)
            </button>

            {activeMoreOrd.reportUrl && (
              <button
                type="button"
                style={{ ...menuBtnStyle, color: '#15803d' }}
                onMouseEnter={hoverIn}
                onMouseLeave={hoverOut}
                onClick={() => {
                  const target = activeMoreOrd;
                  setOpenMoreOrderId(null);
                  handleShareWhatsAppPdf(target, 'report');
                }}
              >
                💬 Send Report PDF (WhatsApp)
              </button>
            )}
          </div>
        );
      })()}
    </div>
  );
};

export default AdminOrdersTab;
