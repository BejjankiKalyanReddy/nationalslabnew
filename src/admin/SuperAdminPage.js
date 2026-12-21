import React, { useState, useEffect, useMemo } from 'react';
import {
  superAdminLogin,
  getSuperAdminLabs,
  getSuperAdminAdmins,
  getSuperAdminMappings,
  createSuperAdminLab,
  updateSuperAdminLabBranding,
  verifySuperAdminLab,
  deleteSuperAdminLab,
  createSuperAdminAdmin,
  updateSuperAdminAdmin,
  deleteSuperAdminAdmin,
  verifySuperAdminAdmin,
  assignAdminToLab,
  unassignAdminFromLab,
  changeSuperAdminPassword,
  uploadFile,
} from '../services/api';
import './admin.css';

const toSlugPreview = (name) =>
  String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const SuperAdminPage = () => {
  const [saToken, setSaToken] = useState(() => localStorage.getItem('superAdminToken') || null);
  const [saUser, setSaUser] = useState(() => {
    try {
      const raw = localStorage.getItem('superAdminUser');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });

  // Login form state
  const [loginEmail, setLoginEmail] = useState('superadmin@healthcall.com');
  const [loginPassword, setLoginPassword] = useState('');
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState('');

  // Workspace state
  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'labs' | 'admins' | 'settings'
  const [labs, setLabs] = useState([]);
  const [admins, setAdmins] = useState([]);
  const [mappings, setMappings] = useState([]);
  const [loadingData, setLoadingData] = useState(false);
  const [bannerMsg, setBannerMsg] = useState(null);
  const [labSearch, setLabSearch] = useState('');
  const [adminSearch, setAdminSearch] = useState('');

  // Add / Edit Lab Modal
  const [labModalOpen, setLabModalOpen] = useState(false);
  const [editingLab, setEditingLab] = useState(null);
  const [labForm, setLabForm] = useState({
    labName: '',
    slug: '',
    labContactNumber: '',
    logoUrl: '',
    invoiceTemplate: '',
    labStatus: 'Open',
    approvalStatus: 'APPROVED',
    assignAdminId: '',
  });
  const [logoUploading, setLogoUploading] = useState(false);
  const [letterheadUploading, setLetterheadUploading] = useState(false);
  const [savingLab, setSavingLab] = useState(false);

  // Create / Edit Admin Modal
  const [adminModalOpen, setAdminModalOpen] = useState(false);
  const [editingAdmin, setEditingAdmin] = useState(null);
  const [adminForm, setAdminForm] = useState({
    adminName: '',
    adminEmail: '',
    adminMobileNumber: '',
    adminPassword: '',
    labId: '',
  });
  const [savingAdmin, setSavingAdmin] = useState(false);

  // Super Admin password change state
  const [pwForm, setPwForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [pwSaving, setPwSaving] = useState(false);

  const showToast = (type, text) => {
    setBannerMsg({ type, text });
    setTimeout(() => setBannerMsg(null), 5000);
  };

  const refreshAll = async () => {
    setLoadingData(true);
    try {
      const [lRes, aRes, mRes] = await Promise.allSettled([
        getSuperAdminLabs(),
        getSuperAdminAdmins(),
        getSuperAdminMappings(),
      ]);
      if (lRes.status === 'fulfilled' && Array.isArray(lRes.value)) setLabs(lRes.value);
      if (aRes.status === 'fulfilled' && Array.isArray(aRes.value)) setAdmins(aRes.value);
      if (mRes.status === 'fulfilled' && Array.isArray(mRes.value)) setMappings(mRes.value);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    if (saToken) {
      document.title = 'HealthCall Super Admin Portal';
      refreshAll();
    } else {
      document.title = 'Super Admin Sign In — HealthCall';
    }
  }, [saToken]);

  const handleSaLogin = async (e) => {
    e.preventDefault();
    setLoginLoading(true);
    setLoginError('');
    try {
      const res = await superAdminLogin(loginEmail.trim(), loginPassword);
      if (res && res.token) {
        const userObj = { name: res.name || 'Super Admin', email: res.email || loginEmail.trim(), role: res.role || 'SUPER_ADMIN' };
        localStorage.setItem('superAdminToken', res.token);
        localStorage.setItem('superAdminUser', JSON.stringify(userObj));
        setSaToken(res.token);
        setSaUser(userObj);
      } else {
        setLoginError('Invalid Super Admin credentials');
      }
    } catch (err) {
      setLoginError(err?.message || 'Super Admin login failed');
    } finally {
      setLoginLoading(false);
    }
  };

  const handleSaLogout = () => {
    localStorage.removeItem('superAdminToken');
    localStorage.removeItem('superAdminUser');
    setSaToken(null);
    setSaUser(null);
  };

  const openCreateLabModal = () => {
    setEditingLab(null);
    setLabForm({
      labName: '',
      slug: '',
      labContactNumber: '',
      logoUrl: '',
      invoiceTemplate: '',
      labStatus: 'Open',
      approvalStatus: 'APPROVED',
      assignAdminId: '',
    });
    setLabModalOpen(true);
  };

  const openEditLabModal = (lab) => {
    setEditingLab(lab);
    setLabForm({
      labName: lab.labName || '',
      slug: lab.slug || toSlugPreview(lab.labName),
      labContactNumber: lab.labContactNumber || '',
      logoUrl: lab.logoUrl || '',
      invoiceTemplate: lab.invoiceTemplate || '',
      labStatus: lab.labStatus || 'Open',
      approvalStatus: (lab.approvalStatus || 'APPROVED').toUpperCase(),
      assignAdminId: '',
    });
    setLabModalOpen(true);
  };

  const handleLogoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      alert('Please choose a valid PNG/JPG/WebP logo image.');
      return;
    }
    setLogoUploading(true);
    try {
      const ext = file.name?.includes('.') ? file.name.split('.').pop().toLowerCase() : 'png';
      const slugPart = toSlugPreview(labForm.slug || labForm.labName || 'lab') || 'lab';
      const up = await uploadFile(file, 'lab_logos', `logo_${slugPart}_${Date.now()}.${ext}`);
      const url = up?.url || up?.fileUrl || '';
      if (!url) throw new Error('Logo upload did not return a URL');
      setLabForm((prev) => ({ ...prev, logoUrl: url }));
    } catch (err) {
      alert(err?.message || 'Failed to upload lab logo');
    } finally {
      setLogoUploading(false);
    }
  };

  const handleLetterheadFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type?.startsWith('image/')) {
      alert('Please choose a valid PNG/JPG letterhead image.');
      return;
    }
    setLetterheadUploading(true);
    try {
      const ext = file.name?.includes('.') ? file.name.split('.').pop().toLowerCase() : 'png';
      const slugPart = toSlugPreview(labForm.slug || labForm.labName || 'lab') || 'lab';
      const up = await uploadFile(file, 'invoices', `invoice_${slugPart}_${Date.now()}.${ext}`);
      const url = up?.url || up?.fileUrl || '';
      if (!url) throw new Error('Letterhead upload did not return a URL');
      setLabForm((prev) => ({ ...prev, invoiceTemplate: url }));
    } catch (err) {
      alert(err?.message || 'Failed to upload invoice letterhead');
    } finally {
      setLetterheadUploading(false);
    }
  };

  const handleSaveLab = async (e) => {
    e.preventDefault();
    if (!labForm.labName.trim()) {
      alert('Lab Name is required');
      return;
    }
    setSavingLab(true);
    try {
      if (editingLab) {
        await updateSuperAdminLabBranding(editingLab.labId, {
          labName: labForm.labName.trim(),
          slug: toSlugPreview(labForm.slug || labForm.labName),
          logoUrl: labForm.logoUrl?.trim() || null,
          invoiceTemplate: labForm.invoiceTemplate?.trim() || null,
          labContactNumber: labForm.labContactNumber?.trim() || null,
          labStatus: labForm.labStatus,
          approvalStatus: labForm.approvalStatus,
        });
        showToast('success', `Updated branding & configuration for ${labForm.labName}.`);
      } else {
        await createSuperAdminLab({
          labName: labForm.labName.trim(),
          slug: toSlugPreview(labForm.slug || labForm.labName),
          logoUrl: labForm.logoUrl?.trim() || null,
          invoiceTemplate: labForm.invoiceTemplate?.trim() || null,
          labContactNumber: labForm.labContactNumber?.trim() || '',
          labStatus: labForm.labStatus,
          approvalStatus: labForm.approvalStatus,
          ...(labForm.assignAdminId ? { adminId: labForm.assignAdminId } : {}),
        });
        showToast('success', `Created new diagnostic lab "${labForm.labName}"!`);
      }
      setLabModalOpen(false);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to save lab');
    } finally {
      setSavingLab(false);
    }
  };

  const handleVerifyLab = async (labId, status) => {
    try {
      await verifySuperAdminLab(labId, status);
      showToast('success', `Lab #${labId} marked ${status}`);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to update lab approval status');
    }
  };

  const handleDeleteLab = async (lab) => {
    if (!window.confirm(`Permanently delete lab "${lab.labName}" (#${lab.labId})?`)) return;
    try {
      await deleteSuperAdminLab(lab.labId);
      showToast('success', `Deleted lab #${lab.labId}`);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to delete lab');
    }
  };

  const openCreateAdminModal = () => {
    setEditingAdmin(null);
    setAdminForm({ adminName: '', adminEmail: '', adminMobileNumber: '', adminPassword: '', labId: '' });
    setAdminModalOpen(true);
  };

  const openEditAdminModal = (adm) => {
    setEditingAdmin(adm);
    setAdminForm({
      adminName: adm.adminName || '',
      adminEmail: adm.adminEmail || '',
      adminMobileNumber: adm.adminMobileNumber || '',
      adminPassword: '',
      labId: '',
    });
    setAdminModalOpen(true);
  };

  const handleSaveAdmin = async (e) => {
    e.preventDefault();
    setSavingAdmin(true);
    try {
      if (editingAdmin) {
        await updateSuperAdminAdmin({
          adminId: editingAdmin.adminId,
          adminName: adminForm.adminName.trim(),
          adminEmail: adminForm.adminEmail.trim(),
          adminMobileNumber: adminForm.adminMobileNumber.trim(),
        });
        showToast('success', `Updated Admin #${editingAdmin.adminId}`);
      } else {
        await createSuperAdminAdmin(adminForm);
        showToast('success', 'Created & approved Lab Admin account!');
      }
      setAdminModalOpen(false);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to save lab admin');
    } finally {
      setSavingAdmin(false);
    }
  };

  const handleDeleteAdmin = async (adm) => {
    if (!window.confirm(`Permanently delete Lab Admin "${adm.adminName}" (#${adm.adminId})?`)) return;
    try {
      await deleteSuperAdminAdmin(adm.adminId);
      showToast('success', `Deleted Admin #${adm.adminId}`);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to delete lab admin');
    }
  };

  const handleVerifyAdmin = async (adminId, status) => {
    try {
      await verifySuperAdminAdmin(adminId, status);
      showToast('success', `Admin #${adminId} marked ${status}`);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to update admin status');
    }
  };

  const handleAssignAdmin = async (adminId, labId) => {
    if (!labId) return;
    try {
      await assignAdminToLab(adminId, labId);
      showToast('success', `Assigned Admin #${adminId} to Lab #${labId}`);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to assign admin to lab');
    }
  };

  const handleUnassignAdmin = async (adminId, labId) => {
    try {
      await unassignAdminFromLab(adminId, labId);
      showToast('success', `Removed Lab #${labId} mapping from Admin #${adminId}`);
      await refreshAll();
    } catch (err) {
      alert(err?.message || 'Failed to remove mapping');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    if (pwForm.newPassword.length < 6) {
      alert('New password must be at least 6 characters.');
      return;
    }
    if (pwForm.newPassword !== pwForm.confirmPassword) {
      alert('New password and confirmation do not match.');
      return;
    }
    setPwSaving(true);
    try {
      await changeSuperAdminPassword({
        email: saUser?.email || loginEmail,
        currentPassword: pwForm.currentPassword,
        newPassword: pwForm.newPassword,
      });
      setPwForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast('success', 'Super Admin password updated successfully!');
    } catch (err) {
      alert(err?.message || 'Failed to update password');
    } finally {
      setPwSaving(false);
    }
  };

  const labById = useMemo(() => {
    const map = {};
    labs.forEach((l) => { map[l.labId] = l; });
    return map;
  }, [labs]);

  const adminById = useMemo(() => {
    const map = {};
    admins.forEach((a) => { map[a.adminId] = a; });
    return map;
  }, [admins]);

  const pendingLabs = useMemo(
    () => labs.filter((l) => (l.approvalStatus || 'PENDING').toUpperCase() === 'PENDING'),
    [labs]
  );
  const pendingAdmins = useMemo(
    () => admins.filter((a) => (a.approvalStatus || 'PENDING').toUpperCase() === 'PENDING'),
    [admins]
  );

  const filteredLabs = useMemo(() => {
    const q = labSearch.trim().toLowerCase();
    if (!q) return labs;
    return labs.filter((l) =>
      String(l.labId).includes(q) ||
      (l.labName || '').toLowerCase().includes(q) ||
      (l.slug || '').toLowerCase().includes(q) ||
      (l.labContactNumber || '').includes(q)
    );
  }, [labs, labSearch]);

  const filteredAdmins = useMemo(() => {
    const q = adminSearch.trim().toLowerCase();
    if (!q) return admins;
    return admins.filter((a) =>
      String(a.adminId).includes(q) ||
      (a.adminName || '').toLowerCase().includes(q) ||
      (a.adminEmail || '').toLowerCase().includes(q) ||
      (a.adminMobileNumber || '').includes(q)
    );
  }, [admins, adminSearch]);

  if (!saToken) {
    return (
      <div className="admin-login-wrapper">
        <div className="admin-login-card">
          <div className="admin-login-brand">
            <img src="/nationals_2.png" alt="HealthCall Super Admin" />
            <h2>Super Admin Portal</h2>
            <p>Central control for all diagnostic labs, branding logos, URL portals, and Lab Admins</p>
          </div>

          {loginError && (
            <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 14px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem' }}>
              {loginError}
            </div>
          )}

          <form onSubmit={handleSaLogin}>
            <div className="admin-form-group" style={{ marginBottom: '1rem' }}>
              <label>Super Admin Email</label>
              <input
                type="email"
                className="admin-form-input"
                required
                value={loginEmail}
                onChange={(e) => setLoginEmail(e.target.value)}
              />
            </div>

            <div className="admin-form-group" style={{ marginBottom: '1.5rem' }}>
              <label>Password</label>
              <input
                type="password"
                className="admin-form-input"
                required
                placeholder="Enter Super Admin password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
              />
            </div>

            <button
              type="submit"
              className="btn-admin-action btn-primary-action"
              style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
              disabled={loginLoading}
            >
              {loginLoading ? 'Signing In…' : '🛡️ Sign In as Super Admin'}
            </button>
          </form>

          <div style={{ marginTop: '1.1rem', paddingTop: '0.9rem', borderTop: '1px solid #e2e8f0', textAlign: 'center', fontSize: '0.8rem', color: '#64748b' }}>
            Managing an individual lab? Open{' '}
            <a href="/nationalslab/admin" style={{ color: '#0284c7', fontWeight: 700, textDecoration: 'none' }}>
              /nationalslab/admin
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="admin-layout">
      <aside className="admin-sidebar">
        <div className="admin-sidebar-header">
          <img src="/nationals_2.png" alt="Super Admin" className="admin-sidebar-logo" />
          <div className="admin-sidebar-title">
            <strong>HealthCall Root</strong>
            <span>Super Admin</span>
          </div>
        </div>

        <div className="sidebar-lab-pill">
          <div className="sidebar-lab-info">
            <span className="sidebar-lab-label">Network Scope</span>
            <span className="sidebar-lab-name">{labs.length} Labs • {admins.length} Admins</span>
          </div>
        </div>

        <nav className="sidebar-nav">
          <button
            className={`sidebar-nav-item ${activeTab === 'overview' ? 'active' : ''}`}
            onClick={() => setActiveTab('overview')}
          >
            <span className="sidebar-nav-icon">📊</span>
            <span>Overview &amp; Queue</span>
            {(pendingLabs.length + pendingAdmins.length) > 0 && (
              <span className="sidebar-badge">{pendingLabs.length + pendingAdmins.length}</span>
            )}
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'labs' ? 'active' : ''}`}
            onClick={() => setActiveTab('labs')}
          >
            <span className="sidebar-nav-icon">🏢</span>
            <span>Labs &amp; Branding</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'admins' ? 'active' : ''}`}
            onClick={() => setActiveTab('admins')}
          >
            <span className="sidebar-nav-icon">👥</span>
            <span>Lab Admins &amp; Access</span>
          </button>

          <button
            className={`sidebar-nav-item ${activeTab === 'settings' ? 'active' : ''}`}
            onClick={() => setActiveTab('settings')}
          >
            <span className="sidebar-nav-icon">🔐</span>
            <span>Super Admin Security</span>
          </button>
        </nav>

        <div className="admin-sidebar-footer">
          <div className="admin-user-info">
            <div className="admin-user-avatar">S</div>
            <div className="admin-user-details">
              <span className="admin-user-name">{saUser?.name || 'Root Admin'}</span>
              <span className="admin-user-role">SUPER_ADMIN</span>
            </div>
          </div>
          <button className="admin-logout-btn" onClick={handleSaLogout} title="Sign Out">
            🚪
          </button>
        </div>
      </aside>

      <main className="admin-main">
        <header className="admin-topbar">
          <div className="admin-topbar-title">
            <h2>
              {activeTab === 'overview' && 'Super Admin Network Overview'}
              {activeTab === 'labs' && 'Diagnostic Labs, Logos & Multi-Lab Portals'}
              {activeTab === 'admins' && 'Lab Administrators Verification & Access Control'}
              {activeTab === 'settings' && 'Super Admin Credentials & Security'}
            </h2>
          </div>
          <div className="admin-topbar-actions" style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap' }}>
            <button className="btn-admin-action btn-secondary-action" onClick={refreshAll} disabled={loadingData}>
              🔄 Refresh
            </button>
            <button className="btn-admin-action btn-primary-action" onClick={openCreateLabModal}>
              ➕ Register Lab
            </button>
            <button className="btn-admin-action" style={{ background: '#0f172a', color: '#fff' }} onClick={openCreateAdminModal}>
              ➕ Create Admin
            </button>
          </div>
        </header>

        <div className="admin-content">
          {bannerMsg && (
            <div
              style={{
                marginBottom: '1rem',
                padding: '0.8rem 1rem',
                borderRadius: '10px',
                fontWeight: 600,
                background: bannerMsg.type === 'success' ? '#dcfce7' : '#fee2e2',
                color: bannerMsg.type === 'success' ? '#166534' : '#991b1b',
                border: `1px solid ${bannerMsg.type === 'success' ? '#86efac' : '#fecaca'}`,
              }}
            >
              {bannerMsg.text}
            </div>
          )}

          {/* ── OVERVIEW TAB ── */}
          {activeTab === 'overview' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              <div className="admin-stats-grid">
                <div className="admin-stat-card">
                  <div className="stat-card-info">
                    <h4>Registered Labs</h4>
                    <div className="stat-number">{labs.length}</div>
                    <div className="stat-desc">{labs.length - pendingLabs.length} verified / non-pending</div>
                  </div>
                  <div className="stat-card-icon stat-icon-blue">🏢</div>
                </div>
                <div className="admin-stat-card">
                  <div className="stat-card-info">
                    <h4>Pending Lab Approvals</h4>
                    <div className="stat-number" style={{ color: '#d97706' }}>{pendingLabs.length}</div>
                    <div className="stat-desc">Awaiting verification</div>
                  </div>
                  <div className="stat-card-icon stat-icon-amber">⏳</div>
                </div>
                <div className="admin-stat-card">
                  <div className="stat-card-info">
                    <h4>Lab Administrators</h4>
                    <div className="stat-number" style={{ color: '#059669' }}>{admins.length}</div>
                    <div className="stat-desc">{pendingAdmins.length} pending approval</div>
                  </div>
                  <div className="stat-card-icon stat-icon-emerald">👥</div>
                </div>
                <div className="admin-stat-card">
                  <div className="stat-card-info">
                    <h4>Active Lab Mappings</h4>
                    <div className="stat-number" style={{ color: '#7c3aed' }}>{mappings.length}</div>
                    <div className="stat-desc">Admin-to-Lab assignments</div>
                  </div>
                  <div className="stat-card-icon stat-icon-purple">🔗</div>
                </div>
              </div>

              {(pendingLabs.length > 0 || pendingAdmins.length > 0) && (
                <div className="admin-panel-card" style={{ marginBottom: 0 }}>
                  <div className="panel-card-header">
                    <h3>⚠️ Pending Approval Queue</h3>
                  </div>
                  <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {pendingLabs.map((l) => (
                      <div key={`pl-${l.labId}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.7rem 0.9rem', background: '#fffbeb', border: '1px solid #fde68a', borderRadius: '8px', flexWrap: 'wrap', gap: '8px' }}>
                        <div>
                          <strong>🏢 Lab: {l.labName}</strong> (#{l.labId}) • 📱 {l.labContactNumber || '—'}
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button className="btn-table-action" style={{ background: '#dcfce7', color: '#15803d' }} onClick={() => handleVerifyLab(l.labId, 'APPROVED')}>✓ Approve Lab</button>
                          <button className="btn-table-action btn-delete" onClick={() => handleVerifyLab(l.labId, 'REJECTED')}>Reject</button>
                        </div>
                      </div>
                    ))}
                    {pendingAdmins.map((a) => (
                      <div key={`pa-${a.adminId}`} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.7rem 0.9rem', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px', flexWrap: 'wrap', gap: '8px' }}>
                        <div>
                          <strong>👤 Admin: {a.adminName}</strong> (#{a.adminId}) • {a.adminEmail} • 📱 {a.adminMobileNumber}
                        </div>
                        <div style={{ display: 'flex', gap: '6px' }}>
                          <button className="btn-table-action" style={{ background: '#dcfce7', color: '#15803d' }} onClick={() => handleVerifyAdmin(a.adminId, 'APPROVED')}>✓ Approve Admin</button>
                          <button className="btn-table-action btn-delete" onClick={() => handleVerifyAdmin(a.adminId, 'REJECTED')}>Reject</button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div className="admin-panel-card" style={{ marginBottom: 0 }}>
                <div className="panel-card-header">
                  <h3>🚀 Lab Admin Portals Directory</h3>
                  <button className="btn-table-action btn-view" onClick={() => setActiveTab('labs')}>Manage All →</button>
                </div>
                <div style={{ padding: '1rem 1.25rem', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: '0.9rem' }}>
                  {labs.map((lab) => {
                    const slug = lab.slug || toSlugPreview(lab.labName);
                    return (
                      <div key={lab.labId} style={{ border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.9rem', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.7rem' }}>
                          <img
                            src={lab.logoUrl || '/nationals_2.png'}
                            alt={lab.labName}
                            style={{ width: '46px', height: '36px', objectFit: 'contain', background: '#fff', borderRadius: '6px', border: '1px solid #cbd5e1', padding: '2px' }}
                            onError={(e) => { e.currentTarget.src = '/nationals_2.png'; }}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{lab.labName}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>ID: #{lab.labId} • {lab.approvalStatus || 'PENDING'}</div>
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '0.5rem', marginTop: 'auto' }}>
                          <a
                            href={`/${slug}/admin`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn-admin-action"
                            style={{ flex: 1, justifyContent: 'center', background: '#0ea5e9', color: '#fff', textDecoration: 'none', padding: '6px 10px', fontSize: '0.8rem' }}
                          >
                            /{slug}/admin ↗
                          </a>
                          <button
                            type="button"
                            className="btn-table-action"
                            onClick={() => openEditLabModal(lab)}
                          >
                            🎨 Branding
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* ── LABS & BRANDING TAB ── */}
          {activeTab === 'labs' && (
            <div className="admin-panel-card">
              <div className="panel-card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3>🏢 Registered Diagnostic Labs ({filteredLabs.length})</h3>
                  <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                    Upload lab logos, invoice letterheads &amp; manage portal URLs (<code>/&lt;lab_slug&gt;/admin</code>)
                  </span>
                </div>
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder="Search lab name, ID, slug, phone…"
                  value={labSearch}
                  onChange={(e) => setLabSearch(e.target.value)}
                  style={{ maxWidth: '280px' }}
                />
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Logo</th>
                      <th>Lab Details</th>
                      <th>Portal URL</th>
                      <th>Onboarding Docs</th>
                      <th>Assigned Admins</th>
                      <th>Approval</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLabs.map((lab) => {
                      const slug = lab.slug || toSlugPreview(lab.labName);
                      const assignedAdmins = mappings
                        .filter((m) => Number(m.labId) === Number(lab.labId))
                        .map((m) => adminById[m.adminId])
                        .filter(Boolean);
                      const st = (lab.approvalStatus || 'PENDING').toUpperCase();
                      return (
                        <tr key={lab.labId}>
                          <td>
                            <img
                              src={lab.logoUrl || '/nationals_2.png'}
                              alt={lab.labName}
                              style={{ width: '54px', height: '40px', objectFit: 'contain', borderRadius: '6px', border: '1px solid #e2e8f0', background: '#fff', padding: '2px' }}
                              onError={(e) => { e.currentTarget.src = '/nationals_2.png'; }}
                            />
                          </td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{lab.labName}</div>
                            <small style={{ color: '#64748b' }}>
                              ID: #{lab.labId} • 📱 {lab.labContactNumber || '—'} • {lab.labStatus || 'Open'}
                            </small>
                          </td>
                          <td>
                            <a
                              href={`/${slug}/admin`}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{ fontWeight: 700, color: '#0284c7', textDecoration: 'none' }}
                            >
                              /{slug}/admin ↗
                            </a>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                              {lab.invoiceTemplate && <a href={lab.invoiceTemplate} target="_blank" rel="noopener noreferrer" className="btn-table-action">Letterhead</a>}
                              {lab.registrationCert && <a href={lab.registrationCert} target="_blank" rel="noopener noreferrer" className="btn-table-action">Reg Cert</a>}
                              {lab.licenseCert && <a href={lab.licenseCert} target="_blank" rel="noopener noreferrer" className="btn-table-action">License</a>}
                              {!lab.invoiceTemplate && !lab.registrationCert && !lab.licenseCert && <span style={{ color: '#94a3b8', fontSize: '0.78rem' }}>—</span>}
                            </div>
                          </td>
                          <td>
                            {assignedAdmins.length > 0 ? (
                              assignedAdmins.map((a) => (
                                <div key={a.adminId} style={{ fontSize: '0.8rem', color: '#334155' }}>
                                  👤 {a.adminName}
                                </div>
                              ))
                            ) : (
                              <span style={{ color: '#94a3b8', fontSize: '0.8rem' }}>No admin assigned</span>
                            )}
                          </td>
                          <td>
                            <span className={`status-pill ${st === 'APPROVED' ? 'status-completed' : st === 'REJECTED' ? 'status-cancelled' : 'status-pending'}`}>
                              {st}
                            </span>
                          </td>
                          <td>
                            <div className="table-actions">
                              <button className="btn-table-action btn-view" onClick={() => openEditLabModal(lab)}>
                                🎨 Edit / Logo
                              </button>
                              {st !== 'APPROVED' && (
                                <button
                                  className="btn-table-action"
                                  style={{ background: '#dcfce7', color: '#15803d', borderColor: '#86efac' }}
                                  onClick={() => handleVerifyLab(lab.labId, 'APPROVED')}
                                >
                                  ✓ Approve
                                </button>
                              )}
                              {st !== 'REJECTED' && (
                                <button className="btn-table-action btn-delete" onClick={() => handleVerifyLab(lab.labId, 'REJECTED')}>
                                  Reject
                                </button>
                              )}
                              <button
                                className="btn-table-action btn-delete"
                                onClick={() => handleDeleteLab(lab)}
                                title="Delete Lab"
                              >
                                🗑
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── LAB ADMINS TAB ── */}
          {activeTab === 'admins' && (
            <div className="admin-panel-card">
              <div className="panel-card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
                <div>
                  <h3>👥 Lab Administrators ({filteredAdmins.length})</h3>
                  <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
                    Approve/Reject admins, inspect KYC documents, and map admins to labs
                  </span>
                </div>
                <input
                  type="text"
                  className="admin-search-input"
                  placeholder="Search admin name, email, phone…"
                  value={adminSearch}
                  onChange={(e) => setAdminSearch(e.target.value)}
                  style={{ maxWidth: '280px' }}
                />
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>Admin ID</th>
                      <th>Administrator</th>
                      <th>Documents</th>
                      <th>Assigned Labs</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAdmins.map((adm) => {
                      const assignedLabs = mappings
                        .filter((m) => Number(m.adminId) === Number(adm.adminId))
                        .map((m) => labById[m.labId])
                        .filter(Boolean);
                      const st = (adm.approvalStatus || 'PENDING').toUpperCase();
                      return (
                        <tr key={adm.adminId}>
                          <td><strong style={{ color: '#0891b2' }}>#{adm.adminId}</strong></td>
                          <td>
                            <div style={{ fontWeight: 700, color: '#0f172a' }}>{adm.adminName}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>{adm.adminEmail}</div>
                            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>📱 {adm.adminMobileNumber}</div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                              {adm.photoUrl && <a href={adm.photoUrl} target="_blank" rel="noopener noreferrer" className="btn-table-action">Photo</a>}
                              {adm.govtIdUrl && <a href={adm.govtIdUrl} target="_blank" rel="noopener noreferrer" className="btn-table-action">Govt ID</a>}
                              {adm.techCertUrl && <a href={adm.techCertUrl} target="_blank" rel="noopener noreferrer" className="btn-table-action">Cert</a>}
                              {!adm.photoUrl && !adm.govtIdUrl && !adm.techCertUrl && <span style={{ color: '#94a3b8', fontSize: '0.78rem' }}>—</span>}
                            </div>
                          </td>
                          <td>
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                                {assignedLabs.map((l) => (
                                  <span
                                    key={l.labId}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '4px',
                                      fontSize: '0.74rem',
                                      fontWeight: 700,
                                      background: '#e0f2fe',
                                      color: '#0369a1',
                                      padding: '2px 7px',
                                      borderRadius: '999px',
                                    }}
                                  >
                                    {l.labName}
                                    <button
                                      type="button"
                                      onClick={() => handleUnassignAdmin(adm.adminId, l.labId)}
                                      style={{ border: 'none', background: 'transparent', color: '#0369a1', cursor: 'pointer', padding: 0, fontWeight: 800 }}
                                    >
                                      ×
                                    </button>
                                  </span>
                                ))}
                              </div>
                              <select
                                className="admin-form-input"
                                value=""
                                onChange={(e) => handleAssignAdmin(adm.adminId, e.target.value)}
                                style={{ padding: '4px 6px', fontSize: '0.76rem', width: '175px' }}
                              >
                                <option value="">+ Assign to Lab…</option>
                                {labs
                                  .filter((l) => !assignedLabs.some((al) => al.labId === l.labId))
                                  .map((l) => (
                                    <option key={l.labId} value={l.labId}>
                                      {l.labName} (#{l.labId})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </td>
                          <td>
                            <span className={`status-pill ${st === 'APPROVED' ? 'status-completed' : st === 'REJECTED' ? 'status-cancelled' : 'status-pending'}`}>
                              {st}
                            </span>
                          </td>
                          <td>
                            <div className="table-actions">
                              <button className="btn-table-action btn-view" onClick={() => openEditAdminModal(adm)}>
                                ✏️ Edit
                              </button>
                              {st !== 'APPROVED' && (
                                <button
                                  className="btn-table-action"
                                  style={{ background: '#dcfce7', color: '#15803d', borderColor: '#86efac' }}
                                  onClick={() => handleVerifyAdmin(adm.adminId, 'APPROVED')}
                                >
                                  ✓ Approve
                                </button>
                              )}
                              {st !== 'REJECTED' && (
                                <button className="btn-table-action btn-delete" onClick={() => handleVerifyAdmin(adm.adminId, 'REJECTED')}>
                                  Reject
                                </button>
                              )}
                              <button className="btn-table-action btn-delete" onClick={() => handleDeleteAdmin(adm)} title="Delete Admin">
                                🗑
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {/* ── SECURITY SETTINGS TAB ── */}
          {activeTab === 'settings' && (
            <div className="admin-panel-card" style={{ maxWidth: '520px' }}>
              <div className="panel-card-header">
                <h3>🔐 Change Super Admin Password</h3>
              </div>
              <form onSubmit={handleChangePassword} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Account Email</label>
                  <input type="text" className="admin-form-input" value={saUser?.email || loginEmail} disabled />
                </div>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Current Password *</label>
                  <input
                    type="password"
                    required
                    className="admin-form-input"
                    value={pwForm.currentPassword}
                    onChange={(e) => setPwForm((p) => ({ ...p, currentPassword: e.target.value }))}
                  />
                </div>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>New Password (min 6 chars) *</label>
                  <input
                    type="password"
                    required
                    className="admin-form-input"
                    value={pwForm.newPassword}
                    onChange={(e) => setPwForm((p) => ({ ...p, newPassword: e.target.value }))}
                  />
                </div>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Confirm New Password *</label>
                  <input
                    type="password"
                    required
                    className="admin-form-input"
                    value={pwForm.confirmPassword}
                    onChange={(e) => setPwForm((p) => ({ ...p, confirmPassword: e.target.value }))}
                  />
                </div>
                <button type="submit" className="btn-admin-action btn-primary-action" disabled={pwSaving}>
                  {pwSaving ? 'Updating…' : '💾 Update Super Admin Password'}
                </button>
              </form>
            </div>
          )}
        </div>
      </main>

      {/* Register / Edit Lab Branding Modal */}
      {labModalOpen && (
        <div className="admin-modal-overlay" onClick={() => setLabModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '560px' }}>
            <div className="admin-modal-header">
              <h3>{editingLab ? `Edit Lab Branding — ${editingLab.labName}` : 'Register New Diagnostic Lab'}</h3>
              <button onClick={() => setLabModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleSaveLab}>
              <div className="admin-modal-body" style={{ gap: '0.9rem', maxHeight: '75vh', overflowY: 'auto' }}>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Lab Name *</label>
                  <input
                    type="text"
                    className="admin-form-input"
                    required
                    placeholder="e.g. Apollo Diagnostics"
                    value={labForm.labName}
                    onChange={(e) => {
                      const nextName = e.target.value;
                      setLabForm((prev) => ({
                        ...prev,
                        labName: nextName,
                        slug: editingLab ? prev.slug : toSlugPreview(nextName),
                      }));
                    }}
                  />
                </div>

                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Portal URL Slug (creates /{toSlugPreview(labForm.slug || labForm.labName) || 'lab_name'}/admin)</label>
                  <input
                    type="text"
                    className="admin-form-input"
                    placeholder="e.g. apollo_diagnostics"
                    value={labForm.slug}
                    onChange={(e) => setLabForm((prev) => ({ ...prev, slug: e.target.value }))}
                  />
                </div>

                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Lab Logo (Upload Image or Paste URL)</label>
                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '6px' }}>
                    <img
                      src={labForm.logoUrl || '/nationals_2.png'}
                      alt="Lab Logo Preview"
                      style={{ width: '58px', height: '44px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#fff', padding: '2px' }}
                    />
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLogoFileChange}
                      disabled={logoUploading}
                    />
                  </div>
                  <input
                    type="text"
                    className="admin-form-input"
                    placeholder="https://... or /uploads/lab_logos/..."
                    value={labForm.logoUrl}
                    onChange={(e) => setLabForm((prev) => ({ ...prev, logoUrl: e.target.value }))}
                  />
                </div>

                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Invoice Letterhead Template (Optional A4 Image)</label>
                  <div style={{ display: 'flex', gap: '0.75rem', alignItems: 'center', marginBottom: '6px' }}>
                    {labForm.invoiceTemplate && (
                      <img
                        src={labForm.invoiceTemplate}
                        alt="Letterhead"
                        style={{ width: '44px', height: '56px', objectFit: 'contain', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#fff' }}
                      />
                    )}
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleLetterheadFileChange}
                      disabled={letterheadUploading}
                    />
                  </div>
                  <input
                    type="text"
                    className="admin-form-input"
                    placeholder="Invoice letterhead image URL"
                    value={labForm.invoiceTemplate}
                    onChange={(e) => setLabForm((prev) => ({ ...prev, invoiceTemplate: e.target.value }))}
                  />
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                  <div className="admin-form-group" style={{ margin: 0 }}>
                    <label>Contact Number</label>
                    <input
                      type="tel"
                      className="admin-form-input"
                      placeholder="10-digit phone"
                      value={labForm.labContactNumber}
                      onChange={(e) => setLabForm((prev) => ({ ...prev, labContactNumber: e.target.value }))}
                    />
                  </div>
                  <div className="admin-form-group" style={{ margin: 0 }}>
                    <label>Lab Status</label>
                    <select
                      className="admin-form-input"
                      value={labForm.labStatus}
                      onChange={(e) => setLabForm((prev) => ({ ...prev, labStatus: e.target.value }))}
                    >
                      <option value="Open">Open</option>
                      <option value="Closed">Closed</option>
                    </select>
                  </div>
                  <div className="admin-form-group" style={{ margin: 0 }}>
                    <label>Approval Status</label>
                    <select
                      className="admin-form-input"
                      value={labForm.approvalStatus}
                      onChange={(e) => setLabForm((prev) => ({ ...prev, approvalStatus: e.target.value }))}
                    >
                      <option value="APPROVED">APPROVED</option>
                      <option value="PENDING">PENDING</option>
                      <option value="REJECTED">REJECTED</option>
                    </select>
                  </div>
                </div>

                {!editingLab && admins.length > 0 && (
                  <div className="admin-form-group" style={{ margin: 0 }}>
                    <label>Assign Admin (Optional)</label>
                    <select
                      className="admin-form-input"
                      value={labForm.assignAdminId}
                      onChange={(e) => setLabForm((prev) => ({ ...prev, assignAdminId: e.target.value }))}
                    >
                      <option value="">-- Assign Later --</option>
                      {admins.map((a) => (
                        <option key={a.adminId} value={a.adminId}>
                          {a.adminName} ({a.adminEmail})
                        </option>
                      ))}
                    </select>
                  </div>
                )}
              </div>
              <div className="admin-modal-footer">
                <button type="button" className="btn-admin-action btn-secondary-action" onClick={() => setLabModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-admin-action btn-primary-action" disabled={savingLab || logoUploading || letterheadUploading}>
                  {savingLab ? 'Saving…' : editingLab ? '💾 Save Branding' : '✓ Create Lab'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Create / Edit Lab Admin Modal */}
      {adminModalOpen && (
        <div className="admin-modal-overlay" onClick={() => setAdminModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '480px' }}>
            <div className="admin-modal-header">
              <h3>{editingAdmin ? `Edit Admin — ${editingAdmin.adminName}` : 'Create Approved Lab Administrator'}</h3>
              <button onClick={() => setAdminModalOpen(false)} style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}>✕</button>
            </div>
            <form onSubmit={handleSaveAdmin}>
              <div className="admin-modal-body" style={{ gap: '0.85rem' }}>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Admin Full Name *</label>
                  <input
                    type="text"
                    required
                    className="admin-form-input"
                    value={adminForm.adminName}
                    onChange={(e) => setAdminForm((p) => ({ ...p, adminName: e.target.value }))}
                  />
                </div>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Email *</label>
                  <input
                    type="email"
                    required
                    className="admin-form-input"
                    value={adminForm.adminEmail}
                    onChange={(e) => setAdminForm((p) => ({ ...p, adminEmail: e.target.value }))}
                  />
                </div>
                <div className="admin-form-group" style={{ margin: 0 }}>
                  <label>Mobile Number *</label>
                  <input
                    type="tel"
                    required
                    className="admin-form-input"
                    value={adminForm.adminMobileNumber}
                    onChange={(e) => setAdminForm((p) => ({ ...p, adminMobileNumber: e.target.value }))}
                  />
                </div>
                {!editingAdmin && (
                  <>
                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label>Password *</label>
                      <input
                        type="password"
                        required
                        className="admin-form-input"
                        value={adminForm.adminPassword}
                        onChange={(e) => setAdminForm((p) => ({ ...p, adminPassword: e.target.value }))}
                      />
                    </div>
                    <div className="admin-form-group" style={{ margin: 0 }}>
                      <label>Assign to Lab (Optional)</label>
                      <select
                        className="admin-form-input"
                        value={adminForm.labId}
                        onChange={(e) => setAdminForm((p) => ({ ...p, labId: e.target.value }))}
                      >
                        <option value="">-- Select Lab --</option>
                        {labs.map((l) => (
                          <option key={l.labId} value={l.labId}>
                            {l.labName} (#{l.labId})
                          </option>
                        ))}
                      </select>
                    </div>
                  </>
                )}
              </div>
              <div className="admin-modal-footer">
                <button type="button" className="btn-admin-action btn-secondary-action" onClick={() => setAdminModalOpen(false)}>
                  Cancel
                </button>
                <button type="submit" className="btn-admin-action btn-primary-action" disabled={savingAdmin}>
                  {savingAdmin ? 'Saving…' : editingAdmin ? '💾 Save Changes' : '✓ Create Admin'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default SuperAdminPage;
