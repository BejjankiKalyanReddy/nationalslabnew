import React, { useState, useMemo, useEffect } from 'react';
import {
  updateOrderStatus,
  confirmOrderPayment,
  verifyOrderOtp,
  uploadFile,
  createOrder,
  getAvailableSlots,
  getAvailableSlotsByDate,
  getOrderReportSchema,
  generateOrderReport,
  LAB_ID,
} from '../services/api';

const AdminOrdersTab = ({ orders = [], agents = [], tests = [], slots = [], currentLab, onRefresh }) => {
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [otpModalOpen, setOtpModalOpen] = useState(false);

  // Dynamic Lab Report Generator Modal State
  const [generateModalOpen, setGenerateModalOpen] = useState(false);
  const [reportSchema, setReportSchema] = useState(null);
  const [reportValuesByTest, setReportValuesByTest] = useState({});
  const [schemaLoading, setSchemaLoading] = useState(false);
  const [generatingReport, setGeneratingReport] = useState(false);
  const [generateError, setGenerateError] = useState('');
  const [generateSuccessUrl, setGenerateSuccessUrl] = useState('');

  // Assignment form state
  const [assignedAgentName, setAssignedAgentName] = useState('');
  const [assignedAgentPhone, setAssignedAgentPhone] = useState('');

  // Report upload state
  const [reportFile, setReportFile] = useState(null);
  const [uploadingReport, setUploadingReport] = useState(false);

  // OTP state
  const [inputOtp, setInputOtp] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  // ─── Book Test for Customer Modal State ─────────────────────────────
  const [bookModalOpen, setBookModalOpen] = useState(false);
  const [bookingForm, setBookingForm] = useState({
    fullname: '',
    mobile: '',
    addressDetails: '',
    collectionType: 'home',
    slotDate: new Date().toISOString().split('T')[0],
    slotTime: '',
    slotId: '',
    paymentMode: 'CASH',
    paymentStatus: 'PENDING',
    agentName: '',
    agentPhone: '',
  });
  const [selectedTestsForBooking, setSelectedTestsForBooking] = useState([]);
  const [testSearchInput, setTestSearchInput] = useState('');
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [bookingSuccess, setBookingSuccess] = useState('');
  const [allAvailableSlots, setAllAvailableSlots] = useState([]);
  const [dateSlots, setDateSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  const handleOpenGenerateReportModal = async (ord) => {
    setSelectedOrder(ord);
    setReportSchema(null);
    setReportValuesByTest({});
    setGenerateError('');
    setGenerateSuccessUrl('');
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

  const availableSlotDates = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    const counts = {};
    (allAvailableSlots || []).forEach((s) => {
      if (s.slotDate && s.slotDate >= todayStr) {
        counts[s.slotDate] = (counts[s.slotDate] || 0) + 1;
      }
    });
    return Object.keys(counts)
      .sort()
      .map((date) => ({ date, count: counts[date] }));
  }, [allAvailableSlots]);

  useEffect(() => {
    if (!bookModalOpen || !bookingForm.slotDate) return;
    let cancelled = false;

    const loadDateSlots = async () => {
      setSlotsLoading(true);
      try {
        const res = await getAvailableSlotsByDate(bookingForm.slotDate, activeLabId);
        if (cancelled) return;
        const list = (Array.isArray(res) ? res : [])
          .slice()
          .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));
        setDateSlots(list);
        setBookingForm((prev) => {
          if (list.length > 0) {
            const existing = list.find((s) => String(s.slotId) === String(prev.slotId));
            const chosen = existing || list[0];
            return {
              ...prev,
              slotId: String(chosen.slotId),
              slotTime: formatSlotLabel(chosen),
            };
          }
          return {
            ...prev,
            slotId: '',
            slotTime: prev.slotId ? '' : prev.slotTime,
          };
        });
      } catch (err) {
        if (!cancelled) {
          console.warn('Error fetching slots for date:', err);
          setDateSlots([]);
        }
      } finally {
        if (!cancelled) setSlotsLoading(false);
      }
    };

    loadDateSlots();
    return () => {
      cancelled = true;
    };
  }, [bookModalOpen, bookingForm.slotDate, activeLabId]);

  const availableTestsForBooking = useMemo(() => {
    if (!testSearchInput.trim()) return tests.slice(0, 50);
    const q = testSearchInput.toLowerCase();
    return tests.filter(
      (t) =>
        (t.testName || '').toLowerCase().includes(q) ||
        (t.categoryName || '').toLowerCase().includes(q) ||
        (t.testCode || '').toLowerCase().includes(q)
    );
  }, [tests, testSearchInput]);

  const bookingTotalAmount = useMemo(() => {
    return selectedTestsForBooking.reduce((acc, t) => {
      const p = parseFloat(t.testDiscountedPrice ?? t.testOriginalPrice ?? 0);
      return acc + (isNaN(p) ? 0 : p);
    }, 0);
  }, [selectedTestsForBooking]);

  const handleOpenBookModal = async () => {
    const todayStr = new Date().toISOString().split('T')[0];
    setBookingForm({
      fullname: '',
      mobile: '',
      addressDetails: '',
      collectionType: 'home',
      slotDate: todayStr,
      slotTime: '',
      slotId: '',
      paymentMode: 'CASH',
      paymentStatus: 'PENDING',
      agentName: '',
      agentPhone: '',
    });
    setSelectedTestsForBooking([]);
    setTestSearchInput('');
    setBookingError('');
    setBookingSuccess('');
    setDateSlots([]);
    setBookModalOpen(true);

    try {
      const available = await getAvailableSlots(activeLabId);
      const list = Array.isArray(available) ? available : [];
      setAllAvailableSlots(list);
      const upcomingDates = Array.from(
        new Set(list.map((s) => s.slotDate).filter((d) => d && d >= todayStr))
      ).sort();
      if (upcomingDates.length > 0 && !upcomingDates.includes(todayStr)) {
        setBookingForm((prev) => ({ ...prev, slotDate: upcomingDates[0] }));
      }
    } catch (err) {
      console.warn('Could not load available backend slots:', err);
      setAllAvailableSlots([]);
    }
  };

  const handleToggleTestForBooking = (test) => {
    const exists = selectedTestsForBooking.some((t) => t.testId === test.testId);
    if (exists) {
      setSelectedTestsForBooking((prev) => prev.filter((t) => t.testId !== test.testId));
    } else {
      setSelectedTestsForBooking((prev) => [...prev, test]);
    }
  };

  const handleCreateCustomerBooking = async (e) => {
    e.preventDefault();
    if (!bookingForm.fullname.trim()) {
      setBookingError('Customer Full Name is mandatory');
      return;
    }
    const cleanMobile = bookingForm.mobile.trim();
    if (!cleanMobile || cleanMobile.length < 10) {
      setBookingError('Please enter a valid 10-digit customer mobile number');
      return;
    }
    if (bookingForm.collectionType === 'home' && !bookingForm.addressDetails.trim()) {
      setBookingError('Customer address is mandatory for Home Visit collection');
      return;
    }
    if (!bookingForm.slotDate) {
      setBookingError('Please select a collection date');
      return;
    }
    if (dateSlots.length > 0 && !bookingForm.slotId) {
      setBookingError('Please select an available time slot');
      return;
    }
    if (!bookingForm.slotTime.trim()) {
      setBookingError('Please enter or select a collection time slot');
      return;
    }
    if (selectedTestsForBooking.length === 0) {
      setBookingError('Please select at least one diagnostic test or package');
      return;
    }

    setBookingLoading(true);
    setBookingError('');
    setBookingSuccess('');

    try {
      const items = selectedTestsForBooking.map((t) => ({
        testId: t.testId,
        testName: t.testName,
        price: parseFloat(t.testDiscountedPrice ?? t.testOriginalPrice ?? 0),
      }));

      const payload = {
        labId: currentLab?.labId || (orders[0]?.labId || 440287),
        fullname: bookingForm.fullname.trim(),
        mobile: cleanMobile,
        addressDetails:
          bookingForm.addressDetails.trim() ||
          (bookingForm.collectionType === 'clinic' ? 'Clinical Center Visit' : 'Home Address'),
        collectionType: bookingForm.collectionType,
        slotDate: bookingForm.slotDate,
        slotTime: bookingForm.slotTime,
        slotId: bookingForm.slotId ? parseInt(bookingForm.slotId) : null,
        items: items,
        totalAmount: bookingTotalAmount,
        paymentMode: bookingForm.paymentMode,
        paymentStatus: bookingForm.paymentStatus,
        orderStatus: bookingForm.agentName ? 'BOOKED' : 'PENDING',
        agentName: bookingForm.agentName || null,
        agentPhone: bookingForm.agentPhone || null,
      };

      const res = await createOrder(payload);
      setBookingSuccess(`🎉 Order #${res.orderId || 'Created'} booked successfully for ${bookingForm.fullname}!`);
      setTimeout(() => {
        setBookModalOpen(false);
        onRefresh();
      }, 1500);
    } catch (err) {
      setBookingError(err.message || 'Failed to book order for customer');
    } finally {
      setBookingLoading(false);
    }
  };

  const filterTabs = [
    'ALL',
    'PENDING',
    'BOOKED',
    'EN-ROUTE',
    'ARRIVED',
    'SAMPLE COLLECTED',
    'COMPLETED',
    'CANCELLED',
  ];

  const filteredOrders = orders.filter((o) => {
    const s = (o.orderStatus || '').toUpperCase();
    const matchesFilter = filterStatus === 'ALL' || s === filterStatus;
    const term = searchTerm.toLowerCase();
    const matchesSearch =
      (o.orderId?.toString() || '').includes(term) ||
      (o.fullname || '').toLowerCase().includes(term) ||
      (o.mobile || '').includes(term) ||
      (o.addressDetails || '').toLowerCase().includes(term);
    return matchesFilter && matchesSearch;
  });

  const getStatusClass = (status) => {
    const s = (status || '').toLowerCase().replace(/[^a-z]/g, '');
    return `status-${s || 'pending'}`;
  };

  const handleOpenAssign = (ord) => {
    setSelectedOrder(ord);
    setAssignedAgentName(ord.agentName || (agents[0]?.agentName || ''));
    setAssignedAgentPhone(ord.agentPhone || (agents[0]?.agentMobileNumber || ''));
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

  const handleConfirmPayment = async (ord) => {
    if (!window.confirm(`Confirm collection of payment ₹${ord.totalAmount} for Order #${ord.orderId}?`)) return;
    try {
      await confirmOrderPayment(ord.orderId, 'LAB_ADMIN');
      onRefresh();
    } catch (err) {
      alert(err.message || 'Failed to confirm payment');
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
      {/* Search & Actions Bar */}
      <div className="panel-card-header" style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flex: 1 }}>
          <input
            type="text"
            className="admin-search-input"
            placeholder="Search by Patient, Order #, Phone, Address…"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            style={{ width: '100%', maxWidth: '380px' }}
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
            onClick={handleOpenBookModal}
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
                          color: ord.paymentStatus === 'PAID' ? '#15803d' : '#b45309',
                        }}
                      >
                        {ord.paymentStatus === 'PAID' ? '✓ PAID' : 'PENDING'}
                      </span>
                      {ord.paymentStatus !== 'PAID' && (
                        <div>
                          <button
                            className="btn-table-action"
                            style={{ background: '#ecfdf5', color: '#059669', fontSize: '0.68rem', marginTop: '3px' }}
                            onClick={() => handleConfirmPayment(ord)}
                          >
                            Mark Paid
                          </button>
                        </div>
                      )}
                    </td>
                    <td>
                      {ord.agentName ? (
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
                          onClick={() => setSelectedOrder(ord)}
                          title="View order details"
                        >
                          Details
                        </button>

                        {/* Status update quick buttons */}
                        {ord.orderStatus?.toLowerCase() === 'pending' && (
                          <button
                            className="btn-table-action btn-assign"
                            onClick={() => handleOpenAssign(ord)}
                          >
                            Assign
                          </button>
                        )}

                        {ord.orderStatus?.toLowerCase() === 'booked' && (
                          <button
                            className="btn-table-action"
                            style={{ background: '#fef9c3', color: '#a16207' }}
                            onClick={() => handleUpdateStatusDirect(ord, 'EN-ROUTE')}
                          >
                            En-Route
                          </button>
                        )}

                        {ord.orderStatus?.toLowerCase() === 'en-route' && (
                          <button
                            className="btn-table-action"
                            style={{ background: '#dbeafe', color: '#1d4ed8' }}
                            onClick={() => handleUpdateStatusDirect(ord, 'ARRIVED')}
                          >
                            Arrived
                          </button>
                        )}

                        {ord.orderStatus?.toLowerCase() === 'arrived' && (
                          <button
                            className="btn-table-action"
                            style={{ background: '#f3e8ff', color: '#7e22ce' }}
                            onClick={() => { setSelectedOrder(ord); setOtpModalOpen(true); }}
                          >
                            Verify OTP
                          </button>
                        )}

                        {(ord.orderStatus?.toLowerCase() === 'sample collected' ||
                          ord.orderStatus?.toLowerCase() === 'arrived') && (
                          <button
                            className="btn-table-action btn-upload-report"
                            onClick={() => { setSelectedOrder(ord); setReportModalOpen(true); }}
                          >
                            Upload Report
                          </button>
                        )}

                        {ord.orderStatus?.toLowerCase() !== 'cancelled' && (
                          <button
                            className="btn-table-action"
                            style={{ background: '#eef2ff', color: '#4338ca', borderColor: '#c7d2fe' }}
                            onClick={() => handleOpenGenerateReportModal(ord)}
                            title="Fill test fields from template PDF & generate report with QR"
                          >
                            {ord.reportUrl ? '🧪 Edit Report' : '🧪 Generate Report'}
                          </button>
                        )}

                        {ord.reportUrl && (
                          <a
                            href={ord.reportUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-table-action"
                            style={{ background: '#ecfdf5', color: '#047857', textDecoration: 'none' }}
                          >
                            📄 Report
                          </a>
                        )}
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
      {selectedOrder && !assignModalOpen && !reportModalOpen && !rxModalOpen && !otpModalOpen && !generateModalOpen && (
        <div className="admin-modal-overlay" onClick={() => setSelectedOrder(null)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()}>
            <div className="admin-modal-header">
              <h3>Order Details #{selectedOrder.orderId}</h3>
              <button
                onClick={() => setSelectedOrder(null)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <div className="admin-modal-body">
              <div className="order-details-box">
                <div className="order-detail-line">
                  <span>Patient Name:</span>
                  <span>{selectedOrder.fullname}</span>
                </div>
                <div className="order-detail-line">
                  <span>Phone Number:</span>
                  <span>{selectedOrder.mobile}</span>
                </div>
                <div className="order-detail-line">
                  <span>Collection Type:</span>
                  <span>{selectedOrder.collectionType === 'home' ? 'Home Sample Collection' : 'Clinic Visit'}</span>
                </div>
                <div className="order-detail-line">
                  <span>Address Details:</span>
                  <span style={{ maxWidth: '300px', textAlign: 'right' }}>{selectedOrder.addressDetails}</span>
                </div>
                <div className="order-detail-line">
                  <span>Appointment Slot:</span>
                  <span>{selectedOrder.slotDate} • {selectedOrder.slotTime}</span>
                </div>
                <div className="order-detail-line">
                  <span>Status:</span>
                  <span className={`status-pill ${getStatusClass(selectedOrder.orderStatus)}`}>
                    {selectedOrder.orderStatus}
                  </span>
                </div>
                <div className="order-detail-line">
                  <span>Payment Mode:</span>
                  <span>{selectedOrder.paymentMode || 'CASH'} ({selectedOrder.paymentStatus || 'PENDING'})</span>
                </div>
                <div className="order-detail-line">
                  <span>Total Amount:</span>
                  <span style={{ fontSize: '1.1rem', color: '#0891b2' }}>₹{selectedOrder.totalAmount}</span>
                </div>
                <div className="order-detail-line">
                  <span>Assigned Phlebotomist:</span>
                  <span>{selectedOrder.agentName ? `${selectedOrder.agentName} (${selectedOrder.agentPhone})` : 'Unassigned'}</span>
                </div>
              </div>

              {/* Items List */}
              <div>
                <h4 style={{ margin: '0 0 8px', fontSize: '0.95rem' }}>Booked Tests</h4>
                {selectedOrder.items && selectedOrder.items.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {selectedOrder.items.map((it, i) => (
                      <div
                        key={i}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          background: '#f8fafc',
                          padding: '8px 12px',
                          borderRadius: '6px',
                          border: '1px solid #e2e8f0',
                        }}
                      >
                        <span>{it.testName || it.name}</span>
                        <strong>₹{it.price || it.currate || 0}</strong>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p style={{ color: '#64748b', fontSize: '0.85rem' }}>Tests details bundled under lab collection.</p>
                )}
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
                          setAssignedAgentPhone(ag.agentMobileNumber);
                        }
                      }}
                    >
                      <option value="">-- Choose Phlebotomist --</option>
                      {agents.map((ag) => (
                        <option key={ag.agentId} value={ag.agentName}>
                          {ag.agentName} ({ag.agentMobileNumber}) {ag.approved ? '✓ Verified' : ''}
                        </option>
                      ))}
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

      {/* ─── Modal 6: Book Test for Customer Modal ──────────────────────── */}
      {bookModalOpen && (
        <div
          className="admin-modal-overlay"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget && !bookingLoading) setBookModalOpen(false);
          }}
        >
          <div
            className="admin-modal-box admin-modal-box--fixed-chrome"
            style={{ maxWidth: '740px' }}
          >
            <div className="admin-modal-header">
              <div>
                <h3 style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span>🩺</span> Book Diagnostic Test for Customer
                </h3>
                <p style={{ margin: '4px 0 0', fontSize: '0.82rem', color: '#64748b' }}>
                  Enter customer mandatory contact details, pick tests, schedule draw, and create direct order.
                </p>
              </div>
              <button
                type="button"
                onClick={() => !bookingLoading && setBookModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}
              >
                ✕
              </button>
            </div>

            <form className="admin-modal-form" onSubmit={handleCreateCustomerBooking}>
              <div className="admin-modal-body" style={{ gap: '1rem' }}>
                {bookingError && (
                  <div className="admin-alert admin-alert-danger" style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#fee2e2', color: '#991b1b', fontSize: '0.88rem' }}>
                    ⚠️ {bookingError}
                  </div>
                )}
                {bookingSuccess && (
                  <div className="admin-alert admin-alert-success" style={{ padding: '0.75rem 1rem', borderRadius: '8px', background: '#dcfce7', color: '#166534', fontSize: '0.88rem' }}>
                    {bookingSuccess}
                  </div>
                )}

                {/* 1. Customer Mandatory Details */}
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.92rem', color: '#1e293b', fontWeight: 700 }}>
                    1. Customer Mandatory Contact Details
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '0.75rem' }}>
                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                        Customer Full Name <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="text"
                        className="admin-form-input"
                        placeholder="e.g. Ramesh Kumar"
                        value={bookingForm.fullname}
                        onChange={(e) => setBookingForm({ ...bookingForm, fullname: e.target.value })}
                        required
                      />
                    </div>
                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                        Mobile Number (10 digits) <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="tel"
                        className="admin-form-input"
                        placeholder="e.g. 9876543210"
                        maxLength="10"
                        value={bookingForm.mobile}
                        onChange={(e) => setBookingForm({ ...bookingForm, mobile: e.target.value.replace(/\D/g, '') })}
                        required
                      />
                    </div>
                  </div>

                  <div className="admin-form-group" style={{ margin: 0 }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                      Customer Address & Landmarks {bookingForm.collectionType === 'home' && <span style={{ color: '#ef4444' }}>*</span>}
                    </label>
                    <textarea
                      className="admin-form-input"
                      rows="2"
                      placeholder="Flat/House No., Street, Area, City, Pincode"
                      value={bookingForm.addressDetails}
                      onChange={(e) => setBookingForm({ ...bookingForm, addressDetails: e.target.value })}
                      required={bookingForm.collectionType === 'home'}
                    />
                  </div>
                </div>

                {/* 2. Collection Mode & Scheduling */}
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.92rem', color: '#1e293b', fontWeight: 700 }}>
                    2. Sample Collection & Slot Schedule
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem', marginBottom: '0.9rem' }}>
                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Collection Mode</label>
                      <select
                        className="admin-form-input"
                        value={bookingForm.collectionType}
                        onChange={(e) => setBookingForm({ ...bookingForm, collectionType: e.target.value })}
                      >
                        <option value="home">🏠 Home Visit Collection</option>
                        <option value="clinic">🏥 Walk-in Lab/Clinic Visit</option>
                      </select>
                    </div>

                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                        Collection Date <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="date"
                        className="admin-form-input"
                        value={bookingForm.slotDate}
                        onChange={(e) => setBookingForm({ ...bookingForm, slotDate: e.target.value, slotId: '', slotTime: '' })}
                        required
                      />
                    </div>
                  </div>

                  {availableSlotDates.length > 0 && (
                    <div style={{ marginBottom: '0.9rem' }}>
                      <div style={{ fontSize: '0.76rem', fontWeight: 600, color: '#64748b', marginBottom: '4px' }}>
                        Dates with Available Slots:
                      </div>
                      <div className="admin-date-chips">
                        {availableSlotDates.slice(0, 7).map((d) => {
                          const label = new Date(d.date + 'T00:00:00').toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                          });
                          const isSelected = bookingForm.slotDate === d.date;
                          return (
                            <button
                              key={d.date}
                              type="button"
                              className={`admin-date-chip ${isSelected ? 'selected' : ''}`}
                              onClick={() =>
                                setBookingForm((prev) => ({
                                  ...prev,
                                  slotDate: d.date,
                                  slotId: '',
                                  slotTime: '',
                                }))
                              }
                            >
                              {label} ({d.count})
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="admin-form-group" style={{ margin: 0 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                        Available Time Slots <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      {!slotsLoading && dateSlots.length > 0 && (
                        <span style={{ fontSize: '0.74rem', color: '#059669', fontWeight: 600 }}>
                          {dateSlots.length} {dateSlots.length === 1 ? 'slot' : 'slots'} available
                        </span>
                      )}
                    </div>

                    {slotsLoading ? (
                      <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#fff', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '0.84rem' }}>
                        ⏳ Fetching real-time slots for {bookingForm.slotDate}…
                      </div>
                    ) : dateSlots.length > 0 ? (
                      <div className="admin-slot-grid">
                        {dateSlots.map((s) => {
                          const isSelected = String(bookingForm.slotId) === String(s.slotId);
                          const label = formatSlotLabel(s);
                          return (
                            <button
                              key={s.slotId}
                              type="button"
                              className={`admin-slot-card ${isSelected ? 'selected' : ''}`}
                              onClick={() =>
                                setBookingForm((prev) => ({
                                  ...prev,
                                  slotId: String(s.slotId),
                                  slotTime: label,
                                }))
                              }
                            >
                              <span className="admin-slot-time">🕒 {label}</span>
                              <span className="admin-slot-meta">
                                {isSelected ? '✓ Selected' : `Available • Max ${s.maxBookings || 1}`}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', padding: '0.75rem', borderRadius: '8px', background: '#fff', border: '1px dashed #cbd5e1' }}>
                        <span style={{ fontSize: '0.8rem', color: '#b45309', fontWeight: 600 }}>
                          ⚠️ No backend slots available for {bookingForm.slotDate}. Pick another date above or enter a custom walk-in time:
                        </span>
                        <input
                          type="text"
                          className="admin-form-input"
                          placeholder="e.g. 09:00 AM - 11:00 AM"
                          value={bookingForm.slotTime}
                          onChange={(e) => setBookingForm({ ...bookingForm, slotId: '', slotTime: e.target.value })}
                          required
                        />
                      </div>
                    )}
                  </div>
                </div>

                {/* 3. Diagnostic Tests Selection */}
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.92rem', color: '#1e293b', fontWeight: 700 }}>
                      3. Select Tests / Packages <span style={{ color: '#ef4444' }}>*</span> ({selectedTestsForBooking.length} selected)
                    </h4>
                    <span style={{ fontSize: '0.95rem', fontWeight: 800, color: '#16a34a' }}>
                      Total: ₹{bookingTotalAmount.toFixed(2).replace(/\.00$/, '')}
                    </span>
                  </div>

                  {/* Selected Tests Tags */}
                  {selectedTestsForBooking.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '0.75rem' }}>
                      {selectedTestsForBooking.map((t) => (
                        <span
                          key={t.testId}
                          style={{
                            background: '#e0e7ff',
                            color: '#3730a3',
                            padding: '4px 8px',
                            borderRadius: '6px',
                            fontSize: '0.78rem',
                            fontWeight: 600,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                          }}
                        >
                          {t.testName} (₹{t.testDiscountedPrice ?? t.testOriginalPrice ?? 0})
                          <button
                            type="button"
                            onClick={() => handleToggleTestForBooking(t)}
                            style={{ background: 'transparent', border: 'none', cursor: 'pointer', color: '#4338ca', fontWeight: 'bold' }}
                          >
                            ✕
                          </button>
                        </span>
                      ))}
                    </div>
                  )}

                  {/* Search Tests */}
                  <input
                    type="text"
                    className="admin-form-input"
                    placeholder="Search diagnostic catalog tests by name or category…"
                    value={testSearchInput}
                    onChange={(e) => setTestSearchInput(e.target.value)}
                    style={{ marginBottom: '0.5rem' }}
                  />

                  {/* Tests List Scrollbox */}
                  <div style={{ maxHeight: '150px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '6px', background: '#fff' }}>
                    {availableTestsForBooking.length === 0 ? (
                      <div style={{ padding: '0.75rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                        No matching tests found in catalog.
                      </div>
                    ) : (
                      availableTestsForBooking.map((t) => {
                        const isChecked = selectedTestsForBooking.some((st) => st.testId === t.testId);
                        const price = t.testDiscountedPrice ?? t.testOriginalPrice ?? 0;
                        return (
                          <div
                            key={t.testId}
                            onClick={() => handleToggleTestForBooking(t)}
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              alignItems: 'center',
                              padding: '8px 12px',
                              borderBottom: '1px solid #f1f5f9',
                              cursor: 'pointer',
                              background: isChecked ? '#f0fdf4' : 'transparent',
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                style={{ cursor: 'pointer' }}
                              />
                              <div>
                                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: '#1e293b' }}>
                                  {t.testName}
                                </span>
                                {t.categoryName && (
                                  <span style={{ marginLeft: '6px', fontSize: '0.72rem', color: '#64748b' }}>
                                    ({t.categoryName})
                                  </span>
                                )}
                              </div>
                            </div>
                            <span style={{ fontSize: '0.85rem', fontWeight: 700, color: '#0ea5e9' }}>
                              ₹{price}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>

                {/* 4. Payment & Phlebotomist Assignment */}
                <div style={{ background: '#f8fafc', padding: '1rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                  <h4 style={{ margin: '0 0 0.75rem', fontSize: '0.92rem', color: '#1e293b', fontWeight: 700 }}>
                    4. Payment Mode & Phlebotomist Assignment
                  </h4>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Payment Method</label>
                      <select
                        className="admin-form-input"
                        value={bookingForm.paymentMode}
                        onChange={(e) => setBookingForm({ ...bookingForm, paymentMode: e.target.value })}
                      >
                        <option value="CASH">💵 Cash on Draw</option>
                        <option value="ONLINE">💳 Online / UPI</option>
                      </select>
                    </div>

                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Payment Status</label>
                      <select
                        className="admin-form-input"
                        value={bookingForm.paymentStatus}
                        onChange={(e) => setBookingForm({ ...bookingForm, paymentStatus: e.target.value })}
                      >
                        <option value="PENDING">⏳ Payment Pending</option>
                        <option value="PAID">✅ Payment Collected (Paid)</option>
                      </select>
                    </div>

                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Assign Phlebotomist</label>
                      <select
                        className="admin-form-input"
                        value={bookingForm.agentPhone}
                        onChange={(e) => {
                          const ag = agents.find((a) => a.agentMobileNumber === e.target.value);
                          setBookingForm({
                            ...bookingForm,
                            agentPhone: e.target.value,
                            agentName: ag ? ag.agentName : '',
                          });
                        }}
                      >
                        <option value="">Unassigned (Assign Later)</option>
                        {agents.map((a) => (
                          <option key={a.agentId || a.agentMobileNumber} value={a.agentMobileNumber}>
                            {a.agentName} ({a.agentMobileNumber})
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              <div className="admin-modal-footer" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <span style={{ fontSize: '0.9rem', color: '#475569', fontWeight: 600 }}>
                  Order Total: <strong style={{ color: '#16a34a' }}>₹{bookingTotalAmount.toFixed(2).replace(/\.00$/, '')}</strong>
                </span>
                <div style={{ display: 'flex', gap: '0.75rem' }}>
                  <button
                    type="button"
                    className="btn-admin-action btn-secondary-action"
                    onClick={() => setBookModalOpen(false)}
                    disabled={bookingLoading}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-admin-action"
                    style={{ background: '#4f46e5', color: '#fff', fontWeight: 700, padding: '0.6rem 1.25rem' }}
                    disabled={bookingLoading}
                  >
                    {bookingLoading ? 'Booking Order…' : '✓ Confirm & Create Booking'}
                  </button>
                </div>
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
            }
          }}
        >
          <div className="admin-modal-box admin-modal-box--fixed-chrome" style={{ maxWidth: '780px' }}>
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
                onClick={() => !generatingReport && setGenerateModalOpen(false)}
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

                {generateSuccessUrl && (
                  <div style={{ padding: '0.85rem 1rem', borderRadius: '10px', background: '#dcfce7', border: '1px solid #86efac', color: '#166534', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <span style={{ fontWeight: 700, fontSize: '0.9rem' }}>
                      ✅ Report PDF with QR verification generated & published!
                    </span>
                    <a
                      href={generateSuccessUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="btn-admin-action"
                      style={{ background: '#15803d', color: '#fff', textDecoration: 'none', padding: '6px 12px', fontSize: '0.82rem' }}
                    >
                      Open / Download PDF ↗
                    </a>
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
                            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                              {testItem.fields.map((f) => {
                                const val = vals[f.fieldKey] ?? '';
                                return (
                                  <div
                                    key={f.fieldKey}
                                    className="admin-form-group"
                                    style={{ margin: 0, gridColumn: f.fieldType === 'textarea' ? '1 / -1' : undefined }}
                                  >
                                    <label style={{ fontSize: '0.78rem', fontWeight: 600, color: '#334155', display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                                      <span>
                                        {f.label || f.fieldKey}
                                        {f.unit ? ` (${f.unit})` : ''}
                                      </span>
                                      {f.normalRange && (
                                        <span style={{ color: '#64748b', fontWeight: 500, fontSize: '0.72rem' }}>
                                          Ref: {f.normalRange}
                                        </span>
                                      )}
                                    </label>
                                    {f.fieldType === 'checkbox' ? (
                                      <label style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px', background: '#fff', borderRadius: '8px', border: '1px solid #cbd5e1', fontWeight: 500, fontSize: '0.86rem', cursor: 'pointer' }}>
                                        <input
                                          type="checkbox"
                                          checked={val === true || val === 'true' || val === 'yes' || val === '1'}
                                          onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.checked ? 'true' : 'false')}
                                        />
                                        Checked
                                      </label>
                                    ) : f.fieldType === 'select' && Array.isArray(f.options) && f.options.length > 0 ? (
                                      <select
                                        className="admin-form-input"
                                        value={val}
                                        onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.value)}
                                      >
                                        <option value="">Select…</option>
                                        {f.options.map((opt) => (
                                          <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                      </select>
                                    ) : f.fieldType === 'textarea' ? (
                                      <textarea
                                        className="admin-form-input"
                                        rows="2"
                                        value={val}
                                        onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.value)}
                                        placeholder={`Enter ${f.label || f.fieldKey}`}
                                      />
                                    ) : (
                                      <input
                                        type="text"
                                        className="admin-form-input"
                                        value={val}
                                        onChange={(e) => handleReportFieldChange(tIdKey, f.fieldKey, e.target.value)}
                                        placeholder={`Enter ${f.label || f.fieldKey}`}
                                      />
                                    )}
                                  </div>
                                );
                              })}
                            </div>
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
                  onClick={() => setGenerateModalOpen(false)}
                  disabled={generatingReport}
                >
                  Close
                </button>
                <button
                  type="submit"
                  className="btn-admin-action"
                  style={{ background: '#4f46e5', color: '#fff', fontWeight: 700, padding: '0.6rem 1.25rem' }}
                  disabled={generatingReport || schemaLoading || !(reportSchema?.tests || []).some((t) => t.hasTemplate)}
                >
                  {generatingReport ? 'Generating PDF + QR…' : '🧪 Generate & Publish PDF Report'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminOrdersTab;
