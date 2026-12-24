import React, { useState, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { uploadLabInvoiceTemplate, updateLabInvoiceTemplate, uploadLabReportChromeFile, updateLabReportChrome } from '../services/api';

const getTodayIso = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const AdminDashboardTab = ({
  orders = [],
  tests = [],
  agents = [],
  labLocations = [],
  currentLab = null,
  onNavigateTab,
  onLabUpdated,
  onRefresh,
  onSessionExpired,
}) => {
  const [tplUploading, setTplUploading] = useState(false);
  const [tplFeedback, setTplFeedback] = useState(null);
  const invoiceInputRef = useRef(null);

  const [chromeUploading, setChromeUploading] = useState('');
  const [chromeFeedback, setChromeFeedback] = useState(null);
  const reportHeaderInputRef = useRef(null);
  const reportFooterInputRef = useRef(null);

  const todayIso = getTodayIso();
  const [registerPreset, setRegisterPreset] = useState('TODAY');
  const [customStartDate, setCustomStartDate] = useState(todayIso);
  const [customEndDate, setCustomEndDate] = useState(todayIso);

  const registerRange = useMemo(() => {
    const now = new Date();
    if (registerPreset === 'TODAY') {
      return { start: todayIso, end: todayIso, label: `Today (${todayIso})` };
    }
    if (registerPreset === 'WEEK') {
      const startDt = new Date(now);
      startDt.setDate(startDt.getDate() - 6);
      const s = `${startDt.getFullYear()}-${String(startDt.getMonth() + 1).padStart(2, '0')}-${String(startDt.getDate()).padStart(2, '0')}`;
      return { start: s, end: todayIso, label: `Last 7 Days (${s} to ${todayIso})` };
    }
    if (registerPreset === 'MONTH') {
      const s = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
      return { start: s, end: todayIso, label: `This Month (${s} to ${todayIso})` };
    }
    if (registerPreset === 'CUSTOM') {
      const s = customStartDate || '0000-01-01';
      const e = customEndDate || '9999-12-31';
      return { start: s <= e ? s : e, end: s <= e ? e : s, label: `${s} to ${e}` };
    }
    return { start: '0000-01-01', end: '9999-12-31', label: 'All Dates' };
  }, [registerPreset, customStartDate, customEndDate, todayIso]);

  const cashRegisterData = useMemo(() => {
    const rows = [];
    let totalBilled = 0;
    let totalPaid = 0;
    let cashCollected = 0;
    let onlineCollected = 0;
    let outstandingDues = 0;
    let dueOrdersCount = 0;

    (orders || []).forEach((o) => {
      const st = (o?.orderStatus || '').toLowerCase();
      if (st === 'cancelled') return;

      const orderDate =
        (o?.createdAt ? String(o.createdAt).slice(0, 10) : '') ||
        (o?.slotDate ? String(o.slotDate).slice(0, 10) : '');

      if (orderDate && (orderDate < registerRange.start || orderDate > registerRange.end)) {
        return;
      }

      const billed = Number(o.totalAmount || 0);
      const paid =
        o.paidAmount !== null && o.paidAmount !== undefined
          ? Number(o.paidAmount)
          : o.paymentStatus === 'PAID'
          ? billed
          : 0;
      const due =
        o.remainingAmount !== null && o.remainingAmount !== undefined
          ? Number(o.remainingAmount)
          : Math.max(0, billed - paid);

      const mode = String(o.paymentMode || 'CASH').toUpperCase();
      totalBilled += billed;
      totalPaid += paid;
      if (mode === 'CASH') cashCollected += paid;
      else onlineCollected += paid;

      if (due > 0) {
        outstandingDues += due;
        dueOrdersCount += 1;
      }

      rows.push({
        orderId: o.orderId,
        date: orderDate || '-',
        patient: o.fullname || '-',
        mobile: o.mobile || '-',
        referringDoctor: o.referringDoctor || 'SELF',
        mode,
        paymentStatus: o.paymentStatus || 'PENDING',
        orderStatus: o.orderStatus || 'PENDING',
        billed,
        paid,
        due,
      });
    });

    return {
      rows,
      totalBilled,
      totalPaid,
      cashCollected,
      onlineCollected,
      outstandingDues,
      dueOrdersCount,
      dueRows: rows.filter((r) => r.due > 0),
    };
  }, [orders, registerRange]);

  const handleExportCashRegister = () => {
    const exportRows = cashRegisterData.rows.map((r) => ({
      'Order #': r.orderId,
      Date: r.date,
      Patient: r.patient,
      Mobile: r.mobile,
      'Referring Doctor': r.referringDoctor,
      'Payment Mode': r.mode,
      'Payment Status': r.paymentStatus,
      'Order Status': r.orderStatus,
      'Billed Amount (INR)': r.billed,
      'Paid Collected (INR)': r.paid,
      'Remaining Due (INR)': r.due,
    }));
    exportRows.push({
      'Order #': 'TOTAL',
      Date: registerRange.label,
      Patient: `${cashRegisterData.rows.length} Orders`,
      Mobile: '',
      'Referring Doctor': '',
      'Payment Mode': `Cash: ${cashRegisterData.cashCollected} | Online/UPI: ${cashRegisterData.onlineCollected}`,
      'Payment Status': '',
      'Order Status': '',
      'Billed Amount (INR)': cashRegisterData.totalBilled,
      'Paid Collected (INR)': cashRegisterData.totalPaid,
      'Remaining Due (INR)': cashRegisterData.outstandingDues,
    });

    const worksheet = XLSX.utils.json_to_sheet(exportRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Cash Register');
    XLSX.writeFile(workbook, `nationalslab_cash_register_${registerPreset.toLowerCase()}_${todayIso}.xlsx`);
  };

  const handleInvoiceTemplateFile = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      setTplFeedback({ type: 'error', msg: 'Please choose a PNG or JPG image for the letterhead template.' });
      return;
    }
    setTplUploading(true);
    setTplFeedback(null);
    try {
      const targetLabId = currentLab?.labId || 440287;
      const updated = await uploadLabInvoiceTemplate(targetLabId, file);
      if (onLabUpdated && updated) onLabUpdated(updated);
      if (onRefresh) onRefresh();
      setTplFeedback({ type: 'success', msg: 'Invoice letterhead template updated! All web & mobile invoices will use this header.' });
    } catch (err) {
      if (err?.isSessionExpired && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setTplFeedback({ type: 'error', msg: err?.message || 'Failed to upload invoice template' });
    } finally {
      setTplUploading(false);
      if (invoiceInputRef.current) invoiceInputRef.current.value = '';
    }
  };

  const handleRemoveInvoiceTemplate = async () => {
    if (!window.confirm('Remove the uploaded lab invoice letterhead template and revert to default header?')) return;
    setTplUploading(true);
    setTplFeedback(null);
    try {
      const targetLabId = currentLab?.labId || 440287;
      const updated = await updateLabInvoiceTemplate(targetLabId, '');
      if (onLabUpdated && updated) onLabUpdated(updated);
      if (onRefresh) onRefresh();
      setTplFeedback({ type: 'success', msg: 'Invoice letterhead template removed.' });
    } catch (err) {
      if (err?.isSessionExpired && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setTplFeedback({ type: 'error', msg: err?.message || 'Failed to remove invoice template' });
    } finally {
      setTplUploading(false);
    }
  };

  const handleReportChromeUpload = async (kind, e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type?.startsWith('image/');
    const isPdf = file.type === 'application/pdf' || file.name?.toLowerCase().endsWith('.pdf');
    if (!isImage && !isPdf) {
      setChromeFeedback({ type: 'error', msg: 'Please choose a PNG, JPG, WebP image or a 1-page PDF file.' });
      return;
    }
    setChromeUploading(kind);
    setChromeFeedback(null);
    try {
      const targetLabId = currentLab?.labId || 440287;
      const updated = await uploadLabReportChromeFile(targetLabId, kind, file);
      if (onLabUpdated && updated) onLabUpdated(updated);
      if (onRefresh) onRefresh();
      setChromeFeedback({
        type: 'success',
        msg: `Report ${kind === 'header' ? 'Header' : 'Footer'} updated! All modular reports will automatically include it.`,
      });
    } catch (err) {
      if (err?.isSessionExpired && onSessionExpired) {
        onSessionExpired();
        return;
      }
      setChromeFeedback({ type: 'error', msg: err?.message || `Failed to upload report ${kind}` });
    } finally {
      setChromeUploading('');
      if (kind === 'header' && reportHeaderInputRef.current) reportHeaderInputRef.current.value = '';
      if (kind === 'footer' && reportFooterInputRef.current) reportFooterInputRef.current.value = '';
    }
  };

  const handleRemoveReportChrome = async (kind) => {
    if (!window.confirm(`Remove the uploaded Report ${kind === 'header' ? 'Header' : 'Footer'}?`)) return;
    setChromeUploading(kind);
    setChromeFeedback(null);
    try {
      const targetLabId = currentLab?.labId || 440287;
      const payload = kind === 'footer' ? { reportFooterUrl: '' } : { reportHeaderUrl: '' };
      const updated = await updateLabReportChrome(targetLabId, payload);
      if (onLabUpdated && updated) onLabUpdated(updated);
      if (onRefresh) onRefresh();
      setChromeFeedback({ type: 'success', msg: `Report ${kind === 'header' ? 'Header' : 'Footer'} removed.` });
    } catch (err) {
      setChromeFeedback({ type: 'error', msg: err?.message || `Failed to remove report ${kind}` });
    } finally {
      setChromeUploading('');
    }
  };
  // Compute metrics
  let pendingCount = 0;
  let inProgressCount = 0;
  let completedCount = 0;
  let totalRevenue = 0;

  orders.forEach((o) => {
    const s = (o.orderStatus || '').toLowerCase();
    if (s === 'pending') pendingCount++;
    else if (s === 'booked' || s === 'en-route' || s === 'arrived' || s === 'sample collected' || s === 'received' || s === 'sample received') inProgressCount++;
    else if (s === 'completed' || s === 'reports ready') completedCount++;

    if (o.paymentStatus === 'PAID' || s === 'completed' || s === 'reports ready') {
      totalRevenue += Number(o.totalAmount || 0);
    }
  });

  const recentOrders = orders.slice(0, 6);

  const getStatusClass = (status) => {
    const s = (status || '').toLowerCase().replace(/[^a-z]/g, '');
    return `status-${s || 'pending'}`;
  };

  return (
    <div className="admin-dashboard-tab">
      {/* Metrics Row */}
      <div className="admin-stats-grid">
        <div className="admin-stat-card">
          <div className="stat-card-info">
            <h4>Total Bookings</h4>
            <div className="stat-number">{orders.length}</div>
            <div className="stat-desc">All-time diagnostic requests</div>
          </div>
          <div className="stat-card-icon stat-icon-blue">📋</div>
        </div>

        <div className="admin-stat-card">
          <div className="stat-card-info">
            <h4>Action Required</h4>
            <div className="stat-number" style={{ color: '#d97706' }}>{pendingCount}</div>
            <div className="stat-desc">New orders pending assignment</div>
          </div>
          <div className="stat-card-icon stat-icon-amber">⏳</div>
        </div>

        <div className="admin-stat-card">
          <div className="stat-card-info">
            <h4>In Field / Scheduled</h4>
            <div className="stat-number" style={{ color: '#0284c7' }}>{inProgressCount}</div>
            <div className="stat-desc">Booked or technician en-route</div>
          </div>
          <div className="stat-card-icon stat-icon-teal">🛵</div>
        </div>

        <div className="admin-stat-card">
          <div className="stat-card-info">
            <h4>Completed & Ready</h4>
            <div className="stat-number" style={{ color: '#059669' }}>{completedCount}</div>
            <div className="stat-desc">Samples collected & reports issued</div>
          </div>
          <div className="stat-card-icon stat-icon-emerald">✅</div>
        </div>

        <div className="admin-stat-card">
          <div className="stat-card-info">
            <h4>Realized Revenue</h4>
            <div className="stat-number" style={{ color: '#7c3aed' }}>₹{totalRevenue.toLocaleString('en-IN')}</div>
            <div className="stat-desc">From completed & paid collections</div>
          </div>
          <div className="stat-card-icon stat-icon-purple">💰</div>
        </div>

        <div className="admin-stat-card">
          <div className="stat-card-info">
            <h4>Active Tests</h4>
            <div className="stat-number">{tests.length}</div>
            <div className="stat-desc">Diagnostic test catalog offerings</div>
          </div>
          <div className="stat-card-icon stat-icon-blue">🔬</div>
        </div>
      </div>

      {/* Lab Overview Banner */}
      <div className="admin-panel-card" style={{ marginBottom: '1.5rem', background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)', color: 'white' }}>
        <div style={{ padding: '1.5rem', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <span style={{ fontSize: '0.75rem', color: '#38bdf8', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '0.5px' }}>
              OPERATING DIAGNOSTIC LABORATORY
            </span>
            <h2 style={{ margin: '4px 0 6px', fontSize: '1.5rem', color: '#ffffff' }}>
              {currentLab?.labName || 'NationalsLab (Bhainsa)'}
            </h2>
            <div style={{ display: 'flex', gap: '1.25rem', fontSize: '0.88rem', color: '#94a3b8', flexWrap: 'wrap' }}>
              <span>🆔 Lab ID: <strong style={{ color: '#f8fafc' }}>{currentLab?.labId || 440287}</strong></span>
              <span>📞 Phone: <strong style={{ color: '#f8fafc' }}>{currentLab?.labContactNumber || '9701636477'}</strong></span>
              <span>📍 Coverage: <strong style={{ color: '#38bdf8' }}>{labLocations.map(l => l.postalCode).filter(Boolean).join(', ') || '504102 (Bhainsa)'}</strong></span>
              <span>🛡️ Status: <strong style={{ color: '#10b981' }}>Active / Ready</strong></span>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.75rem' }}>
            <button
              className="btn-admin-action"
              style={{ background: '#0891b2', color: 'white' }}
              onClick={() => onNavigateTab('orders')}
            >
              📋 Open Orders
            </button>
            <button
              className="btn-admin-action"
              style={{ background: 'rgba(255,255,255,0.1)', color: 'white', border: '1px solid rgba(255,255,255,0.2)' }}
              onClick={() => onNavigateTab('tests')}
            >
              🔬 Manage Tests
            </button>
          </div>
        </div>
      </div>

      {/* Lab Invoice Letterhead Template Card */}
      <div className="admin-panel-card" style={{ marginBottom: '1.5rem' }}>
        <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3>🧾 Lab Invoice Letterhead Template</h3>
            <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Upload your A4 lab letterhead image (PNG/JPG). Used on customer &amp; admin PDF invoices across website and mobile apps.
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.6rem', alignItems: 'center' }}>
            <input
              ref={invoiceInputRef}
              type="file"
              accept="image/*"
              style={{ display: 'none' }}
              onChange={handleInvoiceTemplateFile}
            />
            <button
              type="button"
              className="btn-admin-action"
              disabled={tplUploading}
              style={{ background: '#0ea5e9', color: '#fff', fontWeight: 700 }}
              onClick={() => invoiceInputRef.current?.click()}
            >
              {tplUploading
                ? '⏳ Uploading...'
                : (currentLab?.invoiceTemplate ? '🔄 Replace Template' : '📤 Upload Invoice Template')}
            </button>
            {currentLab?.invoiceTemplate && (
              <button
                type="button"
                className="btn-admin-action"
                disabled={tplUploading}
                style={{ background: '#fee2e2', color: '#b91c1c', border: '1px solid #fecaca', fontWeight: 600 }}
                onClick={handleRemoveInvoiceTemplate}
              >
                🗑 Remove
              </button>
            )}
          </div>
        </div>
        <div style={{ padding: '1rem 1.25rem' }}>
          {tplFeedback && (
            <div style={{
              marginBottom: '0.75rem',
              padding: '0.6rem 0.9rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: tplFeedback.type === 'success' ? '#dcfce7' : '#fee2e2',
              color: tplFeedback.type === 'success' ? '#166534' : '#991b1b',
              border: `1px solid ${tplFeedback.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
            }}>
              {tplFeedback.msg}
            </div>
          )}

          {currentLab?.invoiceTemplate ? (
            <div style={{ display: 'flex', gap: '1.25rem', alignItems: 'center', flexWrap: 'wrap' }}>
              <a
                href={currentLab.invoiceTemplate}
                target="_blank"
                rel="noopener noreferrer"
                title="Open full size letterhead"
                style={{ display: 'inline-block', border: '1px solid #cbd5e1', borderRadius: '8px', overflow: 'hidden', background: '#f8fafc', padding: '4px' }}
              >
                <img
                  src={currentLab.invoiceTemplate}
                  alt="Lab Invoice Template Preview"
                  style={{ width: '130px', height: '180px', objectFit: 'contain', display: 'block' }}
                />
              </a>
              <div style={{ flex: 1, minWidth: '220px' }}>
                <div style={{ fontWeight: 700, color: '#0f172a', marginBottom: '4px' }}>✅ Custom Invoice Letterhead Active</div>
                <p style={{ margin: '0 0 6px', fontSize: '0.84rem', color: '#475569' }}>
                  Invoices downloaded from Web Admin, Customer Website, and Mobile Apps are stamped over this A4 letterhead with a 55mm top header margin.
                </p>
                <a
                  href={currentLab.invoiceTemplate}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ fontSize: '0.82rem', color: '#0284c7', fontWeight: 600 }}
                >
                  ↗ View Full Letterhead Image
                </a>
              </div>
            </div>
          ) : (
            <div style={{ padding: '0.9rem', borderRadius: '8px', background: '#f8fafc', border: '1px dashed #cbd5e1', color: '#64748b', fontSize: '0.86rem' }}>
              No custom invoice letterhead uploaded yet. Currently using standard NationalsLab text header on PDF invoices.
            </div>
          )}
        </div>
      </div>

      {/* Modular Lab Report Header & Footer Card (Upload Once for Header + Middle + Footer Mode) */}
      <div className="admin-panel-card" style={{ marginBottom: '1.5rem' }}>
        <div className="panel-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3>📄 Modular Report Header &amp; Footer (For Header + Middle + Footer Mode)</h3>
            <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Upload once per lab — reused automatically on every test configured with <strong>Header + Middle + Footer</strong> mode.
            </span>
          </div>
          <span style={{ fontSize: '0.76rem', fontWeight: 700, background: '#e0f2fe', color: '#0369a1', padding: '4px 10px', borderRadius: '999px' }}>
            A4 Safe Sizes: Header 210×40 mm (2480×472 px) • Footer 210×22 mm (2480×260 px)
          </span>
        </div>
        <div style={{ padding: '1rem 1.25rem' }}>
          {chromeFeedback && (
            <div style={{
              marginBottom: '0.75rem',
              padding: '0.6rem 0.9rem',
              borderRadius: '8px',
              fontSize: '0.85rem',
              fontWeight: 600,
              background: chromeFeedback.type === 'success' ? '#dcfce7' : '#fee2e2',
              color: chromeFeedback.type === 'success' ? '#166534' : '#991b1b',
              border: `1px solid ${chromeFeedback.type === 'success' ? '#bbf7d0' : '#fecaca'}`,
            }}>
              {chromeFeedback.msg}
            </div>
          )}

          <input
            ref={reportHeaderInputRef}
            type="file"
            accept="image/*,application/pdf"
            style={{ display: 'none' }}
            onChange={(e) => handleReportChromeUpload('header', e)}
          />
          <input
            ref={reportFooterInputRef}
            type="file"
            accept="image/*,application/pdf"
            style={{ display: 'none' }}
            onChange={(e) => handleReportChromeUpload('footer', e)}
          />

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))', gap: '1rem' }}>
            {/* Header Box */}
            <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
                <div>
                  <strong style={{ color: '#0f172a', fontSize: '0.9rem' }}>1. Report Header Banner</strong>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Ideal: <strong>210 × 40 mm</strong> (2480 × 472 px @ 300 DPI)
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn-admin-action"
                    disabled={!!chromeUploading}
                    style={{ background: '#0ea5e9', color: '#fff', padding: '6px 10px', fontSize: '0.78rem', fontWeight: 700 }}
                    onClick={() => reportHeaderInputRef.current?.click()}
                  >
                    {chromeUploading === 'header' ? '⏳…' : currentLab?.reportHeaderUrl ? '🔄 Replace' : '📤 Upload Header'}
                  </button>
                  {currentLab?.reportHeaderUrl && (
                    <button
                      type="button"
                      className="btn-table-action btn-delete"
                      disabled={!!chromeUploading}
                      onClick={() => handleRemoveReportChrome('header')}
                    >
                      🗑
                    </button>
                  )}
                </div>
              </div>
              {currentLab?.reportHeaderUrl ? (
                <a href={currentLab.reportHeaderUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginTop: '8px' }}>
                  {currentLab.reportHeaderUrl.toLowerCase().endsWith('.pdf') ? (
                    <span style={{ fontSize: '0.82rem', color: '#0284c7', fontWeight: 700 }}>📄 View Uploaded Header PDF ↗</span>
                  ) : (
                    <img
                      src={currentLab.reportHeaderUrl}
                      alt="Lab Report Header"
                      style={{ width: '100%', maxHeight: '95px', objectFit: 'contain', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff' }}
                    />
                  )}
                </a>
              ) : (
                <div style={{ marginTop: '8px', padding: '0.65rem', borderRadius: '6px', border: '1px dashed #cbd5e1', fontSize: '0.78rem', color: '#94a3b8' }}>
                  No report header uploaded yet (PNG/JPG/PDF).
                </div>
              )}
            </div>

            {/* Footer Box */}
            <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '10px', padding: '0.9rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px', gap: '8px' }}>
                <div>
                  <strong style={{ color: '#0f172a', fontSize: '0.9rem' }}>2. Report Footer Banner</strong>
                  <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    Ideal: <strong>210 × 22 mm</strong> (2480 × 260 px; 2480 × 330 px w/ signature)
                  </div>
                </div>
                <div style={{ display: 'flex', gap: '6px' }}>
                  <button
                    type="button"
                    className="btn-admin-action"
                    disabled={!!chromeUploading}
                    style={{ background: '#0ea5e9', color: '#fff', padding: '6px 10px', fontSize: '0.78rem', fontWeight: 700 }}
                    onClick={() => reportFooterInputRef.current?.click()}
                  >
                    {chromeUploading === 'footer' ? '⏳…' : currentLab?.reportFooterUrl ? '🔄 Replace' : '📤 Upload Footer'}
                  </button>
                  {currentLab?.reportFooterUrl && (
                    <button
                      type="button"
                      className="btn-table-action btn-delete"
                      disabled={!!chromeUploading}
                      onClick={() => handleRemoveReportChrome('footer')}
                    >
                      🗑
                    </button>
                  )}
                </div>
              </div>
              {currentLab?.reportFooterUrl ? (
                <a href={currentLab.reportFooterUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', marginTop: '8px' }}>
                  {currentLab.reportFooterUrl.toLowerCase().endsWith('.pdf') ? (
                    <span style={{ fontSize: '0.82rem', color: '#0284c7', fontWeight: 700 }}>📄 View Uploaded Footer PDF ↗</span>
                  ) : (
                    <img
                      src={currentLab.reportFooterUrl}
                      alt="Lab Report Footer"
                      style={{ width: '100%', maxHeight: '75px', objectFit: 'contain', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff' }}
                    />
                  )}
                </a>
              ) : (
                <div style={{ marginTop: '8px', padding: '0.65rem', borderRadius: '6px', border: '1px dashed #cbd5e1', fontSize: '0.78rem', color: '#94a3b8' }}>
                  No report footer uploaded yet (PNG/JPG/PDF).
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Daily Collection & Pending-Dues Cash Register */}
      <div className="admin-panel-card" style={{ marginBottom: '1.5rem' }}>
        <div className="panel-card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
          <div>
            <h3>💵 Daily Collection &amp; Pending-Dues Cash Register</h3>
            <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Excludes cancelled bookings • Showing <strong>{registerRange.label}</strong> ({cashRegisterData.rows.length} orders)
            </span>
          </div>
          <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
            {[
              { id: 'TODAY', label: 'Today' },
              { id: 'WEEK', label: 'Last 7 Days' },
              { id: 'MONTH', label: 'This Month' },
              { id: 'ALL', label: 'All Time' },
              { id: 'CUSTOM', label: 'Custom Range' },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                className="btn-table-action"
                onClick={() => setRegisterPreset(p.id)}
                style={{
                  padding: '6px 11px',
                  fontWeight: 700,
                  background: registerPreset === p.id ? '#0f172a' : '#f1f5f9',
                  color: registerPreset === p.id ? '#ffffff' : '#334155',
                  borderColor: registerPreset === p.id ? '#0f172a' : '#cbd5e1',
                }}
              >
                {p.label}
              </button>
            ))}
            {registerPreset === 'CUSTOM' && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <input
                  type="date"
                  className="admin-form-input"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  style={{ width: '142px', padding: '5px 8px', fontSize: '0.8rem' }}
                />
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>to</span>
                <input
                  type="date"
                  className="admin-form-input"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  style={{ width: '142px', padding: '5px 8px', fontSize: '0.8rem' }}
                />
              </div>
            )}
            <button
              type="button"
              className="btn-admin-action"
              style={{ background: '#059669', color: '#fff', fontWeight: 700 }}
              onClick={handleExportCashRegister}
              disabled={cashRegisterData.rows.length === 0}
            >
              ⬇ Export Register (.xlsx)
            </button>
          </div>
        </div>

        <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(175px, 1fr))', gap: '0.85rem' }}>
            <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Total Billed</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#0f172a', marginTop: '4px' }}>
                ₹{cashRegisterData.totalBilled.toLocaleString('en-IN')}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{cashRegisterData.rows.length} active bookings</div>
            </div>

            <div style={{ background: '#ecfdf5', border: '1px solid #a7f3d0', borderRadius: '10px', padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#065f46', textTransform: 'uppercase' }}>Cash Collected</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#059669', marginTop: '4px' }}>
                ₹{cashRegisterData.cashCollected.toLocaleString('en-IN')}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#047857' }}>Desk &amp; Field Cash</div>
            </div>

            <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#1e40af', textTransform: 'uppercase' }}>Online / UPI Collected</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#2563eb', marginTop: '4px' }}>
                ₹{cashRegisterData.onlineCollected.toLocaleString('en-IN')}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#1d4ed8' }}>Digital &amp; UPI receipts</div>
            </div>

            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', borderRadius: '10px', padding: '0.85rem 1rem' }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#991b1b', textTransform: 'uppercase' }}>Outstanding Dues</div>
              <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#dc2626', marginTop: '4px' }}>
                ₹{cashRegisterData.outstandingDues.toLocaleString('en-IN')}
              </div>
              <div style={{ fontSize: '0.75rem', color: '#b91c1c' }}>
                {cashRegisterData.dueOrdersCount} pending / partial orders
              </div>
            </div>
          </div>

          {cashRegisterData.dueRows.length > 0 && (
            <div style={{ border: '1px solid #fee2e2', borderRadius: '10px', overflow: 'hidden' }}>
              <div style={{ background: '#fff1f2', padding: '0.6rem 1rem', fontSize: '0.82rem', fontWeight: 700, color: '#991b1b', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>⚠️ Unpaid / Partial Balance Orders in Selected Period ({cashRegisterData.dueRows.length})</span>
                <button
                  type="button"
                  className="btn-table-action"
                  style={{ background: '#fff', color: '#991b1b', borderColor: '#fecaca', fontSize: '0.74rem' }}
                  onClick={() => onNavigateTab('orders')}
                >
                  Collect Dues in Orders →
                </button>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Order #</th>
                      <th>Date</th>
                      <th>Patient</th>
                      <th>Billed</th>
                      <th>Paid</th>
                      <th>Remaining Due</th>
                    </tr>
                  </thead>
                  <tbody>
                    {cashRegisterData.dueRows.slice(0, 8).map((r) => (
                      <tr key={r.orderId}>
                        <td><strong style={{ color: '#0891b2' }}>#{r.orderId}</strong></td>
                        <td>{r.date}</td>
                        <td>{r.patient} <small style={{ color: '#64748b' }}>({r.mobile})</small></td>
                        <td>₹{r.billed}</td>
                        <td style={{ color: '#16a34a', fontWeight: 600 }}>₹{r.paid}</td>
                        <td style={{ color: '#dc2626', fontWeight: 700 }}>₹{r.due}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Live Recent Orders Panel */}
      <div className="admin-panel-card">
        <div className="panel-card-header">
          <h3>
            <span>⚡ Recent Incoming Orders</span>
            <span style={{ fontSize: '0.8rem', fontWeight: 600, color: '#64748b' }}>
              (Live Telemetry)
            </span>
          </h3>
          <button
            className="btn-admin-action btn-secondary-action"
            onClick={() => onNavigateTab('orders')}
          >
            View All ({orders.length}) →
          </button>
        </div>

        {recentOrders.length === 0 ? (
          <div className="admin-empty-state">
            <span className="empty-state-icon">📭</span>
            <h4>No orders recorded yet</h4>
            <p>Customer orders booked via the web or mobile app will appear here in real time.</p>
          </div>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Order #</th>
                  <th>Patient</th>
                  <th>Collection Date / Time</th>
                  <th>Status</th>
                  <th>Tests</th>
                  <th>Amount</th>
                  <th>Assigned Agent</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {recentOrders.map((ord) => (
                  <tr key={ord.orderId}>
                    <td>
                      <strong style={{ color: '#0891b2' }}>#{ord.orderId}</strong>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>{ord.fullname}</div>
                      <small style={{ color: '#64748b' }}>{ord.mobile}</small>
                    </td>
                    <td>
                      <div>{ord.slotDate || 'Today'}</div>
                      <small style={{ color: '#64748b' }}>{ord.slotTime || 'Scheduled'}</small>
                    </td>
                    <td>
                      <span className={`status-pill ${getStatusClass(ord.orderStatus)}`}>
                        {ord.orderStatus || 'PENDING'}
                      </span>
                    </td>
                    <td>
                      <span>{ord.items?.length || 1} test(s)</span>
                    </td>
                    <td>
                      <strong>₹{ord.totalAmount || 0}</strong>
                    </td>
                    <td>
                      {ord.agentName ? (
                        <span style={{ color: '#059669', fontWeight: 600 }}>🛵 {ord.agentName}</span>
                      ) : (
                        <span style={{ color: '#d97706', fontSize: '0.8rem' }}>⚠️ Unassigned</span>
                      )}
                    </td>
                    <td>
                      <button
                        className="btn-table-action btn-view"
                        onClick={() => onNavigateTab('orders')}
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

export default AdminDashboardTab;
