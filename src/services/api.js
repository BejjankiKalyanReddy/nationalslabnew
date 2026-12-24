// API service layer for NationalsLab frontend
// Connects to the HealthCall Spring Boot backend

const rawBaseUrl = process.env.REACT_APP_API_URL || 'http://localhost:8080';
const BASE_URL = rawBaseUrl.trim().replace(/\/+$/, '');

// NationalsLab's lab ID in the backend system
const rawLabId = process.env.REACT_APP_LAB_ID;
const LAB_ID = parseInt(rawLabId && rawLabId !== '123459' && rawLabId !== '1' ? rawLabId : '440287');

// NationalsLab verified admin JWT token (HS256 signed with backend secret for Admin 14441)
export const DEFAULT_ADMIN_TOKEN =
  'eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJrQGdtYWlsLmNvbSIsInVzZXJJZCI6MTQ0NDEsImlhdCI6MTc5MjA2MTUzMSwiZXhwIjoxODIzNTk3NTMxfQ.sDffe9U160bGxepk2vuEKaJpLc7WnJhhVVI_viFHi80';

export const DEFAULT_ADMIN_USER = {
  adminId: 14441,
  adminName: 'NationalsLab Operations Manager',
  adminEmail: 'admin@nationalslab.com',
  adminMobileNumber: '9988776655',
  approvalStatus: 'APPROVED',
};

// Helper to check if a JWT string is expired
export const isJwtExpired = (token) => {
  if (!token || !token.includes('.') || token.split('.').length !== 3) return true;
  try {
    const base64Url = token.split('.')[1];
    const base64 = base64Url.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const payload = JSON.parse(atob(padded));
    if (payload && typeof payload.exp === 'number') {
      return payload.exp * 1000 <= Date.now();
    }
    return false;
  } catch {
    return true;
  }
};

// Helper to get auth headers (checks admin token first if present, then regular auth token)
const getAuthHeaders = () => {
  const adminToken = localStorage.getItem('adminToken');
  if (adminToken) {
    if (isJwtExpired(adminToken)) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('admin-session-expired'));
      }
      return {};
    }
    return { Authorization: `Bearer ${adminToken}` };
  }
  const token = localStorage.getItem('authToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
};


