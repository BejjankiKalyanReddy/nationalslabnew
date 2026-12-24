import React, { useState, useEffect } from 'react';
import { adminLogin, getLabsWithToken, DEFAULT_ADMIN_USER } from '../services/api';

const AdminLogin = ({ onLoginSuccess, labInfo = null, isSlugRoute = false }) => {
  const [loginId, setLoginId] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    setError('');
  }, [isSlugRoute, labInfo?.labId]);

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    const cleanedLogin = loginId.trim();
    if (!cleanedLogin || !cleanedLogin.includes('.')) {
      setError(`Please enter your login ID in labcode.usercode format (e.g. ${labInfo?.labCode || 'nat100'}.sruj100)`);
      return;
    }
    setLoading(true);
    setError('');

    try {
      const res = await adminLogin(cleanedLogin, password);
      if (res && res.token) {
        if (labInfo?.labId) {
          if (res.lab?.labId && Number(res.lab.labId) !== Number(labInfo.labId)) {
            setError(`Entered lab code belongs to ${res.lab.labName || 'another lab'}, not ${labInfo.labName || 'this laboratory'}.`);
            setLoading(false);
            return;
          }
          const mappedLabs = await getLabsWithToken(res.token);
          if (Array.isArray(mappedLabs) && mappedLabs.length > 0) {
            const hasAccess = mappedLabs.some((l) => Number(l.labId) === Number(labInfo.labId));
            if (!hasAccess) {
              setError(`Your admin account is not assigned to ${labInfo.labName || 'this laboratory'}.`);
              setLoading(false);
              return;
            }
          }
        }
        localStorage.setItem('adminToken', res.token);
        localStorage.setItem('adminUser', JSON.stringify(res.admin || DEFAULT_ADMIN_USER));
        onLoginSuccess(res.admin || DEFAULT_ADMIN_USER, res.token);
      } else {
        setError('Invalid credentials or unauthorized');
      }
    } catch (err) {
      console.warn('Backend login warning:', err);
      const errMsg = err.message || (typeof err === 'string' ? err : 'Authentication failed');
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const brandName = labInfo?.labName || 'NationalsLab';
  const brandLogo = labInfo?.logoUrl || '/nationals_2.png';
  const exampleHint = `${labInfo?.labCode || 'nat100'}.sruj100`;

  return (
    <div className="admin-login-wrapper">
      <div className="admin-login-card">
        <div className="admin-login-brand">
          <img
            src={brandLogo}
            alt={brandName}
            style={{ maxHeight: '64px', maxWidth: '180px', objectFit: 'contain' }}
            onError={(e) => { e.currentTarget.src = '/nationals_2.png'; }}
          />
          <h2>{brandName} Admin Portal</h2>
          <p>
            {labInfo?.labCode ? `Lab Code: ${labInfo.labCode.toUpperCase()} • ` : labInfo?.labId ? `Lab ID: ${labInfo.labId} • ` : ''}
            Sign in with your <strong>labcode.usercode</strong> &amp; password
          </p>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 14px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleLogin}>
          <div className="admin-form-group" style={{ marginBottom: '1rem' }}>
            <label>Lab &amp; User Code (labcode.usercode)</label>
            <input
              type="text"
              className="admin-form-input"
              required
              autoComplete="username"
              placeholder={exampleHint}
              value={loginId}
              onChange={(e) => setLoginId(e.target.value)}
            />
          </div>

          <div className="admin-form-group" style={{ marginBottom: '1.5rem' }}>
            <label>Password</label>
            <input
              type="password"
              className="admin-form-input"
              placeholder="Enter your admin password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button
            type="submit"
            className="btn-admin-action btn-primary-action"
            style={{ width: '100%', justifyContent: 'center', padding: '12px' }}
            disabled={loading}
          >
            {loading ? 'Authenticating…' : '🔐 Sign In to Admin Portal'}
          </button>
        </form>
      </div>
    </div>
  );
};

export default AdminLogin;
