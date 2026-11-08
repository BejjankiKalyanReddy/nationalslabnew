import React, { useState, useMemo } from 'react';
import {
  updateOrderStatus,
  confirmOrderPayment,
  verifyOrderOtp,
  uploadFile,
  createOrder,
} from '../services/api';

const AdminOrdersTab = ({ orders = [], agents = [], tests = [], slots = [], currentLab, onRefresh }) => {
  const [filterStatus, setFilterStatus] = useState('ALL');
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [assignModalOpen, setAssignModalOpen] = useState(false);
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [rxModalOpen, setRxModalOpen] = useState(false);
  const [otpModalOpen, setOtpModalOpen] = useState(false);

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
    slotTime: '09:00 AM - 11:00 AM',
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

  const handleOpenBookModal = () => {
    const defaultTime = slots && slots.length > 0 && slots[0].startTime && slots[0].endTime
      ? `${slots[0].startTime} - ${slots[0].endTime}`
      : '09:00 AM - 11:00 AM';
    setBookingForm({
      fullname: '',
      mobile: '',
      addressDetails: '',
      collectionType: 'home',
      slotDate: new Date().toISOString().split('T')[0],
      slotTime: defaultTime,
      slotId: slots && slots.length > 0 ? String(slots[0].slotId) : '',
      paymentMode: 'CASH',
      paymentStatus: 'PENDING',
      agentName: '',
      agentPhone: '',
    });
    setSelectedTestsForBooking([]);
    setTestSearchInput('');
    setBookingError('');
    setBookingSuccess('');
    setBookModalOpen(true);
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
      {selectedOrder && !assignModalOpen && !reportModalOpen && !rxModalOpen && !otpModalOpen && (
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
        <div className="admin-modal-overlay" onClick={() => !bookingLoading && setBookModalOpen(false)}>
          <div
            className="admin-modal-box"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '720px', maxHeight: '90vh', overflowY: 'auto' }}
          >
            <div className="admin-modal-header" style={{ position: 'sticky', top: 0, zIndex: 10, background: '#fff' }}>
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

            <form onSubmit={handleCreateCustomerBooking}>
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
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '1rem' }}>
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
                        Date <span style={{ color: '#ef4444' }}>*</span>
                      </label>
                      <input
                        type="date"
                        className="admin-form-input"
                        value={bookingForm.slotDate}
                        onChange={(e) => setBookingForm({ ...bookingForm, slotDate: e.target.value })}
                        required
                      />
                    </div>

                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label style={{ fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>Time Slot</label>
                      {slots && slots.length > 0 ? (
                        <select
                          className="admin-form-input"
                          value={bookingForm.slotId}
                          onChange={(e) => {
                            const found = slots.find((s) => String(s.slotId) === e.target.value);
                            setBookingForm({
                              ...bookingForm,
                              slotId: e.target.value,
                              slotTime: found ? `${found.startTime} - ${found.endTime}` : bookingForm.slotTime,
                            });
                          }}
                        >
                          {slots.map((s) => (
                            <option key={s.slotId} value={s.slotId}>
                              {s.startTime} - {s.endTime}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type="text"
                          className="admin-form-input"
                          placeholder="e.g. 09:00 AM - 11:00 AM"
                          value={bookingForm.slotTime}
                          onChange={(e) => setBookingForm({ ...bookingForm, slotTime: e.target.value })}
                        />
                      )}
                    </div>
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
    </div>
  );
};

export default AdminOrdersTab;
