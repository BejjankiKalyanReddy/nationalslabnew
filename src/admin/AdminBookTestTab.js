import React, { useState, useEffect, useMemo } from 'react';
import {
  createOrder,
  adminUpdateOrder,
  getOrderById,
  getAvailableSlots,
  getAvailableSlotsByDate,
  lookupUserByMobile,
  downloadOrderInvoice,
  shareOrderPdfOnWhatsApp,
  LAB_ID,
} from '../services/api';
import { calcAgeFromDob, extractAgeFields, buildAgePayload } from '../utils/ageUtils';

const AdminBookTestTab = ({
  tests = [],
  agents = [],
  orders = [],
  currentLab = null,
  initialOrder = null,
  onClearInitialOrder,
  onOrderSaved,
  onRefresh,
  onNavigateTab,
}) => {
  const activeLabId = currentLab?.labId || orders[0]?.labId || LAB_ID;

  const [bookingForm, setBookingForm] = useState({
    userId: null,
    fullname: '',
    mobile: '',
    ageMode: 'age',
    age: '',
    ageYears: '',
    ageMonths: '',
    ageDays: '',
    dob: '',
    gender: '',
    referringDoctor: 'SELF',
    email: '',
    addressDetails: '',
    collectionType: 'home',
    slotDate: new Date().toISOString().split('T')[0],
    slotTime: '',
    slotId: '',
    paymentMode: 'CASH',
    paymentStatus: 'PENDING',
    paidAmount: '',
    agentName: '',
    agentPhone: '',
    discountAmount: '',
  });

  const [editingOrderId, setEditingOrderId] = useState(null);
  const [editingOriginalStatus, setEditingOriginalStatus] = useState('');
  const [orderLookupInput, setOrderLookupInput] = useState('');
  const [orderLookupLoading, setOrderLookupLoading] = useState(false);

  const [lookupLoading, setLookupLoading] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);

  const recentDoctors = useMemo(() => {
    const docs = new Set(['SELF']);
    (orders || []).forEach((o) => {
      if (o?.referringDoctor && o.referringDoctor.trim()) {
        docs.add(o.referringDoctor.trim());
      }
    });
    return Array.from(docs).slice(0, 20);
  }, [orders]);

  // Tests search & selection
  const [searchBy, setSearchBy] = useState('all'); // 'all' | 'name' | 'code'
  const [testSearchInput, setTestSearchInput] = useState('');
  const [selectedTests, setSelectedTests] = useState([]);

  // Slots
  const [allAvailableSlots, setAllAvailableSlots] = useState([]);
  const [dateSlots, setDateSlots] = useState([]);
  const [slotsLoading, setSlotsLoading] = useState(false);

  // Submission state
  const [submitting, setSubmitting] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [createdOrder, setCreatedOrder] = useState(null);

  const formatClockTime = (t) => {
    if (!t) return '';
    const parts = String(t).split(':');
    let h = parseInt(parts[0], 10);
    if (isNaN(h)) return t;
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

  // Load all upcoming slots once on mount / lab change
  useEffect(() => {
    let cancelled = false;
    const fetchAllSlots = async () => {
      try {
        const todayStr = new Date().toISOString().split('T')[0];
        const available = await getAvailableSlots(activeLabId);
        if (cancelled) return;
        const list = Array.isArray(available) ? available : [];
        setAllAvailableSlots(list);
        const upcomingDates = Array.from(
          new Set(list.map((s) => s.slotDate).filter((d) => d && d >= todayStr))
        ).sort();
        if (upcomingDates.length > 0 && !upcomingDates.includes(todayStr)) {
          setBookingForm((prev) => ({ ...prev, slotDate: upcomingDates[0] }));
        }
      } catch (err) {
        if (!cancelled) setAllAvailableSlots([]);
      }
    };
    fetchAllSlots();
    return () => {
      cancelled = true;
    };
  }, [activeLabId]);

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

  // Fetch slots for selected date
  useEffect(() => {
    if (!bookingForm.slotDate) return;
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
        if (!cancelled) setDateSlots([]);
      } finally {
        if (!cancelled) setSlotsLoading(false);
      }
    };

    loadDateSlots();
    return () => {
      cancelled = true;
    };
  }, [bookingForm.slotDate, activeLabId]);

  const handleLookupCustomerMobile = async (mobileValue) => {
    const clean = (mobileValue || bookingForm.mobile || '').replace(/\D/g, '').slice(-10);
    if (clean.length !== 10) {
      setBookingError('Please enter a 10-digit mobile number to search.');
      return;
    }
    setBookingError('');
    setLookupLoading(true);
    try {
      const res = await lookupUserByMobile(clean);
      if (res && res.exists) {
        const savedAddrs = Array.isArray(res.addresses) ? res.addresses.filter(Boolean) : [];
        const ageExtracted = extractAgeFields(res);
        setBookingForm((prev) => ({
          ...prev,
          userId: res.userId || null,
          fullname: res.fullname || prev.fullname,
          ageMode: ageExtracted.ageMode,
          age: ageExtracted.ageYears || prev.age,
          ageYears: ageExtracted.ageYears || prev.ageYears,
          ageMonths: ageExtracted.ageMonths || prev.ageMonths,
          ageDays: ageExtracted.ageDays || prev.ageDays,
          dob: ageExtracted.dob || prev.dob,
          gender: res.gender || prev.gender,
          email: res.email || prev.email,
          addressDetails: res.addressDetails || savedAddrs[0] || prev.addressDetails,
        }));
        setLookupResult({
          found: true,
          message: `Existing customer found (${res.fullname || clean}) — details auto-filled!`,
          addresses: savedAddrs,
        });
      } else {
        setBookingForm((prev) => ({ ...prev, userId: null }));
        setLookupResult({
          found: false,
          message: 'New customer — enter Patient Name, Age, Gender & Address below.',
          addresses: [],
        });
      }
    } catch (err) {
      setLookupResult({
        found: false,
        message: 'Lookup unavailable — please enter customer details manually.',
        addresses: [],
      });
    } finally {
      setLookupLoading(false);
    }
  };

  const filteredCatalogTests = useMemo(() => {
    const q = testSearchInput.trim().toLowerCase();
    if (!q) return tests;
    return tests.filter((t) => {
      const name = (t.testName || '').toLowerCase();
      const code = (t.testCode || '').toLowerCase();
      const cat = (t.categoryName || '').toLowerCase();
      if (searchBy === 'code') return code.includes(q);
      if (searchBy === 'name') return name.includes(q);
      return name.includes(q) || code.includes(q) || cat.includes(q);
    });
  }, [tests, testSearchInput, searchBy]);

  const handleToggleTest = (test) => {
    const exists = selectedTests.some((t) => t.testId === test.testId);
    if (exists) {
      setSelectedTests((prev) => prev.filter((t) => t.testId !== test.testId));
    } else {
      setSelectedTests((prev) => [...prev, test]);
    }
  };

  const subtotalAmount = useMemo(() => {
    return selectedTests.reduce((acc, t) => {
      const p = parseFloat(t.testDiscountedPrice ?? t.testOriginalPrice ?? 0);
      return acc + (isNaN(p) ? 0 : p);
    }, 0);
  }, [selectedTests]);

  const discountVal = Math.max(0, Math.min(subtotalAmount, parseFloat(bookingForm.discountAmount) || 0));
  const netPayableAmount = Math.max(0, subtotalAmount - discountVal);
  const resolvedPaidAmount =
    bookingForm.paymentStatus === 'PAID'
      ? netPayableAmount
      : bookingForm.paymentStatus === 'PARTIAL'
      ? Math.max(0, Math.min(netPayableAmount, parseFloat(bookingForm.paidAmount) || 0))
      : 0;
  const resolvedRemainingAmount = Math.max(0, netPayableAmount - resolvedPaidAmount);

  const hydrateOrderIntoForm = (ord) => {
    if (!ord) return;
    const totalAmt = Number(ord.totalAmount || 0);
    const paidAmt = Number(
      ord.paidAmount !== null && ord.paidAmount !== undefined
        ? ord.paidAmount
        : ord.paymentStatus === 'PAID'
        ? totalAmt
        : 0
    );
    const hydratedTests = (ord.items || []).map((item) => {
      const matched = tests.find((t) => Number(t.testId) === Number(item.testId));
      return (
        matched || {
          testId: item.testId,
          testName: item.testName,
          testCode: item.testCode || '',
          testDiscountedPrice: item.price,
          testOriginalPrice: item.price,
        }
      );
    });
    const subtotalSum = hydratedTests.reduce(
      (sum, t) => sum + Number(t.testDiscountedPrice ?? t.testOriginalPrice ?? 0),
      0
    );
    const inferredDiscount = Math.max(0, subtotalSum - totalAmt);

    setEditingOrderId(ord.orderId);
    setEditingOriginalStatus(ord.orderStatus || '');
    setOrderLookupInput(String(ord.orderId));
    const ordAge = extractAgeFields(ord);
    setBookingForm({
      userId: ord.userId || null,
      fullname: ord.fullname || '',
      mobile: ord.mobile || '',
      ageMode: ordAge.ageMode,
      age: ordAge.ageYears,
      ageYears: ordAge.ageYears,
      ageMonths: ordAge.ageMonths,
      ageDays: ordAge.ageDays,
      dob: ordAge.dob,
      gender: ord.gender || '',
      referringDoctor: ord.referringDoctor || 'SELF',
      email: ord.email || '',
      addressDetails: ord.addressDetails || '',
      collectionType: (ord.collectionType || 'home').toLowerCase(),
      slotDate: ord.slotDate || new Date().toISOString().split('T')[0],
      slotTime: ord.slotTime || '',
      slotId: ord.slotId ? String(ord.slotId) : '',
      paymentMode: ord.paymentMode || 'CASH',
      paymentStatus: ord.paymentStatus || (paidAmt >= totalAmt && totalAmt > 0 ? 'PAID' : paidAmt > 0 ? 'PARTIAL' : 'PENDING'),
      paidAmount: paidAmt > 0 ? String(paidAmt) : '',
      agentName: ord.agentName || '',
      agentPhone: ord.agentPhone || '',
      discountAmount: inferredDiscount > 0.01 ? String(inferredDiscount) : '',
    });
    setSelectedTests(hydratedTests);
    setLookupResult({
      found: true,
      message: `Loaded Order #${ord.orderId} (${ord.fullname || ord.mobile}) for editing`,
      addresses: ord.addressDetails ? [ord.addressDetails] : [],
    });
    setBookingError('');
    setCreatedOrder(null);
  };

  useEffect(() => {
    if (initialOrder && initialOrder.orderId) {
      hydrateOrderIntoForm(initialOrder);
    }
  }, [initialOrder?.orderId]);

  const handleLookupOrderById = async () => {
    const cleanId = String(orderLookupInput || '').replace(/\D/g, '');
    if (!cleanId) {
      setBookingError('Enter an Order # to load for editing.');
      return;
    }
    setOrderLookupLoading(true);
    setBookingError('');
    try {
      const localMatch = (orders || []).find((o) => String(o.orderId) === cleanId);
      const ord = localMatch || (await getOrderById(cleanId));
      if (!ord || !ord.orderId) {
        setBookingError(`Order #${cleanId} was not found.`);
      } else {
        hydrateOrderIntoForm(ord);
      }
    } catch (err) {
      setBookingError(err?.message || `Could not find Order #${cleanId}.`);
    } finally {
      setOrderLookupLoading(false);
    }
  };

  const handleResetForm = () => {
    const todayStr = new Date().toISOString().split('T')[0];
    setEditingOrderId(null);
    setEditingOriginalStatus('');
    setOrderLookupInput('');
    if (onClearInitialOrder) onClearInitialOrder();
    setBookingForm({
      userId: null,
      fullname: '',
      mobile: '',
      ageMode: 'age',
      age: '',
      ageYears: '',
      ageMonths: '',
      ageDays: '',
      dob: '',
      gender: '',
      referringDoctor: 'SELF',
      email: '',
      addressDetails: '',
      collectionType: 'home',
      slotDate: availableSlotDates[0]?.date || todayStr,
      slotTime: '',
      slotId: '',
      paymentMode: 'CASH',
      paymentStatus: 'PENDING',
      paidAmount: '',
      agentName: '',
      agentPhone: '',
      discountAmount: '',
    });
    setSelectedTests([]);
    setTestSearchInput('');
    setLookupResult(null);
    setBookingError('');
    setCreatedOrder(null);
  };

  const handleSubmitBooking = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setBookingError('');
    setCreatedOrder(null);

    const cleanMobile = bookingForm.mobile.trim().replace(/\D/g, '');
    if (cleanMobile.length !== 10) {
      setBookingError('Please enter a valid 10-digit customer mobile number.');
      return;
    }
    if (!bookingForm.fullname.trim()) {
      setBookingError('Patient Full Name is mandatory.');
      return;
    }
    if (bookingForm.collectionType === 'home' && !bookingForm.addressDetails.trim()) {
      setBookingError('Customer address is mandatory for Home Visit collection.');
      return;
    }
    if (!bookingForm.slotDate) {
      setBookingError('Please select a collection date.');
      return;
    }
    if (!editingOrderId && dateSlots.length > 0 && !bookingForm.slotId) {
      setBookingError('Please select an available time slot.');
      return;
    }
    if (!bookingForm.slotTime.trim()) {
      setBookingError('Please select or enter a collection time slot.');
      return;
    }
    if (selectedTests.length === 0) {
      setBookingError('Please select at least one diagnostic test or package.');
      return;
    }

    setSubmitting(true);
    try {
      const items = selectedTests.map((t) => ({
        testId: t.testId,
        testName: t.testName,
        price: parseFloat(t.testDiscountedPrice ?? t.testOriginalPrice ?? 0),
      }));

      const agePayload = buildAgePayload(bookingForm);
      const payload = {
        ...(bookingForm.userId ? { userId: bookingForm.userId } : {}),
        labId: activeLabId,
        fullname: bookingForm.fullname.trim(),
        mobile: cleanMobile,
        email: bookingForm.email?.trim() || null,
        ...agePayload,
        gender: bookingForm.gender || null,
        referringDoctor: bookingForm.referringDoctor?.trim() || 'SELF',
        addressDetails:
          bookingForm.addressDetails.trim() ||
          (bookingForm.collectionType === 'clinic' ? 'Clinical Center Visit' : 'Home Address'),
        collectionType: bookingForm.collectionType,
        slotDate: bookingForm.slotDate,
        slotTime: bookingForm.slotTime,
        slotId: bookingForm.slotId ? parseInt(bookingForm.slotId, 10) : null,
        items,
        totalAmount: netPayableAmount,
        paidAmount: resolvedPaidAmount,
        remainingAmount: resolvedRemainingAmount,
        paymentMode: bookingForm.paymentMode,
        paymentStatus:
          resolvedRemainingAmount <= 0 && netPayableAmount > 0
            ? 'PAID'
            : resolvedPaidAmount > 0
            ? 'PARTIAL'
            : 'PENDING',
        orderStatus: editingOrderId
          ? (editingOriginalStatus === 'PENDING' && bookingForm.agentName ? 'BOOKED' : editingOriginalStatus || 'PENDING')
          : (bookingForm.agentName ? 'BOOKED' : 'PENDING'),
        agentName: bookingForm.agentName || null,
        agentPhone: bookingForm.agentPhone || null,
      };

      const wasEdit = Boolean(editingOrderId);
      const res = editingOrderId
        ? await adminUpdateOrder(editingOrderId, payload)
        : await createOrder(payload);

      handleResetForm();
      if (onRefresh) onRefresh();
      if (onOrderSaved) {
        onOrderSaved(res, wasEdit);
      } else {
        setCreatedOrder(res);
        if (onNavigateTab) onNavigateTab('orders');
      }
    } catch (err) {
      setBookingError(err?.message || (editingOrderId ? 'Failed to update order.' : 'Failed to create booking order.'));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Top Action Header Card */}
      <div className="admin-panel-card" style={{ marginBottom: 0 }}>
        {/* Top Action Header & Quick Registration / Booking Mode */}
        <div className="panel-card-header" style={{ padding: '1rem 1.25rem', flexWrap: 'wrap', gap: '0.85rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0 }}>
                {editingOrderId
                  ? `✏️ Editing Existing Order #${editingOrderId}`
                  : '🩺 Patient Registration & Direct Test Booking'}
              </h3>
              {editingOrderId && (
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  padding: '3px 10px',
                  borderRadius: '999px',
                  background: '#fef3c7',
                  color: '#92400e',
                  border: '1px solid #fde68a',
                }}>
                  Edit Mode
                </span>
              )}
            </div>
            <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Search existing customer by mobile, register new patient, or load an existing Order # to modify details.
            </span>
          </div>
          <div className="panel-header-actions" style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', background: '#f8fafc', padding: '4px 6px', borderRadius: '8px', border: '1px solid #cbd5e1' }}>
              <input
                type="text"
                className="admin-form-input"
                placeholder="Order # (e.g. 663956)"
                value={orderLookupInput}
                onChange={(e) => setOrderLookupInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleLookupOrderById();
                  }
                }}
                style={{ width: '155px', padding: '5px 8px', fontSize: '0.82rem' }}
              />
              <button
                type="button"
                className="btn-admin-action"
                style={{ background: '#0f172a', color: '#fff', padding: '6px 10px', fontSize: '0.8rem' }}
                disabled={orderLookupLoading}
                onClick={handleLookupOrderById}
              >
                {orderLookupLoading ? 'Loading...' : '🔍 Load Order'}
              </button>
            </div>
            <button
              type="button"
              className="btn-admin-action btn-secondary-action"
              onClick={handleResetForm}
            >
              {editingOrderId ? '✖ Exit Edit' : '↻ Clear Form'}
            </button>
            {onNavigateTab && (
              <button
                type="button"
                className="btn-admin-action"
                style={{ background: '#e0f2fe', color: '#0369a1' }}
                onClick={() => onNavigateTab('orders')}
              >
                📋 Back to Orders
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Feedback Alerts */}
      {bookingError && (
        <div style={{ padding: '0.85rem 1.1rem', borderRadius: '10px', background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca', fontWeight: 600, fontSize: '0.9rem' }}>
          ⚠️ {bookingError}
        </div>
      )}

      {createdOrder && (
        <div style={{
          padding: '1rem 1.25rem',
          borderRadius: '10px',
          background: '#dcfce7',
          color: '#166534',
          border: '1px solid #bbf7d0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '0.75rem',
        }}>
          <div>
            <strong style={{ fontSize: '1rem' }}>
              🎉 Order #{createdOrder.orderId} Booked Successfully for {createdOrder.fullname || bookingForm.fullname}!
            </strong>
            <div style={{ fontSize: '0.84rem', marginTop: '3px', color: '#15803d' }}>
              Status: {createdOrder.orderStatus} • Slot: {createdOrder.slotDate} ({createdOrder.slotTime}) • Total: ₹{createdOrder.totalAmount}
            </div>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-admin-action"
              style={{ background: '#0ea5e9', color: '#fff', fontWeight: 700 }}
              onClick={async () => {
                try {
                  await downloadOrderInvoice(createdOrder.orderId);
                } catch (err) {
                  alert(err?.message || 'Could not download invoice PDF');
                }
              }}
            >
              🧾 Download Invoice (PDF)
            </button>
            <button
              type="button"
              className="btn-admin-action"
              style={{ background: '#25d366', color: '#fff', fontWeight: 700 }}
              onClick={async () => {
                try {
                  const res = await shareOrderPdfOnWhatsApp({
                    orderId: createdOrder.orderId,
                    mobile: createdOrder.mobile || bookingForm.mobile,
                    fullname: createdOrder.fullname || bookingForm.fullname || 'Patient',
                    labName: currentLab?.labName || 'NationalsLab',
                    type: 'invoice',
                  });
                  if (res?.method === 'download-and-chat') {
                    alert(`Downloaded ${res.filename}. Attach or drag-and-drop it into the opened WhatsApp chat.`);
                  }
                } catch (err) {
                  alert(err?.message || 'Could not share invoice PDF on WhatsApp');
                }
              }}
            >
              💬 Send Invoice PDF (WhatsApp)
            </button>
            <button
              type="button"
              className="btn-admin-action"
              style={{ background: '#15803d', color: '#fff', fontWeight: 700 }}
              onClick={handleResetForm}
            >
              ➕ Book Another Patient
            </button>
            {onNavigateTab && (
              <button
                type="button"
                className="btn-admin-action"
                style={{ background: '#fff', color: '#166534', border: '1px solid #86efac', fontWeight: 700 }}
                onClick={() => onNavigateTab('orders')}
              >
                View in Orders →
              </button>
            )}
          </div>
        </div>
      )}

      {/* Full-Page Booking Form */}
      <form onSubmit={handleSubmitBooking} style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
        {/* SECTION 1: Demographic Details (Full-Width Horizontal Grid) */}
        <div className="admin-panel-card" style={{ marginBottom: 0 }}>
          <div className="panel-card-header" style={{ padding: '0.85rem 1.25rem', background: '#f8fafc' }}>
            <h3 style={{ fontSize: '0.98rem' }}>1. Demographic &amp; Customer Details</h3>
            {lookupResult && (
              <span style={{
                padding: '4px 10px',
                borderRadius: '999px',
                fontSize: '0.78rem',
                fontWeight: 700,
                background: lookupResult.found ? '#dcfce7' : '#fef3c7',
                color: lookupResult.found ? '#166534' : '#92400e',
              }}>
                {lookupResult.found ? '✅ ' : 'ℹ️ '}{lookupResult.message}
              </span>
            )}
          </div>

          <div style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.95rem' }}>
            {/* Row 1: Mobile (Search) | Patient Name | Age (Y/M/D) | DOB | Gender */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.35fr 1.45fr 1.35fr 1fr 0.75fr', gap: '0.85rem', alignItems: 'end' }}>
              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                  Mobile No. (10 digits) <span style={{ color: '#ef4444' }}>*</span>
                </label>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <input
                    type="tel"
                    className="admin-form-input"
                    placeholder="e.g. 9876543210"
                    maxLength="10"
                    value={bookingForm.mobile}
                    onChange={(e) => {
                      const digits = e.target.value.replace(/\D/g, '').slice(0, 10);
                      setBookingForm((prev) => ({
                        ...prev,
                        mobile: digits,
                        ...(digits.length < 10 ? { userId: null } : {}),
                      }));
                      if (digits.length < 10) setLookupResult(null);
                      if (digits.length === 10) handleLookupCustomerMobile(digits);
                    }}
                    required
                  />
                  <button
                    type="button"
                    className="btn-admin-action"
                    style={{ background: '#0ea5e9', color: '#fff', padding: '0 14px', fontWeight: 700, whiteSpace: 'nowrap' }}
                    disabled={lookupLoading || bookingForm.mobile.length !== 10}
                    onClick={() => handleLookupCustomerMobile(bookingForm.mobile)}
                  >
                    {lookupLoading ? '...' : '🔍 Search'}
                  </button>
                </div>
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                  Patient Full Name <span style={{ color: '#ef4444' }}>*</span>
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
                <label
                  style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                  onClick={() => setBookingForm((prev) => ({ ...prev, ageMode: 'age', dob: '' }))}
                >
                  <input
                    type="radio"
                    name="frontDeskAgeMode"
                    checked={bookingForm.ageMode !== 'dob'}
                    onChange={() => setBookingForm((prev) => ({ ...prev, ageMode: 'age', dob: '' }))}
                  />
                  <span>Age (Y / M / D)</span>
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '5px' }}>
                  <input
                    type="number"
                    min="0"
                    max="125"
                    className="admin-form-input"
                    placeholder="Years"
                    title="Years"
                    disabled={bookingForm.ageMode === 'dob'}
                    style={bookingForm.ageMode === 'dob' ? { background: '#f1f5f9', color: '#475569' } : undefined}
                    value={bookingForm.ageYears}
                    onChange={(e) => setBookingForm((prev) => ({
                      ...prev,
                      ageMode: 'age',
                      dob: '',
                      ageYears: e.target.value,
                      age: e.target.value,
                    }))}
                  />
                  <input
                    type="number"
                    min="0"
                    max="11"
                    className="admin-form-input"
                    placeholder="Months"
                    title="Months"
                    disabled={bookingForm.ageMode === 'dob'}
                    style={bookingForm.ageMode === 'dob' ? { background: '#f1f5f9', color: '#475569' } : undefined}
                    value={bookingForm.ageMonths}
                    onChange={(e) => setBookingForm((prev) => ({
                      ...prev,
                      ageMode: 'age',
                      dob: '',
                      ageMonths: e.target.value,
                    }))}
                  />
                  <input
                    type="number"
                    min="0"
                    max="31"
                    className="admin-form-input"
                    placeholder="Days"
                    title="Days"
                    disabled={bookingForm.ageMode === 'dob'}
                    style={bookingForm.ageMode === 'dob' ? { background: '#f1f5f9', color: '#475569' } : undefined}
                    value={bookingForm.ageDays}
                    onChange={(e) => setBookingForm((prev) => ({
                      ...prev,
                      ageMode: 'age',
                      dob: '',
                      ageDays: e.target.value,
                    }))}
                  />
                </div>
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label
                  style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' }}
                  onClick={() => setBookingForm((prev) => ({ ...prev, ageMode: 'dob' }))}
                >
                  <input
                    type="radio"
                    name="frontDeskAgeMode"
                    checked={bookingForm.ageMode === 'dob'}
                    onChange={() => setBookingForm((prev) => ({ ...prev, ageMode: 'dob' }))}
                  />
                  <span>DOB</span>
                </label>
                <input
                  type="date"
                  max={new Date().toISOString().split('T')[0]}
                  className="admin-form-input"
                  value={bookingForm.dob}
                  onFocus={() => setBookingForm((prev) => ({ ...prev, ageMode: 'dob' }))}
                  onChange={(e) => {
                    const nextDob = e.target.value;
                    const calc = calcAgeFromDob(nextDob);
                    setBookingForm((prev) => ({
                      ...prev,
                      ageMode: 'dob',
                      dob: nextDob,
                      ageYears: calc.ageYears,
                      ageMonths: calc.ageMonths,
                      ageDays: calc.ageDays,
                      age: calc.ageYears,
                    }));
                  }}
                />
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                  Gender
                </label>
                <select
                  className="admin-form-input"
                  value={bookingForm.gender}
                  onChange={(e) => setBookingForm({ ...bookingForm, gender: e.target.value })}
                >
                  <option value="">Select</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
              </div>
            </div>

            {/* Row 2: Visit Type | Referring Doctor | Email ID | Address */}
            <div style={{ display: 'grid', gridTemplateColumns: '1.05fr 1.15fr 1fr 2fr', gap: '1rem', alignItems: 'start' }}>
              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>Visit / Collection Mode</label>
                <select
                  className="admin-form-input"
                  value={bookingForm.collectionType}
                  onChange={(e) => {
                    const nextType = e.target.value;
                    setBookingForm((prev) => ({
                      ...prev,
                      collectionType: nextType,
                      ...(nextType === 'clinic' ? { agentPhone: '', agentName: '' } : {}),
                    }));
                  }}
                >
                  <option value="home">🏠 Home Visit Collection</option>
                  <option value="clinic">🏥 Walk-in Lab / Center Visit</option>
                </select>
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span>Referring Doctor</span>
                  {bookingForm.referringDoctor !== 'SELF' && (
                    <button
                      type="button"
                      onClick={() => setBookingForm({ ...bookingForm, referringDoctor: 'SELF' })}
                      style={{
                        border: 'none',
                        background: '#e0f2fe',
                        color: '#0369a1',
                        fontSize: '0.68rem',
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: '4px',
                        cursor: 'pointer',
                      }}
                    >
                      Set SELF
                    </button>
                  )}
                </label>
                <input
                  type="text"
                  list="recent-doctors-list"
                  className="admin-form-input"
                  placeholder="SELF or Dr. Name"
                  value={bookingForm.referringDoctor}
                  onChange={(e) => setBookingForm({ ...bookingForm, referringDoctor: e.target.value })}
                />
                <datalist id="recent-doctors-list">
                  {recentDoctors.map((doc) => (
                    <option key={doc} value={doc} />
                  ))}
                </datalist>
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>Email ID (Optional)</label>
                <input
                  type="email"
                  className="admin-form-input"
                  placeholder="customer@email.com"
                  value={bookingForm.email}
                  onChange={(e) => setBookingForm({ ...bookingForm, email: e.target.value })}
                />
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                  Address, City &amp; Pin Code {bookingForm.collectionType === 'home' && <span style={{ color: '#ef4444' }}>*</span>}
                </label>
                <input
                  type="text"
                  className="admin-form-input"
                  placeholder="House No., Street, Area, City - Pincode"
                  value={bookingForm.addressDetails}
                  onChange={(e) => setBookingForm({ ...bookingForm, addressDetails: e.target.value })}
                  required={bookingForm.collectionType === 'home'}
                />
                {lookupResult?.addresses?.length > 1 && (
                  <div style={{ marginTop: '6px', display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center' }}>
                    <span style={{ fontSize: '0.74rem', color: '#64748b', fontWeight: 600 }}>Saved Addresses:</span>
                    {lookupResult.addresses.map((addr, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setBookingForm((prev) => ({ ...prev, addressDetails: addr }))}
                        style={{
                          fontSize: '0.73rem',
                          padding: '3px 8px',
                          borderRadius: '999px',
                          border: bookingForm.addressDetails === addr ? '1px solid #0284c7' : '1px solid #cbd5e1',
                          background: bookingForm.addressDetails === addr ? '#e0f2fe' : '#fff',
                          color: '#0f172a',
                          cursor: 'pointer',
                        }}
                      >
                        {addr.length > 44 ? `${addr.slice(0, 44)}...` : addr}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* SECTION 2: Scheduling & Field Phlebotomist Assignment */}
        <div className="admin-panel-card" style={{ marginBottom: 0 }}>
          <div className="panel-card-header" style={{ padding: '0.85rem 1.25rem', background: '#f8fafc' }}>
            <h3 style={{ fontSize: '0.98rem' }}>2. Sample Collection Schedule &amp; Field Technician</h3>
            {!slotsLoading && dateSlots.length > 0 && (
              <span style={{ fontSize: '0.78rem', color: '#059669', fontWeight: 700 }}>
                ✓ {dateSlots.length} backend {dateSlots.length === 1 ? 'slot' : 'slots'} available for {bookingForm.slotDate}
              </span>
            )}
          </div>

          <div style={{ padding: '1.15rem 1.25rem', display: 'grid', gridTemplateColumns: '1fr 2fr 1.2fr', gap: '1.25rem', alignItems: 'start' }}>
            {/* Date Picker + Date Chips */}
            <div className="admin-form-group" style={{ margin: 0 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                Collection Date <span style={{ color: '#ef4444' }}>*</span>
              </label>
              <input
                type="date"
                className="admin-form-input"
                value={bookingForm.slotDate}
                onChange={(e) => setBookingForm({ ...bookingForm, slotDate: e.target.value, slotId: '', slotTime: '' })}
                required
              />
              {availableSlotDates.length > 0 && (
                <div className="admin-date-chips" style={{ marginTop: '8px' }}>
                  {availableSlotDates.slice(0, 6).map((d) => {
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
              )}
            </div>

            {/* Time Slots Selector */}
            <div className="admin-form-group" style={{ margin: 0 }}>
              <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                Available Time Slots <span style={{ color: '#ef4444' }}>*</span>
              </label>
              {slotsLoading ? (
                <div style={{ padding: '0.75rem', borderRadius: '8px', background: '#f8fafc', border: '1px solid #e2e8f0', color: '#64748b', fontSize: '0.84rem' }}>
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <input
                    type="text"
                    className="admin-form-input"
                    placeholder="No slots configured — enter custom walk-in time e.g. 09:00 AM - 11:00 AM"
                    value={bookingForm.slotTime}
                    onChange={(e) => setBookingForm({ ...bookingForm, slotId: '', slotTime: e.target.value })}
                    required
                  />
                  <span style={{ fontSize: '0.75rem', color: '#b45309' }}>
                    ⚠️ No backend slots available for {bookingForm.slotDate}; custom walk-in time enabled.
                  </span>
                </div>
              )}
            </div>

            {/* Phlebotomist / Field Agent (Home Collection Only) */}
            {bookingForm.collectionType === 'clinic' ? (
              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                  Collection Counter
                </label>
                <div style={{
                  padding: '0.65rem 0.85rem',
                  borderRadius: '8px',
                  background: '#f0f9ff',
                  border: '1px solid #bae6fd',
                  color: '#0369a1',
                  fontSize: '0.83rem',
                  fontWeight: 600,
                }}>
                  🏥 Clinic Walk-in Visit — No Field Agent Required
                </div>
              </div>
            ) : (
              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                  Assign Field Boy / Phlebotomist
                </label>
                <select
                  className="admin-form-input"
                  value={bookingForm.agentPhone}
                  onChange={(e) => {
                    const ag = agents.find((a) => (a.agentPhone || a.agentMobileNumber) === e.target.value);
                    setBookingForm({
                      ...bookingForm,
                      agentPhone: e.target.value,
                      agentName: ag ? ag.agentName : '',
                    });
                  }}
                >
                  <option value="">Unassigned (Keep PENDING)</option>
                  {agents.map((a) => {
                    const phone = a.agentPhone || a.agentMobileNumber || '';
                    return (
                      <option key={a.agentId || phone} value={phone}>
                        {a.agentName} ({phone})
                      </option>
                    );
                  })}
                </select>
                <span style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '4px' }}>
                  Assigning an agent sets initial status to <strong>BOOKED</strong>.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* SECTION 3: Bottom Split — Left: Diagnostic Tests & Table | Right: Payment & Billing Summary */}
        <div style={{ display: 'grid', gridTemplateColumns: '1.65fr 1fr', gap: '1.25rem', alignItems: 'start' }}>
          {/* Left: Test Catalog Search & Selected Tests Table */}
          <div className="admin-panel-card" style={{ marginBottom: 0 }}>
            <div className="panel-card-header" style={{ padding: '0.85rem 1.25rem', background: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
                <h3 style={{ fontSize: '0.98rem' }}>3. Tests &amp; Packages</h3>
                <div style={{ display: 'flex', gap: '10px', fontSize: '0.8rem', fontWeight: 600, color: '#334155' }}>
                  {[
                    { id: 'all', label: 'All Fields' },
                    { id: 'name', label: 'By Test Name' },
                    { id: 'code', label: 'By Test Code' },
                  ].map((opt) => (
                    <label key={opt.id} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', cursor: 'pointer' }}>
                      <input
                        type="radio"
                        name="testSearchMode"
                        checked={searchBy === opt.id}
                        onChange={() => setSearchBy(opt.id)}
                      />
                      {opt.label}
                    </label>
                  ))}
                </div>
              </div>
              <div style={{ fontSize: '0.84rem', fontWeight: 700, color: '#0891b2' }}>
                Total Tests: {selectedTests.length} &nbsp;|&nbsp; Subtotal: ₹{subtotalAmount.toFixed(2).replace(/\.00$/, '')}
              </div>
            </div>

            <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              {/* Search Bar + Quick Add List */}
              <input
                type="text"
                className="admin-form-input"
                placeholder={
                  searchBy === 'code'
                    ? 'Type test code (e.g. BMI045, CBC01)...'
                    : searchBy === 'name'
                    ? 'Type test name (e.g. Thyroid, Lipid)...'
                    : 'Search catalog by Test Name, Test Code, or Category...'
                }
                value={testSearchInput}
                onChange={(e) => setTestSearchInput(e.target.value)}
              />

              <div style={{ maxHeight: '190px', overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px', background: '#fff' }}>
                {filteredCatalogTests.length === 0 ? (
                  <div style={{ padding: '1rem', textAlign: 'center', color: '#94a3b8', fontSize: '0.85rem' }}>
                    No matching tests found in catalog.
                  </div>
                ) : (
                  filteredCatalogTests.slice(0, 60).map((t) => {
                    const isChecked = selectedTests.some((st) => st.testId === t.testId);
                    const price = t.testDiscountedPrice ?? t.testOriginalPrice ?? 0;
                    return (
                      <div
                        key={t.testId}
                        onClick={() => handleToggleTest(t)}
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
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {}}
                            style={{ cursor: 'pointer' }}
                          />
                          {t.testCode && (
                            <span style={{
                              fontSize: '0.73rem',
                              fontWeight: 700,
                              background: '#e0f2fe',
                              color: '#0369a1',
                              padding: '2px 6px',
                              borderRadius: '4px',
                              whiteSpace: 'nowrap',
                            }}>
                              {t.testCode}
                            </span>
                          )}
                          <span style={{ fontSize: '0.86rem', fontWeight: 600, color: '#1e293b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {t.testName}
                          </span>
                          {t.categoryName && (
                            <span style={{ fontSize: '0.74rem', color: '#64748b', whiteSpace: 'nowrap' }}>
                              ({t.categoryName})
                            </span>
                          )}
                        </div>
                        <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0ea5e9', marginLeft: '10px', whiteSpace: 'nowrap' }}>
                          ₹{price}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Selected Tests Table */}
              <div style={{ border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden' }}>
                <table className="admin-table" style={{ width: '100%', margin: 0 }}>
                  <thead>
                    <tr style={{ background: '#f1f5f9' }}>
                      <th style={{ width: '42px', padding: '8px 10px' }}>#</th>
                      <th style={{ width: '110px', padding: '8px 10px' }}>Code</th>
                      <th style={{ padding: '8px 10px' }}>Selected Diagnostic Test</th>
                      <th style={{ width: '90px', padding: '8px 10px', textAlign: 'right' }}>Amt (₹)</th>
                      <th style={{ width: '75px', padding: '8px 10px', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedTests.length === 0 ? (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', padding: '1rem', color: '#94a3b8', fontSize: '0.84rem' }}>
                          No tests selected yet. Click tests above to add them to this booking.
                        </td>
                      </tr>
                    ) : (
                      selectedTests.map((t, idx) => {
                        const price = t.testDiscountedPrice ?? t.testOriginalPrice ?? 0;
                        return (
                          <tr key={t.testId}>
                            <td style={{ padding: '8px 10px' }}>{idx + 1}</td>
                            <td style={{ padding: '8px 10px', fontWeight: 600, color: '#475569' }}>{t.testCode || '-'}</td>
                            <td style={{ padding: '8px 10px', fontWeight: 600, color: '#0f172a' }}>{t.testName}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'right', fontWeight: 700 }}>{price}</td>
                            <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                              <button
                                type="button"
                                onClick={() => handleToggleTest(t)}
                                style={{
                                  background: '#fee2e2',
                                  color: '#b91c1c',
                                  border: '1px solid #fecaca',
                                  borderRadius: '4px',
                                  padding: '2px 8px',
                                  fontSize: '0.75rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                }}
                              >
                                Remove
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Right: Payment & Billing Summary Card */}
          <div className="admin-panel-card" style={{ marginBottom: 0 }}>
            <div className="panel-card-header" style={{ padding: '0.85rem 1.25rem', background: '#f8fafc' }}>
              <h3 style={{ fontSize: '0.98rem' }}>4. Payment &amp; Confirmation</h3>
            </div>

            <div style={{ padding: '1.15rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>Payment Mode</label>
                <select
                  className="admin-form-input"
                  value={bookingForm.paymentMode}
                  onChange={(e) => setBookingForm({ ...bookingForm, paymentMode: e.target.value })}
                >
                  <option value="CASH">💵 Cash</option>
                  <option value="ONLINE">💳 Online / UPI / Card</option>
                </select>
              </div>

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>Payment Status</label>
                <select
                  className="admin-form-input"
                  value={bookingForm.paymentStatus}
                  onChange={(e) => setBookingForm({ ...bookingForm, paymentStatus: e.target.value })}
                >
                  <option value="PENDING">⏳ Pending / Pay on Draw</option>
                  <option value="PARTIAL">🌗 Partial Payment (Advance)</option>
                  <option value="PAID">✅ Paid Full Amount</option>
                </select>
              </div>

              {bookingForm.paymentStatus === 'PARTIAL' && (
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>
                    Amount Paid Now (₹) <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="number"
                    min="0"
                    max={netPayableAmount}
                    className="admin-form-input"
                    placeholder={`Enter advance up to ₹${netPayableAmount}`}
                    value={bookingForm.paidAmount}
                    onChange={(e) => setBookingForm({ ...bookingForm, paidAmount: e.target.value })}
                  />
                </div>
              )}

              <div className="admin-form-group" style={{ margin: 0 }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, color: '#334155' }}>Discount Amount (₹ Optional)</label>
                <input
                  type="number"
                  min="0"
                  max={subtotalAmount}
                  className="admin-form-input"
                  placeholder="0"
                  value={bookingForm.discountAmount}
                  onChange={(e) => setBookingForm({ ...bookingForm, discountAmount: e.target.value })}
                />
              </div>

              {/* Totals Box */}
              <div style={{
                background: '#f8fafc',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '0.9rem 1rem',
                display: 'flex',
                flexDirection: 'column',
                gap: '6px',
              }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#475569' }}>
                  <span>Tests Subtotal ({selectedTests.length})</span>
                  <strong>₹{subtotalAmount.toFixed(2).replace(/\.00$/, '')}</strong>
                </div>
                {discountVal > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#dc2626' }}>
                    <span>Discount</span>
                    <strong>- ₹{discountVal.toFixed(2).replace(/\.00$/, '')}</strong>
                  </div>
                )}
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.85rem', color: '#16a34a' }}>
                  <span>Paid Amount</span>
                  <strong>₹{resolvedPaidAmount.toFixed(2).replace(/\.00$/, '')}</strong>
                </div>
                <div style={{ borderTop: '1px solid #cbd5e1', paddingTop: '8px', marginTop: '4px', display: 'flex', justifyContent: 'space-between', fontSize: '1.05rem', color: '#0f172a', fontWeight: 800 }}>
                  <span>Remaining Due</span>
                  <span style={{ color: resolvedRemainingAmount > 0 ? '#dc2626' : '#059669' }}>
                    ₹{resolvedRemainingAmount.toFixed(2).replace(/\.00$/, '')}
                  </span>
                </div>
              </div>

              {/* Confirm Actions */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.25rem' }}>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  style={{ width: '100%', justifyContent: 'center', padding: '12px', fontSize: '0.95rem', fontWeight: 700 }}
                  disabled={submitting}
                >
                  {submitting
                    ? (editingOrderId ? 'Updating Order...' : 'Creating Booking...')
                    : (editingOrderId ? `✓ Save Changes to Order #${editingOrderId}` : '✓ Confirm & Book Test')}
                </button>
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  style={{ width: '100%', justifyContent: 'center' }}
                  disabled={submitting}
                  onClick={handleResetForm}
                >
                  Reset / Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
};

export default AdminBookTestTab;