// Generic request helper
const request = async (method, path, body = null, params = null) => {
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const url = new URL(`${BASE_URL}${cleanPath}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => {
      if (v !== null && v !== undefined) url.searchParams.append(k, v);
    });
  }

  const options = {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...getAuthHeaders(),
    },
  };
  if (body) options.body = JSON.stringify(body);

  const res = await fetch(url.toString(), options);
  if (!res.ok) {
    let errorText = '';
    try { errorText = await res.text(); } catch (_) { }
    if (res.status === 401 && localStorage.getItem('adminToken') && !cleanPath.includes('/lab-admin/login')) {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('admin-session-expired'));
      }
    }
    throw { status: res.status, message: errorText || res.statusText };
  }
  const text = await res.text();
  try { return text ? JSON.parse(text) : null; } catch (_) { return text; }
};

// ─── Auth / User ────────────────────────────────────────────────────────────

export const loginWithPassword = (phone, password) =>
  request('POST', '/api/user/login-password', null, { phone, password });

export const signupWithPassword = (fullname, mobile_number, email, password) =>
  request('POST', '/api/user/signup-password', { fullname, mobile_number, email, password });

export const getUserById = (id) =>
  request('GET', `/api/user/get/${id}`);

export const updateUser = (user) =>
  request('PUT', '/api/user/update', user);

// ─── Tests ───────────────────────────────────────────────────────────────────

export const getTestsByLab = (labId = LAB_ID) =>
  request('GET', `/api/test/get-by-lab/${labId}`);

export const searchTests = (name) =>
  request('GET', '/api/test/search', null, { name });

// ─── Time Slots ──────────────────────────────────────────────────────────────

export const getAvailableSlots = (labId = LAB_ID) =>
  request('GET', `/api/timeslots/customer/lab/${labId}/available`);

export const getAvailableSlotsByDate = (date, labId = LAB_ID) =>
  request('GET', `/api/timeslots/customer/lab/${labId}/date`, null, { date });

// ─── Orders ──────────────────────────────────────────────────────────────────

export const createOrder = (order) =>
  request('POST', '/api/orders/create', order);

export const getOrdersByUser = (userId) =>
  request('GET', `/api/orders/user/${userId}`);

export const getOrderById = (orderId) =>
  request('GET', `/api/orders/${orderId}`);

// ─── Addresses ───────────────────────────────────────────────────────────────

export const getAddressesByUser = (userId) =>
  request('GET', '/api/user-address/get-by-user', null, { id: userId });

export const createAddress = (address) =>
  request('POST', '/api/user-address/', address);

export const updateAddress = (address) =>
  request('PUT', '/api/user-address/update', address);

export const deleteAddress = (addressId) =>
  request('DELETE', '/api/user-address/delete', null, { addressId });

// ─── Family Profiles ─────────────────────────────────────────────────────────

export const getFamilyProfiles = (userId) =>
  request('GET', '/api/family-profiles/get-by-user', null, { id: userId });

export const createFamilyProfile = (profile) =>
  request('POST', '/api/family-profiles/', profile);

export const updateFamilyProfile = (profile) =>
  request('PUT', '/api/family-profiles/update', profile);

export const deleteFamilyProfile = (id) =>
  request('DELETE', '/api/family-profiles/delete', null, { id });

// ─── File Upload / Prescription ──────────────────────────────────────────────

export const uploadFile = async (file, folder = 'prescriptions', customFilename = null) => {
  const formData = new FormData();
  if (customFilename && typeof File !== 'undefined' && file instanceof File) {
    try {
      const renamedFile = new File([file], customFilename, { type: file.type });
      formData.append('file', renamedFile);
    } catch {
      formData.append('file', file);
    }
    formData.append('customFilename', customFilename);
  } else {
    formData.append('file', file);
    if (customFilename) formData.append('customFilename', customFilename);
  }
  if (folder) formData.append('folder', folder);
  const token = localStorage.getItem('adminToken') || localStorage.getItem('superAdminToken') || localStorage.getItem('authToken');
  const res = await fetch(`${BASE_URL}/api/upload`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(errText || 'File upload failed');
  }
  return await res.json();
};

// ─── Pincode & Lab Locations ─────────────────────────────────────────────────

export const checkPincodeService = (pincode) =>
  request('GET', `/api/test/bypincode/${pincode}`);

export const getLabLocationsByLabId = (labId = LAB_ID) =>
  request('GET', `/api/lab-locations/bylabid/${labId}`);

export const getLabLocationsByPincode = (pincode) =>
  request('GET', `/api/lab-locations/bypincode/${pincode}`);

// ─── Lab Info ─────────────────────────────────────────────────────────────────

export const getLabById = (labId = LAB_ID) =>
  request('GET', '/api/lab/labbyid', null, { id: labId });

export const getLabBySlug = (slug) =>
  request('GET', `/api/lab/byslug/${encodeURIComponent(slug)}`);

export const getAllLabs = () =>
  request('GET', '/api/lab/');

export const getLabByAdminToken = () =>
  request('GET', '/api/lab/labbyadmin');

export const getLabsWithToken = async (token) => {
  const res = await fetch(`${BASE_URL}/api/lab/labbyadmin`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) return [];
  const data = await res.json().catch(() => []);
  return Array.isArray(data) ? data : [];
};

// ─── Super Admin APIs ────────────────────────────────────────────────────────
export const superAdminLogin = (email, password) =>
  request('POST', '/api/superadmin/login', null, { email, password });

export const getSuperAdminLabs = () =>
  request('GET', '/api/superadmin/labs');

export const getSuperAdminAdmins = () =>
  request('GET', '/api/superadmin/admins');

export const getSuperAdminMappings = () =>
  request('GET', '/api/superadmin/mappings');

export const createSuperAdminLab = (payload) =>
  request('POST', '/api/superadmin/labs/create', payload);

export const updateSuperAdminLabBranding = (labId, payload) =>
  request('PUT', `/api/superadmin/labs/${labId}/branding`, payload);

export const verifySuperAdminLab = (labId, status) =>
  request('PUT', '/api/superadmin/verify-lab', null, { labId, status });

export const createSuperAdminAdmin = (payload) =>
  request('POST', '/api/superadmin/create-admin', payload);

export const verifySuperAdminAdmin = (adminId, status) =>
  request('PUT', '/api/superadmin/verify-admin', null, { adminId, status });

export const assignAdminToLab = (adminId, labId) =>
  request('POST', '/api/superadmin/assign-admin', null, { adminId, labId });

export const unassignAdminFromLab = (adminId, labId) =>
  request('DELETE', '/api/superadmin/unassign-admin', null, { adminId, labId });

export const deleteSuperAdminLab = (labId) =>
  request('DELETE', `/api/superadmin/labs/${labId}`);

export const updateSuperAdminAdmin = (adminPayload) =>
  request('PUT', '/api/lab-admin/update', adminPayload);

export const deleteSuperAdminAdmin = (adminId) =>
  request('DELETE', `/api/lab-admin/delete/${adminId}`);

export const changeSuperAdminPassword = (payload) =>
  request('PUT', '/api/superadmin/change-password', payload);

export const resetSuperAdminAdminPassword = (adminId, newPassword) =>
  request('PUT', `/api/superadmin/admins/${adminId}/reset-password`, { newPassword });

export const lookupUserByMobile = (mobile) =>
  request('GET', '/api/user/lookup-by-mobile', null, { mobile });

export const updateLabInvoiceTemplate = async (labId = LAB_ID, templateUrl = '') => {
  const token = localStorage.getItem('adminToken');
  if (!token || isJwtExpired(token)) {
    const err = new Error('Your admin session has expired. Please sign in again.');
    err.isSessionExpired = true;
    throw err;
  }
  const url = new URL(`${BASE_URL}/api/lab/update-template`);
  url.searchParams.append('labId', String(labId));
  const res = await fetch(url.toString(), {
    method: 'PUT',
    headers: {
      'Content-Type': 'text/plain',
      Authorization: `Bearer ${token}`,
    },
    body: templateUrl || '',
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    if (res.status === 401 || /expired|jwt expired/i.test(errText)) {
      const err = new Error('Your admin session has expired. Please sign in again.');
      err.isSessionExpired = true;
      throw err;
    }
    throw new Error(errText || 'Failed to update lab invoice template');
  }
  return await res.json();
};

export const uploadLabInvoiceTemplate = async (labId = LAB_ID, file) => {
  const ext = file?.name?.includes('.') ? file.name.split('.').pop().toLowerCase() : 'png';
  const ts = Date.now();
  const uploaded = await uploadFile(file, 'invoices', `invoice_${labId}_${ts}.${ext}`);
  const fileUrl = uploaded?.url || uploaded?.fileUrl || '';
  if (!fileUrl) {
    throw new Error('Invoice template upload did not return a URL');
  }
  return await updateLabInvoiceTemplate(labId, fileUrl);
};

export const updateLabReportChrome = (labId = LAB_ID, payload = {}) =>
  request('PUT', '/api/lab/update-report-chrome', payload, { labId });

export const uploadLabReportChromeFile = async (labId = LAB_ID, kind = 'header', file) => {
  const ext = file?.name?.includes('.') ? file.name.split('.').pop().toLowerCase() : 'png';
  const folder = kind === 'footer' ? 'report_footers' : 'report_headers';
  const customFilename = `report_${kind}_lab_${labId}_${Date.now()}.${ext}`;
  const uploaded = await uploadFile(file, folder, customFilename);
  const url = uploaded?.url || uploaded?.fileUrl || '';
  if (!url) {
    throw new Error(`Report ${kind} upload did not return a URL`);
  }
  return await updateLabReportChrome(
    labId,
    kind === 'footer' ? { reportFooterUrl: url } : { reportHeaderUrl: url }
  );
};

// ─── Lab Admin Authentication ────────────────────────────────────────────────
export const adminLogin = (loginId, password) =>
  request('GET', '/api/lab-admin/login', null, { loginId, password });

export const adminSignup = (payload) =>
  request('POST', '/api/lab-admin/signup', payload);

export const getLabAdminByToken = () =>
  request('GET', '/api/lab-admin/getbytoken');

export const changeOwnAdminPassword = (currentPassword, newPassword) =>
  request('PUT', '/api/lab-admin/change-password', { currentPassword, newPassword });

// ─── Admin Orders Management ─────────────────────────────────────────────────
export const getOrdersByLab = (labId = LAB_ID) =>
  request('GET', `/api/orders/lab/${labId}`);

export const adminUpdateOrder = (orderId, orderPayload) =>
  request('PUT', `/api/orders/admin-update/${orderId}`, orderPayload);

export const updateOrderStatus = (orderId, status, agentName = null, agentPhone = null, reportUrl = null) =>
  request('PUT', '/api/orders/update-status', null, {
    orderId,
    status,
    ...(agentName ? { agentName } : {}),
    ...(agentPhone ? { agentPhone } : {}),
    ...(reportUrl ? { reportUrl } : {}),
  });

export const confirmOrderPayment = (orderId, collectedBy = 'LAB_ADMIN', amount = null, paymentMode = null) =>
  request('PUT', '/api/orders/confirm-payment', null, {
    orderId,
    collectedBy,
    ...(amount !== null && amount !== undefined ? { amount } : {}),
    ...(paymentMode ? { paymentMode } : {}),
  });

export const verifyOrderOtp = (orderId, otp) =>
  request('POST', '/api/orders/verify-otp', null, { orderId, otp });

export const rescheduleOrder = (orderId, slotDate, slotTime, slotId = null) =>
  request('PUT', '/api/orders/reschedule', null, {
    orderId,
    slotDate,
    slotTime,
    ...(slotId ? { slotId } : {}),
  });

// ─── Admin Test Catalog Management ──────────────────────────────────────────
export const createTest = (test) =>
  request('POST', '/api/test/create', test);

export const updateTest = (test) =>
  request('PUT', '/api/test/update', test);

export const deleteTest = (testId) =>
  request('DELETE', `/api/test/delete/${testId}`);

export const bulkUploadTests = async (file, labId = LAB_ID) => {
  const formData = new FormData();
  formData.append('file', file);
  formData.append('labId', String(labId));

  const token = localStorage.getItem('adminToken');
  const res = await fetch(`${BASE_URL}/api/test/bulk-upload`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });

  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
      window.dispatchEvent(new Event('admin-session-expired'));
    }
    let errorText = '';
    try { errorText = await res.text(); } catch (_) { }
    throw new Error(errorText || 'Bulk upload failed');
  }

  return await res.json();
};

// ─── Admin Time Slots Management ─────────────────────────────────────────────
export const getAdminSlots = (labId = LAB_ID) =>
  request('GET', `/api/timeslots/admin/lab/${labId}`);

export const createBatchSlots = (batchPayload) =>
  request('POST', '/api/timeslots/admin/create-batch', batchPayload);

export const deleteAdminSlot = (slotId) =>
  request('DELETE', `/api/timeslots/admin/${slotId}`);

// ─── Admin Agents (Phlebotomists) Management ─────────────────────────────────
export const getAgentsByLab = (labId = LAB_ID) =>
  request('GET', `/api/agents/admin/lab/${labId}`);

export const approveAgent = (agentId, approve = true) =>
  request('PUT', '/api/agents/admin/approve', null, { agentId, approve });

export const createAgent = (agent) =>
  request('POST', '/api/agents/admin/create', agent);

export const updateAgent = (agent) =>
  request('PUT', '/api/agents/admin/update', agent);

export const deleteAgent = (agentId) =>
  request('DELETE', `/api/agents/admin/${agentId}`);

// ─── Admin Lab Locations & Pincodes ──────────────────────────────────────────
export const createLabLocation = (location) =>
  request('POST', '/api/lab-locations/create', location);

export const updateLabLocation = (location) =>
  request('PUT', '/api/lab-locations/update', location);

export const deleteLabLocation = (locationId) =>
  request('PUT', `/api/lab-locations/delete/${locationId}`);

// ─── Admin Promotional Banners ───────────────────────────────────────────────
export const getBannersByLab = (labId = LAB_ID) =>
  request('GET', `/api/banners/lab/${labId}`);

export const createBanner = (banner) =>
  request('POST', '/api/banners/create', banner);

export const deleteBanner = (bannerId) =>
  request('DELETE', `/api/banners/delete/${bannerId}`);

// ─── Lab Report Templates & PDF Report Generation ───────────────────────────
export const uploadReportTemplate = async (testId, file, templateMode = 'FULL_TEMPLATE') => {
  const formData = new FormData();
  formData.append('file', file);
  if (templateMode) formData.append('templateMode', templateMode);
  const token = localStorage.getItem('adminToken');
  const res = await fetch(`${BASE_URL}/api/report-templates/upload/${testId}`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: formData,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && typeof window !== 'undefined') {
      localStorage.removeItem('adminToken');
      localStorage.removeItem('adminUser');
      window.dispatchEvent(new Event('admin-session-expired'));
    }
    throw new Error(data.error || 'Template PDF upload failed');
  }
  return data;
};

export const getReportTemplateByTest = (testId) =>
  request('GET', `/api/report-templates/test/${testId}`);

export const getReportTemplatesByLab = (labId = LAB_ID) =>
  request('GET', `/api/report-templates/lab/${labId}`);

export const updateReportTemplateFields = (testId, payload) =>
  request('PUT', `/api/report-templates/fields/${testId}`, payload);

export const deleteReportTemplate = (testId) =>
  request('DELETE', `/api/report-templates/test/${testId}`);

export const rescanReportTemplate = (testId) =>
  request('POST', `/api/report-templates/rescan/${testId}`);

export const getOrderReportSchema = (orderId) =>
  request('GET', `/api/report-templates/order/${orderId}`);

export const generateOrderReport = (orderId, payload) =>
  request('POST', `/api/reports/generate/${orderId}`, payload);

export const getTemplatePreviewUrl = (testId, page = 1, cacheBust = '') =>
  `${BASE_URL}/api/report-templates/preview/${testId}/${page}${cacheBust ? `?v=${cacheBust}` : ''}`;

export const getOrderInvoiceUrl = (orderId) =>
  `${BASE_URL}/api/orders/${orderId}/invoice`;

export const downloadOrderInvoice = async (orderId) => {
  const token = localStorage.getItem('adminToken') || localStorage.getItem('superAdminToken') || localStorage.getItem('authToken');
  const res = await fetch(`${BASE_URL}/api/orders/${orderId}/invoice`, {
    method: 'GET',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(errText || 'Could not download invoice PDF');
  }
  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const match = /filename="?([^";]+)"?/i.exec(disp);
  const filename = match ? match[1] : `invoice_${orderId}.pdf`;

  const url = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

export const shareOrderPdfOnWhatsApp = async ({
  orderId,
  mobile,
  fullname = 'Patient',
  labName = 'NationalsLab',
  type = 'invoice',
  reportUrl = null,
}) => {
  const targetUrl =
    type === 'report'
      ? reportUrl
      : `${BASE_URL}/api/orders/${orderId}/invoice`;

  if (!targetUrl) {
    throw new Error('PDF file is not available yet.');
  }

  const token = localStorage.getItem('adminToken') || localStorage.getItem('superAdminToken') || localStorage.getItem('authToken');
  const res = await fetch(targetUrl, {
    method: 'GET',
    headers: token && type === 'invoice' ? { Authorization: `Bearer ${token}` } : {},
  });
  if (!res.ok) {
    throw new Error(`Could not fetch ${type} PDF file.`);
  }

  const blob = await res.blob();
  const disp = res.headers.get('content-disposition') || '';
  const dispMatch = /filename="?([^";]+)"?/i.exec(disp);
  const urlName = type === 'report' ? targetUrl.split('/').pop()?.split('?')[0] : null;
  const filename =
    (dispMatch && dispMatch[1]) ||
    urlName ||
    `${type}_${orderId}.pdf`;

  const pdfFile = new File([blob], filename, { type: 'application/pdf' });
  const docLabel = type === 'report' ? 'Diagnostic Lab Report PDF' : 'Diagnostic Invoice PDF';

  if (typeof navigator !== 'undefined' && navigator.share && navigator.canShare) {
    try {
      if (navigator.canShare({ files: [pdfFile] })) {
        await navigator.share({
          files: [pdfFile],
          title: `${docLabel} - Order #${orderId}`,
          text: `Hello ${fullname}, please find your ${docLabel} for Order #${orderId} (${labName}) attached.`,
        });
        return { method: 'native-share', filename };
      }
    } catch (shareErr) {
      if (shareErr?.name === 'AbortError') {
        return { method: 'cancelled', filename };
      }
    }
  }

  const blobUrl = window.URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = blobUrl;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(blobUrl);

  const digits = String(mobile || '').replace(/\D/g, '');
  if (digits.length >= 10) {
    const intl = digits.length === 10 ? `91${digits}` : digits;
    const msg = `Hello ${fullname}, please find your ${docLabel} for Order #${orderId} (${labName}) attached.`;
    window.open(`https://wa.me/${intl}?text=${encodeURIComponent(msg)}`, '_blank', 'noopener,noreferrer');
  }

  return { method: 'download-and-chat', filename };
};

export { BASE_URL, LAB_ID };


