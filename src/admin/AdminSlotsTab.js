import React, { useState, useEffect, useMemo } from 'react';
import { getAdminSlots, createBatchSlots, deleteAdminSlot, LAB_ID } from '../services/api';

const TIME_WINDOW_MAP = {
  '6 AM - 8 AM': { start: '06:00:00', end: '08:00:00' },
  '8 AM - 10 AM': { start: '08:00:00', end: '10:00:00' },
  '7 AM - 10 AM': { start: '07:00:00', end: '10:00:00' },
  '9 AM - 11 AM': { start: '09:00:00', end: '11:00:00' },
  '10 AM - 1 PM': { start: '10:00:00', end: '13:00:00' },
  '11 AM - 1 PM': { start: '11:00:00', end: '13:00:00' },
  '1 PM - 4 PM': { start: '13:00:00', end: '16:00:00' },
  '2 PM - 4 PM': { start: '14:00:00', end: '16:00:00' },
  '4 PM - 6 PM': { start: '16:00:00', end: '18:00:00' },
  '4 PM - 7 PM': { start: '16:00:00', end: '19:00:00' },
  '7 PM - 9 PM': { start: '19:00:00', end: '21:00:00' },
};

const parseTimeWindow = (str) => {
  if (TIME_WINDOW_MAP[str]) return TIME_WINDOW_MAP[str];
  const parts = str.split('-').map((s) => s.trim());
  const to24 = (tStr) => {
    const match = tStr.match(/(\d+)(?::(\d+))?\s*(AM|PM)?/i);
    if (!match) return '09:00:00';
    let h = parseInt(match[1], 10);
    const m = match[2] || '00';
    const ampm = (match[3] || '').toUpperCase();
    if (ampm === 'PM' && h < 12) h += 12;
    if (ampm === 'AM' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}:00`;
  };
  return {
    start: parts[0] ? to24(parts[0]) : '09:00:00',
    end: parts[1] ? to24(parts[1]) : '11:00:00',
  };
};

const formatSlotTime = (s) => {
  if (s.slotTime) return s.slotTime;
  if (s.startTime && s.endTime) {
    const fmt = (t) => {
      const parts = t.split(':');
      let h = parseInt(parts[0], 10);
      const m = parts[1] || '00';
      const ampm = h >= 12 ? 'PM' : 'AM';
      h = h % 12;
      if (h === 0) h = 12;
      return `${h}${m !== '00' ? ':' + m : ''} ${ampm}`;
    };
    return `${fmt(s.startTime)} - ${fmt(s.endTime)}`;
  }
  return 'Operational Window';
};

const getTodayIso = () => {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

const AdminSlotsTab = ({ currentLab = null, orders = [] }) => {
  const todayStr = getTodayIso();
  const [slots, setSlots] = useState([]);
  const [loading, setLoading] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [showPastSlots, setShowPastSlots] = useState(false);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [calendarMonth, setCalendarMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [modalOpen, setModalOpen] = useState(false);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState('');

  // Batch slot form
  const [batchDates, setBatchDates] = useState([]);
  const [selectedTimes, setSelectedTimes] = useState([
    '7 AM - 10 AM',
    '10 AM - 1 PM',
    '1 PM - 4 PM',
    '4 PM - 7 PM',
  ]);

  const labId = currentLab?.labId || LAB_ID;

  const standardTimes = [
    '6 AM - 8 AM',
    '8 AM - 10 AM',
    '7 AM - 10 AM',
    '10 AM - 1 PM',
    '1 PM - 4 PM',
    '4 PM - 7 PM',
    '7 PM - 9 PM',
  ];

  const loadSlots = async () => {
    setLoading(true);
    try {
      const data = await getAdminSlots(labId);
      const list = Array.isArray(data) ? data : [];
      setSlots(list);

      // Snap selectedDate to today if it has slots, else nearest upcoming date with slots
      const upcomingDates = Array.from(
        new Set(list.map((s) => s.slotDate).filter((d) => d && d >= todayStr))
      ).sort();
      if (upcomingDates.length > 0 && !upcomingDates.includes(selectedDate)) {
        const pick = upcomingDates.includes(todayStr) ? todayStr : upcomingDates[0];
        setSelectedDate(pick);
        const dt = new Date(pick + 'T00:00:00');
        setCalendarMonth(new Date(dt.getFullYear(), dt.getMonth(), 1));
      }
    } catch (err) {
      console.warn('Error loading slots:', err);
      setSlots([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSlots();
  }, [labId]);

  const getNext14Days = () => {
    const list = [];
    for (let i = 0; i < 14; i++) {
      const d = new Date();
      d.setDate(d.getDate() + i);
      const y = d.getFullYear();
      const m = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      list.push(`${y}-${m}-${day}`);
    }
    return list;
  };

  const handleToggleTime = (time) => {
    if (selectedTimes.includes(time)) {
      setSelectedTimes(selectedTimes.filter((t) => t !== time));
    } else {
      setSelectedTimes([...selectedTimes, time]);
    }
  };

  const handleToggleDate = (date) => {
    if (batchDates.includes(date)) {
      setBatchDates(batchDates.filter((d) => d !== date));
    } else {
      setBatchDates([...batchDates, date]);
    }
  };

  const handleSelectAllNext7Days = () => {
    setBatchDates(getNext14Days().slice(0, 7));
  };

  const handleCreateBatch = async (e) => {
    e.preventDefault();
    if (batchDates.length === 0) {
      setError('Please select at least one date');
      return;
    }
    if (selectedTimes.length === 0) {
      setError('Please select at least one time window');
      return;
    }

    setActionLoading(true);
    setError('');

    const batchList = [];
    batchDates.forEach((date) => {
      selectedTimes.forEach((time) => {
        const parsed = parseTimeWindow(time);
        batchList.push({
          labId: labId,
          slotDate: date,
          startTime: parsed.start,
          endTime: parsed.end,
          available: true,
          maxBookings: 10,
        });
      });
    });

    try {
      await createBatchSlots(batchList);
      setModalOpen(false);
      if (batchDates[0]) {
        setSelectedDate(batchDates[0]);
      }
      loadSlots();
    } catch (err) {
      setError(err.message || 'Failed to create slot batch');
    } finally {
      setActionLoading(false);
    }
  };

  const handleDeleteSlot = async (slotId) => {
    if (!window.confirm('Delete this collection slot?')) return;
    try {
      await deleteAdminSlot(slotId);
      loadSlots();
    } catch (err) {
      alert(err.message || 'Failed to delete slot');
    }
  };

  const handleBulkDeletePastSlots = async () => {
    const pastSlots = slots.filter((s) => s.slotDate && s.slotDate < todayStr);
    if (pastSlots.length === 0) return;
    if (!window.confirm(`Delete all ${pastSlots.length} outdated past slots (before ${todayStr})?`)) return;
    setBulkDeleting(true);
    try {
      await Promise.allSettled(pastSlots.map((s) => deleteAdminSlot(s.slotId)));
      await loadSlots();
    } finally {
      setBulkDeleting(false);
    }
  };

  const handleClearSelectedDateSlots = async () => {
    if (selectedDateSlots.length === 0) return;
    if (!window.confirm(`Delete all ${selectedDateSlots.length} slots on ${selectedDate}?`)) return;
    setBulkDeleting(true);
    try {
      await Promise.allSettled(selectedDateSlots.map((s) => deleteAdminSlot(s.slotId)));
      await loadSlots();
    } finally {
      setBulkDeleting(false);
    }
  };

  const getSlotBookedCount = (s) => {
    const slotLabel = formatSlotTime(s).trim().toLowerCase();
    return (orders || []).filter((o) => {
      if ((o?.orderStatus || '').toLowerCase() === 'cancelled') return false;
      if (o?.slotId && s?.slotId && Number(o.slotId) === Number(s.slotId)) return true;
      return (
        !o?.slotId &&
        o?.slotDate === s.slotDate &&
        String(o?.slotTime || '').trim().toLowerCase() === slotLabel
      );
    }).length;
  };

  // Visible slots filter out outdated dates (< todayStr) by default
  const visibleSlots = useMemo(() => {
    if (showPastSlots) return slots;
    return slots.filter((s) => !s.slotDate || s.slotDate >= todayStr);
  }, [slots, showPastSlots, todayStr]);

  // Count slots per date for calendar badges
  const slotCountByDate = useMemo(() => {
    const map = {};
    visibleSlots.forEach((s) => {
      if (!s.slotDate) return;
      map[s.slotDate] = (map[s.slotDate] || 0) + 1;
    });
    return map;
  }, [visibleSlots]);

  const selectedDateSlots = useMemo(() => {
    return visibleSlots
      .filter((s) => s.slotDate === selectedDate)
      .slice()
      .sort((a, b) => String(a.startTime || '').localeCompare(String(b.startTime || '')));
  }, [visibleSlots, selectedDate]);

  // Build calendar cells for calendarMonth
  const calendarCells = useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();
    const firstDayOfWeek = new Date(year, month, 1).getDay(); // 0=Sun..6=Sat
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const cells = [];
    for (let i = 0; i < firstDayOfWeek; i++) {
      cells.push(null);
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ day: d, iso });
    }
    return cells;
  }, [calendarMonth]);

  const monthTitle = calendarMonth.toLocaleDateString('en-IN', {
    month: 'long',
    year: 'numeric',
  });

  const shiftMonth = (delta) => {
    setCalendarMonth((prev) => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
  };

  const outdatedHiddenCount = slots.length - slots.filter((s) => !s.slotDate || s.slotDate >= todayStr).length;

  return (
    <div className="admin-slots-tab">
      {/* Top Action Header */}
      <div className="panel-card-header" style={{ background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0', marginBottom: '1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <h3>🗓️ Appointment Slot Calendar</h3>
            <span style={{ fontSize: '0.82rem', color: '#64748b' }}>
              Click any date on the calendar to inspect or manage slots. Outdated past slots are hidden by default.
            </span>
          </div>
          <label style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: '0.8rem',
            fontWeight: 600,
            color: '#475569',
            background: '#f8fafc',
            border: '1px solid #cbd5e1',
            borderRadius: '999px',
            padding: '5px 12px',
            cursor: 'pointer',
          }}>
            <input
              type="checkbox"
              checked={showPastSlots}
              onChange={(e) => setShowPastSlots(e.target.checked)}
            />
            Show Past Dates {outdatedHiddenCount > 0 && !showPastSlots ? `(${outdatedHiddenCount} hidden)` : ''}
          </label>
        </div>

        <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
          {outdatedHiddenCount > 0 && (
            <button
              className="btn-admin-action"
              style={{ background: '#fee2e2', color: '#991b1b', border: '1px solid #fecaca' }}
              onClick={handleBulkDeletePastSlots}
              disabled={bulkDeleting}
              title="Permanently remove all past dated slots"
            >
              {bulkDeleting ? 'Deleting...' : `🧹 Delete ${outdatedHiddenCount} Past Slots`}
            </button>
          )}
          <button className="btn-admin-action btn-secondary-action" onClick={loadSlots} disabled={bulkDeleting}>
            🔄 Refresh
          </button>
          <button
            className="btn-admin-action btn-primary-action"
            onClick={() => {
              const targetDate = selectedDate >= todayStr ? selectedDate : todayStr;
              setBatchDates([targetDate]);
              setModalOpen(true);
            }}
          >
            ➕ Generate Slot Batches
          </button>
        </div>
      </div>

      {/* Calendar + Day Slots Split Layout */}
      <div style={{ display: 'grid', gridTemplateColumns: '1.1fr 1.3fr', gap: '1.25rem', alignItems: 'start' }}>
        {/* Left: Monthly Calendar */}
        <div className="admin-panel-card" style={{ marginBottom: 0 }}>
          <div className="panel-card-header" style={{ padding: '0.9rem 1.15rem', background: '#f8fafc' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                className="btn-table-action btn-view"
                onClick={() => shiftMonth(-1)}
              >
                ◀
              </button>
              <strong style={{ fontSize: '0.98rem', color: '#0f172a', minWidth: '140px', textAlign: 'center' }}>
                {monthTitle}
              </strong>
              <button
                type="button"
                className="btn-table-action btn-view"
                onClick={() => shiftMonth(1)}
              >
                ▶
              </button>
            </div>
            <button
              type="button"
              className="btn-table-action"
              style={{ background: '#e0f2fe', color: '#0369a1' }}
              onClick={() => {
                const now = new Date();
                setCalendarMonth(new Date(now.getFullYear(), now.getMonth(), 1));
                setSelectedDate(todayStr);
              }}
            >
              Today
            </button>
          </div>

          <div style={{ padding: '1rem' }}>
            {/* Weekday headers */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px', marginBottom: '6px', textAlign: 'center' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((w) => (
                <div key={w} style={{ fontSize: '0.74rem', fontWeight: 700, color: '#64748b', padding: '4px 0' }}>
                  {w}
                </div>
              ))}
            </div>

            {/* Day grid */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gap: '6px' }}>
              {calendarCells.map((cell, idx) => {
                if (!cell) return <div key={`empty-${idx}`} />;
                const isPast = cell.iso < todayStr;
                const isDisabled = isPast && !showPastSlots;
                const isSelected = selectedDate === cell.iso;
                const isToday = cell.iso === todayStr;
                const slotCount = slotCountByDate[cell.iso] || 0;

                return (
                  <button
                    key={cell.iso}
                    type="button"
                    disabled={isDisabled}
                    onClick={() => setSelectedDate(cell.iso)}
                    style={{
                      minHeight: '58px',
                      padding: '6px 4px',
                      borderRadius: '10px',
                      border: isSelected
                        ? '2px solid #0891b2'
                        : isToday
                        ? '1.5px solid #38bdf8'
                        : slotCount > 0
                        ? '1px solid #bae6fd'
                        : '1px solid #e2e8f0',
                      background: isSelected
                        ? 'linear-gradient(135deg, #0891b2 0%, #0284c7 100%)'
                        : isDisabled
                        ? '#f8fafc'
                        : slotCount > 0
                        ? '#f0f9ff'
                        : '#ffffff',
                      color: isSelected ? '#ffffff' : isDisabled ? '#cbd5e1' : '#0f172a',
                      cursor: isDisabled ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      transition: 'all 0.15s ease',
                    }}
                  >
                    <span style={{ fontSize: '0.88rem', fontWeight: isToday || isSelected ? 800 : 600 }}>
                      {cell.day}
                    </span>
                    {slotCount > 0 ? (
                      <span style={{
                        fontSize: '0.67rem',
                        fontWeight: 700,
                        padding: '1px 6px',
                        borderRadius: '999px',
                        background: isSelected ? 'rgba(255,255,255,0.22)' : '#e0f2fe',
                        color: isSelected ? '#ffffff' : '#0369a1',
                      }}>
                        {slotCount} {slotCount === 1 ? 'slot' : 'slots'}
                      </span>
                    ) : (
                      <span style={{ fontSize: '0.65rem', color: isSelected ? '#e0f2fe' : '#cbd5e1' }}>—</span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Selected Date Slots Panel */}
        <div className="admin-panel-card" style={{ marginBottom: 0 }}>
          <div className="panel-card-header" style={{ padding: '0.9rem 1.25rem', background: '#f8fafc' }}>
            <div>
              <h3 style={{ fontSize: '1rem' }}>
                Slots for {selectedDate
                  ? new Date(selectedDate + 'T00:00:00').toLocaleDateString('en-IN', {
                      weekday: 'short',
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric',
                    })
                  : 'Selected Date'}
              </h3>
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                {selectedDateSlots.length} {selectedDateSlots.length === 1 ? 'slot' : 'slots'} configured for this date
              </span>
            </div>
            <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
              {selectedDateSlots.length > 0 && (
                <button
                  type="button"
                  className="btn-table-action btn-delete"
                  style={{ padding: '6px 10px' }}
                  onClick={handleClearSelectedDateSlots}
                  disabled={bulkDeleting}
                  title="Delete all slots for selected date"
                >
                  🗑 Clear Date ({selectedDateSlots.length})
                </button>
              )}
              <button
                type="button"
                className="btn-table-action"
                style={{ background: '#e0f2fe', color: '#0369a1', padding: '6px 12px' }}
                onClick={() => {
                  setBatchDates([selectedDate >= todayStr ? selectedDate : todayStr]);
                  setModalOpen(true);
                }}
              >
                + Add Slots for Date
              </button>
            </div>
          </div>

          {loading ? (
            <div style={{ padding: '3rem', textAlign: 'center', color: '#64748b' }}>
              Loading lab appointment slots…
            </div>
          ) : selectedDateSlots.length === 0 ? (
            <div className="admin-empty-state" style={{ padding: '2.5rem 1.5rem' }}>
              <span className="empty-state-icon">🗓️</span>
              <h4>No active slots on {selectedDate}</h4>
              <p>Click another highlighted calendar date on the left, or generate time windows for this date.</p>
              <button
                className="btn-admin-action btn-primary-action"
                style={{ marginTop: '0.75rem' }}
                onClick={() => {
                  setBatchDates([selectedDate >= todayStr ? selectedDate : todayStr]);
                  setModalOpen(true);
                }}
              >
                ➕ Generate Slots for {selectedDate}
              </button>
            </div>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>Slot ID</th>
                    <th>Time Window</th>
                    <th>Capacity</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {selectedDateSlots.map((s) => {
                    const maxCap = Number(s.maxBookings || s.capacity || 10);
                    const bookedCount = getSlotBookedCount(s);
                    const remainingCap = Math.max(0, maxCap - bookedCount);
                    const isFull = !s.available || remainingCap <= 0;
                    return (
                      <tr key={s.slotId}>
                        <td><strong style={{ color: '#0891b2' }}>#{s.slotId}</strong></td>
                        <td><span className="status-pill status-booked">🕐 {formatSlotTime(s)}</span></td>
                        <td>
                          <strong>{bookedCount}</strong> / {maxCap} booked
                        </td>
                        <td>
                          <span className={`status-pill ${isFull ? 'status-cancelled' : 'status-completed'}`}>
                            {isFull ? 'Full / Booked' : `${remainingCap} left`}
                          </span>
                        </td>
                        <td>
                          <button
                            className="btn-table-action btn-delete"
                            onClick={() => handleDeleteSlot(s.slotId)}
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {/* Batch Create Slots Modal */}
      {modalOpen && (
        <div className="admin-modal-overlay" onClick={() => setModalOpen(false)}>
          <div className="admin-modal-box" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '640px' }}>
            <div className="admin-modal-header">
              <h3>Generate Appointment Slots (Lab #{labId})</h3>
              <button
                onClick={() => setModalOpen(false)}
                style={{ background: 'transparent', border: 'none', fontSize: '1.2rem', cursor: 'pointer' }}
              >
                ✕
              </button>
            </div>
            <form onSubmit={handleCreateBatch}>
              <div className="admin-modal-body">
                {error && (
                  <div style={{ background: '#fef2f2', border: '1px solid #fecaca', color: '#dc2626', padding: '8px 12px', borderRadius: '6px', fontSize: '0.85rem' }}>
                    {error}
                  </div>
                )}

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <label style={{ fontWeight: 700, fontSize: '0.9rem' }}>Select Target Dates:</label>
                    <button
                      type="button"
                      className="btn-table-action"
                      style={{ background: '#e0f2fe', color: '#0369a1' }}
                      onClick={handleSelectAllNext7Days}
                    >
                      Select Next 7 Days
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '8px', maxHeight: '180px', overflowY: 'auto', padding: '4px' }}>
                    {getNext14Days().map((date) => {
                      const isSelected = batchDates.includes(date);
                      return (
                        <button
                          type="button"
                          key={date}
                          className="admin-tab-btn"
                          style={{
                            background: isSelected ? '#0891b2' : '#ffffff',
                            color: isSelected ? '#ffffff' : '#334155',
                            borderColor: isSelected ? '#0891b2' : '#cbd5e1',
                            justifyContent: 'center',
                          }}
                          onClick={() => handleToggleDate(date)}
                        >
                          {date}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label style={{ fontWeight: 700, fontSize: '0.9rem', display: 'block', marginBottom: '8px' }}>
                    Select Time Windows:
                  </label>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(130px, 1fr))', gap: '8px' }}>
                    {standardTimes.map((time) => {
                      const isSelected = selectedTimes.includes(time);
                      return (
                        <button
                          type="button"
                          key={time}
                          className="admin-tab-btn"
                          style={{
                            background: isSelected ? '#059669' : '#ffffff',
                            color: isSelected ? '#ffffff' : '#334155',
                            borderColor: isSelected ? '#059669' : '#cbd5e1',
                            justifyContent: 'center',
                          }}
                          onClick={() => handleToggleTime(time)}
                        >
                          {time}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="order-details-box">
                  <div className="order-detail-line">
                    <span>Total Slots to Generate:</span>
                    <strong style={{ color: '#0891b2', fontSize: '1.1rem' }}>
                      {batchDates.length * selectedTimes.length} slots
                    </strong>
                  </div>
                  <small style={{ color: '#64748b' }}>
                    ({batchDates.length} days × {selectedTimes.length} windows per day with capacity of 10 bookings each)
                  </small>
                </div>
              </div>

              <div className="admin-modal-footer">
                <button
                  type="button"
                  className="btn-admin-action btn-secondary-action"
                  onClick={() => setModalOpen(false)}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn-admin-action btn-primary-action"
                  disabled={actionLoading}
                >
                  {actionLoading ? 'Creating Slots…' : 'Generate Batch'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default AdminSlotsTab;
