import React, { useState, useEffect } from 'react';
import { adminLogin, getLabsWithToken, DEFAULT_ADMIN_USER } from '../services/api';

const AdminLogin = ({ onLoginSuccess, labInfo = null, isSlugRoute = false }) => {
  const [email, setEmail] = useState(isSlugRoute ? '' : 'admin@nationalslab.com');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (isSlugRoute) {
      setEmail('');
    }
  }, [isSlugRoute, labInfo?.labId]);

  const handleLogin = async (e) => {
    if (e) e.preventDefault();
    if (!email.trim()) {
      setError('Please enter your admin email');
      return;
    }
    setLoading(true);
    setError('');

    try {
      const res = await adminLogin(email.trim(), password);
      if (res && res.token) {
        if (labInfo?.labId) {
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
            {labInfo?.labId ? `Lab ID: ${labInfo.labId} • ` : ''}
            Sign in to manage orders, tests, phlebotomists, and lab operations
          </p>
        </div>

        {error && (
          <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '10px 14px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '1rem' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleLogin}>
          <div className="admin-form-group" style={{ marginBottom: '1rem' }}>
            <label>Admin Email</label>
            <input
              type="email"
              className="admin-form-input"
              required
              placeholder={isSlugRoute ? 'admin@yourlab.com' : 'admin@nationalslab.com'}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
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
