import React, { useState, useEffect, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  getOrdersByLab,
  getTestsByLab,
  getAgentsByLab,
  getLabLocationsByLabId,
  getAdminSlots,
  getLabById,
  getLabBySlug,
  getLabsWithToken,
  downloadOrderInvoice,
  shareOrderPdfOnWhatsApp,
  isJwtExpired,
  LAB_ID,
} from '../services/api';
import AdminLogin from './AdminLogin';
import AdminDashboardTab from './AdminDashboardTab';
import AdminOrdersTab from './AdminOrdersTab';
import AdminBookTestTab from './AdminBookTestTab';
import AdminTestsTab from './AdminTestsTab';
import AdminSlotsTab from './AdminSlotsTab';
import AdminAgentsTab from './AdminAgentsTab';
import AdminLocationsTab from './AdminLocationsTab';
import AdminBannersTab from './AdminBannersTab';
import './admin.css';

const AdminPage = () => {
  const navigate = useNavigate();
  const { labSlug } = useParams();

  // Authentication State with automatic upgrade of legacy/malformed tokens
  const [adminToken, setAdminToken] = useState(() => {
    const saved = localStorage.getItem('adminToken');
    if (saved && isJwtExpired(saved)) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
      return null;
    }
    return saved || null;
  });

  const [adminUser, setAdminUser] = useState(() => {
    try {
      const saved = localStorage.getItem('adminUser');
      return saved ? JSON.parse(saved) : null;
    } catch (_) {
      return null;
    }
  });

  // Global listener to log out cleanly if any API detects an expired or invalid admin JWT
  useEffect(() => {
    const handleExpired = () => {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
      setAdminToken(null);
      setAdminUser(null);
    };
    window.addEventListener('admin-session-expired', handleExpired);
    return () => window.removeEventListener('admin-session-expired', handleExpired);
  }, []);

  const [activeTab, setActiveTab] = useState('dashboard');
  const [editingOrderForDesk, setEditingOrderForDesk] = useState(null);
  const [bookingSuccessPopup, setBookingSuccessPopup] = useState(null);
  const [currentLab, setCurrentLab] = useState(null);
  const [labLoading, setLabLoading] = useState(true);
  const [labLookupError, setLabLookupError] = useState('');
  const [orders, setOrders] = useState([]);
  const [tests, setTests] = useState([]);
  const [agents, setAgents] = useState([]);
  const [labLocations, setLabLocations] = useState([]);
  const [slots, setSlots] = useState([]);
  const [loadingInitial, setLoadingInitial] = useState(false);

  // New incoming orders alert banner
  const [newOrderAlert, setNewOrderAlert] = useState(null);
  const prevOrdersCountRef = useRef(0);

  const labId = currentLab?.labId || (!labSlug ? LAB_ID : null);

  // Load Lab Profile dynamically from URL /:labSlug/admin or default LAB_ID on /admin
  useEffect(() => {
    let cancelled = false;
    const fetchLabInfo = async () => {
      setLabLoading(true);
      setLabLookupError('');
      try {
        const labData = labSlug ? await getLabBySlug(labSlug) : await getLabById(LAB_ID);
        if (cancelled) return;
        if (labData && labData.labId) {
          setCurrentLab(labData);
          document.title = `${labData.labName || 'Lab'} — Admin Portal`;
        } else {
          setCurrentLab(null);
          if (labSlug) setLabLookupError(`No diagnostic lab found for "${labSlug}".`);
        }
      } catch (err) {
        if (cancelled) return;
        console.warn('Could not fetch lab info:', err);
        setCurrentLab(null);
        if (labSlug) {
          setLabLookupError(`Diagnostic lab "${labSlug}" was not found or is unavailable.`);
        }
      } finally {
        if (!cancelled) setLabLoading(false);
      }
    };
    fetchLabInfo();
    return () => {
      cancelled = true;
    };
  }, [labSlug]);

  // Verify existing admin session has access to resolved labId when visiting /:labSlug/admin
  useEffect(() => {
    if (!adminToken || !currentLab?.labId) return;
    let cancelled = false;
    const verifyAccess = async () => {
      try {
        const mappedLabs = await getLabsWithToken(adminToken);
        if (cancelled) return;
        if (Array.isArray(mappedLabs) && mappedLabs.length > 0) {
          const allowed = mappedLabs.some((l) => Number(l.labId) === Number(currentLab.labId));
          if (!allowed) {
            localStorage.removeItem('adminToken');
            localStorage.removeItem('adminUser');
            setAdminToken(null);
            setAdminUser(null);
          }
        }
      } catch (_) {}
    };
    verifyAccess();
    return () => {
      cancelled = true;
    };
  }, [adminToken, currentLab?.labId]);

  // Fetch all lab data
  const refreshAllData = async () => {
    if (!adminToken || !labId) return;
    try {
      const [ordersRes, testsRes, agentsRes, locsRes, slotsRes] = await Promise.allSettled([
        getOrdersByLab(labId),
        getTestsByLab(labId),
        getAgentsByLab(labId),
        getLabLocationsByLabId(labId),
        getAdminSlots(labId),
      ]);

      if (ordersRes.status === 'fulfilled' && Array.isArray(ordersRes.value)) {
        const nextOrders = ordersRes.value;
        // Check for new incoming orders
        if (prevOrdersCountRef.current > 0 && nextOrders.length > prevOrdersCountRef.current) {
          const newest = nextOrders[0];
          setNewOrderAlert(`⚡ New booking received from ${newest.fullname || 'Patient'} (Order #${newest.orderId})`);
          setTimeout(() => setNewOrderAlert(null), 6000);
        }
        prevOrdersCountRef.current = nextOrders.length;
        setOrders(nextOrders);
      }

      if (testsRes.status === 'fulfilled' && Array.isArray(testsRes.value)) {
        setTests(testsRes.value);
      }

      if (agentsRes.status === 'fulfilled' && Array.isArray(agentsRes.value)) {
        setAgents(agentsRes.value);
      }

      if (locsRes.status === 'fulfilled' && Array.isArray(locsRes.value)) {
        setLabLocations(locsRes.value);
      }

      if (slotsRes.status === 'fulfilled' && Array.isArray(slotsRes.value)) {
        setSlots(slotsRes.value);
      }
    } catch (e) {
      console.warn('Refresh error:', e);
    }
  };

  // Initial load
  useEffect(() => {
    if (adminToken && labId && !labLoading) {
      setLoadingInitial(true);
      refreshAllData().finally(() => setLoadingInitial(false));
    }
  }, [adminToken, labId, labLoading]);

  // Real-time polling every 8 seconds
  useEffect(() => {
    if (!adminToken || !labId || labLoading) return;
    const interval = setInterval(() => {
      refreshAllData();
    }, 8000);
    return () => clearInterval(interval);
  }, [adminToken, labId, labLoading]);

  const handleLoginSuccess = (admin, token) => {
    setAdminUser(admin);
    setAdminToken(token);
  };

  const handleLogout = () => {
    localStorage.removeItem('adminToken');
    localStorage.removeItem('adminUser');
    setAdminUser(null);
    setAdminToken(null);
  };

  if (labLoading) {
    return (
      <div className="admin-login-wrapper">
        <div className="admin-login-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <div style={{ fontSize: '2rem', marginBottom: '0.75rem' }}>🔬</div>
          <h3 style={{ margin: '0 0 6px', color: '#0f172a' }}>Loading Lab Portal…</h3>
          <p style={{ margin: 0, color: '#64748b', fontSize: '0.88rem' }}>
            Fetching branding and configuration for {labSlug || 'NationalsLab'}…
          </p>
        </div>
      </div>
    );
  }

  if (labLookupError) {
    return (
      <div className="admin-login-wrapper">
        <div className="admin-login-card" style={{ textAlign: 'center', padding: '2.5rem' }}>
          <div style={{ fontSize: '2.4rem', marginBottom: '0.75rem' }}>🏥</div>
          <h2 style={{ margin: '0 0 8px', color: '#0f172a' }}>Lab Admin Portal Not Found</h2>
          <p style={{ margin: '0 0 1.5rem', color: '#64748b', fontSize: '0.9rem' }}>
            {labLookupError}
          </p>
          <div style={{ display: 'flex', gap: '0.75rem', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button
              type="button"
              className="btn-admin-action btn-primary-action"
              onClick={() => navigate('/nationalslab/admin')}
            >
              Go to NationalsLab Admin
            </button>
            <button
              type="button"
              className="btn-admin-action btn-secondary-action"
              onClick={() => navigate('/admin')}
            >
              Open Super Admin (/admin)
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!adminToken || !adminUser) {
    return (
      <AdminLogin
        onLoginSuccess={handleLoginSuccess}
        labInfo={currentLab}
        isSlugRoute={Boolean(labSlug && labSlug.toLowerCase() !== 'nationalslab')}
      />
    );
  }

  // Count pending orders
  const pendingOrdersCount = orders.filter(
    (o) => (o.orderStatus || '').toLowerCase() === 'pending'
  ).length;

  const brandName = currentLab?.labName || 'NationalsLab';
  const brandLogo = currentLab?.logoUrl || '/nationals_2.png';

  return (
    <div className="admin-layout">
      {/* ─── Sidebar Navigation ───────────────────────────────────────────── */}
      <aside className="admin-sidebar">
        <div className="admin-sidebar-header">
          <img
            src={brandLogo}
            alt={brandName}
            className="admin-sidebar-logo"
            style={{ background: '#fff', padding: '2px', objectFit: 'contain' }}
            onError={(e) => { e.currentTarget.src = '/nationals_2.png'; }}
          />
          <div className="admin-sidebar-title">
            <strong title={brandName}>{brandName}</strong>
            <span>Admin Center</span>
          </div>
        </div>

        {/* Operating Lab Badge */}
        <div className="sidebar-lab-pill">
          <div className="sidebar-lab-info">
            <span className="sidebar-lab-label">Current Lab</span>
            <span className="sidebar-lab-name">{brandName}</span>
          </div>
          <span style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 800 }}>ID:{labId}</span>
        </div>

        {/* Navigation Tabs */}
        <nav className="sidebar-nav">
          <button
            className={`sidebar-nav-item ${activeTab === 'dashboard' ? 'active' : ''}`}
            onClick={() => setActiveTab('dashboard')}
          >
            <span className="sidebar-nav-icon">📊</span>
            <span>Dashboard Overview</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'orders' ? 'active' : ''}`}
            onClick={() => setActiveTab('orders')}
          >
            <span className="sidebar-nav-icon">📋</span>
            <span>Orders Management</span>
            {pendingOrdersCount > 0 && (
              <span className="sidebar-badge">{pendingOrdersCount}</span>
            )}
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'book-test' ? 'active' : ''}`}
            onClick={() => setActiveTab('book-test')}
          >
            <span className="sidebar-nav-icon">🩺</span>
            <span>Book Test (Front Desk)</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'tests' ? 'active' : ''}`}
            onClick={() => setActiveTab('tests')}
          >
            <span className="sidebar-nav-icon">🔬</span>
            <span>Diagnostic Catalog</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'slots' ? 'active' : ''}`}
            onClick={() => setActiveTab('slots')}
          >
            <span className="sidebar-nav-icon">🗓️</span>
            <span>Time Slots</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'agents' ? 'active' : ''}`}
            onClick={() => setActiveTab('agents')}
          >
            <span className="sidebar-nav-icon">🛵</span>
            <span>Phlebotomists</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'locations' ? 'active' : ''}`}
            onClick={() => setActiveTab('locations')}
          >
            <span className="sidebar-nav-icon">📍</span>
            <span>Coverage Pincodes</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'banners' ? 'active' : ''}`}
            onClick={() => setActiveTab('banners')}
          >
            <span className="sidebar-nav-icon">🖼️</span>
            <span>Promo Banners</span>
          </button>
        </nav>

        {/* User Profile & Logout */}
        <div className="admin-sidebar-footer">
          <div className="admin-user-info">
            <div className="admin-user-avatar">
              {(adminUser.adminName || 'A').charAt(0).toUpperCase()}
            </div>
            <div className="admin-user-details">
              <span className="admin-user-name">
                {adminUser.adminName?.split(' ')[0] || 'Manager'}
              </span>
              <span className="admin-user-role">Lab Administrator</span>
            </div>
          </div>
          <button
            className="admin-logout-btn"
            onClick={handleLogout}
            title="Sign Out of Admin Portal"
          >
            🚪
          </button>
        </div>
      </aside>

      {/* ─── Main Content Workspace ───────────────────────────────────────── */}
      <main className="admin-main">
        {/* Topbar */}
        <header className="admin-topbar">
          <div className="admin-topbar-title">
            <h2>
              {activeTab === 'dashboard' && 'Dashboard Overview'}
              {activeTab === 'orders' && 'Patient Orders & Sample Collections'}
              {activeTab === 'book-test' && 'Patient Registration & Direct Test Booking'}
              {activeTab === 'tests' && 'Diagnostic Tests & Pricing Catalog'}
              {activeTab === 'slots' && 'Daily Appointment Time Slots'}
              {activeTab === 'agents' && 'Phlebotomist Field Personnel'}
              {activeTab === 'locations' && 'Serviced Coverage Areas & Pincodes'}
              {activeTab === 'banners' && 'Promotional Banners'}
            </h2>
          </div>

          <div className="admin-topbar-actions">
            <div className="topbar-live-badge">
              <span className="topbar-live-dot"></span>
              <span>LIVE TELEMETRY</span>
            </div>

            <button
              className="topbar-site-link"
              onClick={() => navigate('/')}
              style={{ background: 'transparent', border: 'none', cursor: 'pointer' }}
            >
              🌐 View Customer Site ↗
            </button>
          </div>
        </header>

        {/* Real-time Order Alert Toast */}
        {newOrderAlert && (
          <div
            style={{
              background: '#047857',
              color: 'white',
              padding: '12px 24px',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              fontWeight: 600,
              fontSize: '0.92rem',
              boxShadow: '0 4px 12px rgba(4, 120, 87, 0.3)',
            }}
          >
            <span>{newOrderAlert}</span>
            <button
              onClick={() => { setActiveTab('orders'); setNewOrderAlert(null); }}
              style={{ background: '#ffffff', color: '#047857', border: 'none', borderRadius: '4px', padding: '4px 10px', fontWeight: 700, cursor: 'pointer', fontSize: '0.82rem' }}
            >
              View Order →
            </button>
          </div>
        )}

        {/* Content Tabs */}
        <div className="admin-content">
          {activeTab === 'dashboard' && (
            <AdminDashboardTab
              orders={orders}
              tests={tests}
              agents={agents}
              labLocations={labLocations}
              currentLab={currentLab}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onLabUpdated={(updatedLab) => {
                if (updatedLab) setCurrentLab(updatedLab);
              }}
              onRefresh={refreshAllData}
              onSessionExpired={() => {
                localStorage.removeItem('adminToken');
                localStorage.removeItem('adminUser');
                setAdminToken(null);
                setAdminUser(null);
              }}
            />
          )}

          {activeTab === 'orders' && (
            <AdminOrdersTab
              orders={orders}
              agents={agents}
              tests={tests}
              slots={slots}
              currentLab={currentLab}
              onRefresh={refreshAllData}
              onNavigateTab={(tab) => setActiveTab(tab)}
              onEditOrderInDesk={(ord) => {
                setEditingOrderForDesk(ord);
                setActiveTab('book-test');
              }}
            />
          )}

          {activeTab === 'book-test' && (
            <AdminBookTestTab
              tests={tests}
              agents={agents}
              orders={orders}
              currentLab={currentLab}
              initialOrder={editingOrderForDesk}
              onClearInitialOrder={() => setEditingOrderForDesk(null)}
              onOrderSaved={(savedOrder, isEdit) => {
                setEditingOrderForDesk(null);
                setBookingSuccessPopup({ order: savedOrder, isEdit: Boolean(isEdit) });
                setActiveTab('orders');
              }}
              onRefresh={refreshAllData}
              onNavigateTab={(tab) => setActiveTab(tab)}
            />
          )}

          {activeTab === 'tests' && (
            <AdminTestsTab
              tests={tests}
              currentLab={currentLab}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'slots' && (
            <AdminSlotsTab
              currentLab={currentLab}
              orders={orders}
            />
          )}

          {activeTab === 'agents' && (
            <AdminAgentsTab
              agents={agents}
              currentLab={currentLab}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'locations' && (
            <AdminLocationsTab
              labLocations={labLocations}
              currentLab={currentLab}
              onRefresh={refreshAllData}
            />
          )}

          {activeTab === 'banners' && (
            <AdminBannersTab
              currentLab={currentLab}
            />
          )}
        </div>
      </main>

      {/* Centered Order Booked / Updated Alert Box */}
      {bookingSuccessPopup?.order && (
        <div
          className="admin-modal-overlay"
          style={{ zIndex: 3000 }}
          onClick={() => setBookingSuccessPopup(null)}
        >
          <div
            className="admin-modal-box"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '470px', textAlign: 'center', padding: '1.75rem 1.5rem' }}
          >
            <div style={{ fontSize: '2.75rem', lineHeight: 1, marginBottom: '0.6rem' }}>
              {bookingSuccessPopup.isEdit ? '✅' : '🎉'}
            </div>
            <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.25rem', color: '#0f172a', fontWeight: 800 }}>
              {bookingSuccessPopup.isEdit ? 'Order Updated Successfully!' : 'Order Booked Successfully!'}
            </h3>
            <div style={{
              display: 'inline-block',
              margin: '0.25rem auto 0.9rem',
              padding: '6px 16px',
              borderRadius: '999px',
              background: '#dcfce7',
              color: '#166534',
              border: '1px solid #86efac',
              fontSize: '1rem',
              fontWeight: 800,
              letterSpacing: '0.3px',
            }}>
              Order ID: #{bookingSuccessPopup.order.orderId}
            </div>

            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '10px',
              padding: '0.85rem 1rem',
              marginBottom: '1.2rem',
              textAlign: 'left',
              fontSize: '0.88rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '5px',
              color: '#334155',
            }}>
              <div>
                <strong>Patient:</strong> {bookingSuccessPopup.order.fullname || '—'} ({bookingSuccessPopup.order.mobile || '—'})
              </div>
              <div>
                <strong>Schedule:</strong> {bookingSuccessPopup.order.slotDate || '—'} • {bookingSuccessPopup.order.slotTime || '—'}
              </div>
              <div>
                <strong>Total:</strong> ₹{Number(bookingSuccessPopup.order.totalAmount || 0)} &nbsp;|&nbsp;{' '}
                <strong>Paid:</strong>{' '}
                <span style={{ color: '#16a34a', fontWeight: 700 }}>
                  ₹{Number(bookingSuccessPopup.order.paidAmount ?? (bookingSuccessPopup.order.paymentStatus === 'PAID' ? bookingSuccessPopup.order.totalAmount || 0 : 0))}
                </span>
                {' '}&nbsp;|&nbsp;{' '}
                <strong>Due:</strong>{' '}
                <span style={{ color: Number(bookingSuccessPopup.order.remainingAmount || 0) > 0 ? '#dc2626' : '#059669', fontWeight: 700 }}>
                  ₹{Number(bookingSuccessPopup.order.remainingAmount ?? 0)}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', gap: '0.6rem', justifyContent: 'center', flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-admin-action"
                style={{ background: '#0ea5e9', color: '#fff', fontWeight: 700 }}
                onClick={async () => {
                  try {
                    await downloadOrderInvoice(bookingSuccessPopup.order.orderId);
                  } catch (err) {
                    alert(err?.message || 'Could not download invoice PDF');
                  }
                }}
              >
                🧾 Download Invoice
              </button>
              <button
                type="button"
                className="btn-admin-action"
                style={{ background: '#25d366', color: '#fff', fontWeight: 700 }}
                onClick={async () => {
                  try {
                    const ord = bookingSuccessPopup.order;
                    const res = await shareOrderPdfOnWhatsApp({
                      orderId: ord.orderId,
                      mobile: ord.mobile,
                      fullname: ord.fullname || 'Patient',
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
                💬 WhatsApp PDF
              </button>
              <button
                type="button"
                className="btn-admin-action btn-primary-action"
                style={{ minWidth: '100px', justifyContent: 'center', fontWeight: 700 }}
                onClick={() => setBookingSuccessPopup(null)}
              >
                ✓ OK
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminPage;
