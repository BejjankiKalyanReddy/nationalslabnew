/**
 * Shared utilities for patient Age (Years / Months / Days) and Date of Birth (DOB).
 */

export const calcAgeFromDob = (dobStr) => {
  if (!dobStr) return { ageYears: '', ageMonths: '', ageDays: '' };
  const parts = String(dobStr).trim().split('-');
  if (parts.length !== 3) return { ageYears: '', ageMonths: '', ageDays: '' };
  const y0 = parseInt(parts[0], 10);
  const m0 = parseInt(parts[1], 10) - 1;
  const d0 = parseInt(parts[2], 10);
  const birth = new Date(y0, m0, d0);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  if (isNaN(birth.getTime()) || birth > today) {
    return { ageYears: '', ageMonths: '', ageDays: '' };
  }

  let years = today.getFullYear() - birth.getFullYear();
  let months = today.getMonth() - birth.getMonth();
  let days = today.getDate() - birth.getDate();

  if (days < 0) {
    months -= 1;
    const prevMonthLastDay = new Date(today.getFullYear(), today.getMonth(), 0).getDate();
    days += prevMonthLastDay;
  }
  if (months < 0) {
    years -= 1;
    months += 12;
  }

  return {
    ageYears: String(Math.max(0, years)),
    ageMonths: String(Math.max(0, months)),
    ageDays: String(Math.max(0, days)),
  };
};

export const extractAgeFields = (src = {}) => {
  const dob = src?.dob ? String(src.dob).slice(0, 10) : '';
  const hasExplicitParts =
    (src?.ageYears !== null && src?.ageYears !== undefined) ||
    (src?.ageMonths !== null && src?.ageMonths !== undefined) ||
    (src?.ageDays !== null && src?.ageDays !== undefined);

  if (hasExplicitParts) {
    return {
      ageMode: dob ? 'dob' : 'age',
      dob,
      ageYears:
        src.ageYears !== null && src.ageYears !== undefined
          ? String(src.ageYears)
          : src.age !== null && src.age !== undefined
          ? String(src.age)
          : '',
      ageMonths:
        src.ageMonths !== null && src.ageMonths !== undefined ? String(src.ageMonths) : '',
      ageDays:
        src.ageDays !== null && src.ageDays !== undefined ? String(src.ageDays) : '',
    };
  }

  if (dob) {
    const calc = calcAgeFromDob(dob);
    return { ageMode: 'dob', dob, ...calc };
  }

  const yrs =
    src?.age !== null && src?.age !== undefined && src?.age !== '' ? String(src.age) : '';
  return {
    ageMode: 'age',
    dob: '',
    ageYears: yrs,
    ageMonths: '',
    ageDays: '',
  };
};

export const buildAgePayload = ({ dob, ageYears, ageMonths, ageDays }) => {
  const cleanDob = dob && String(dob).trim() ? String(dob).trim() : null;
  const computed = cleanDob && ageYears === '' && ageMonths === '' && ageDays === ''
    ? calcAgeFromDob(cleanDob)
    : { ageYears, ageMonths, ageDays };

  const y = computed.ageYears !== '' && computed.ageYears !== null && computed.ageYears !== undefined
    ? Math.max(0, parseInt(computed.ageYears, 10))
    : null;
  const m = computed.ageMonths !== '' && computed.ageMonths !== null && computed.ageMonths !== undefined
    ? Math.max(0, parseInt(computed.ageMonths, 10))
    : null;
  const d = computed.ageDays !== '' && computed.ageDays !== null && computed.ageDays !== undefined
    ? Math.max(0, parseInt(computed.ageDays, 10))
    : null;

  const hasAnyPart = y !== null || m !== null || d !== null;
  const fallbackYears = y !== null ? y : hasAnyPart ? 0 : null;

  return {
    dob: cleanDob,
    ageYears: !isNaN(y) ? y : null,
    ageMonths: !isNaN(m) ? m : null,
    ageDays: !isNaN(d) ? d : null,
    age: !isNaN(fallbackYears) ? fallbackYears : null,
  };
};

export const formatAgeDisplay = (src = {}) => {
  if (!src) return '';
  const { dob, ageYears, ageMonths, ageDays } = extractAgeFields(src);
  const y = parseInt(ageYears || '0', 10) || 0;
  const m = parseInt(ageMonths || '0', 10) || 0;
  const d = parseInt(ageDays || '0', 10) || 0;
  if (ageYears === '' && ageMonths === '' && ageDays === '' && !dob) return '';
  if (m === 0 && d === 0) return `${y} Yrs`;
  const parts = [];
  if (y > 0) parts.push(`${y}Y`);
  if (m > 0) parts.push(`${m}M`);
  if (d > 0) parts.push(`${d}D`);
  return parts.length > 0 ? parts.join(' ') : '0 Days';
};
