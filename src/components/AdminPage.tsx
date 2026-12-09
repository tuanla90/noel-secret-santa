import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Edit3,
  ExternalLink,
  Eye,
  Gift,
  KeyRound,
  Lock,
  LogOut,
  PackageCheck,
  Plus,
  RotateCcw,
  Save,
  Search,
  ShieldAlert,
  Sparkles,
  Tag,
  Trash2,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  AdminDashboardResponse,
  AdminGuestRow,
  AdminPairingRow,
  CabinetActivityType,
  CabinetAdminStatus,
  CabinetDeclarationItem,
  EventSettings,
  GiftLookupResult,
} from '../types';
import { matchesSearchQuery } from '../utils/text';
import { AdminFactoryResetModal } from './AdminFactoryResetModal';
import { AdminGoogleSettingsPanel } from './AdminGoogleSettingsPanel';

interface AdminPageProps {
  onEventUpdated: () => Promise<void>;
}

const RSVP_LABEL: Record<string, string> = {
  attending: 'Tham gia tiệc',
  remote_gift: 'Gửi quà từ xa',
  unsure: 'Đang xếp lịch',
  pending: 'Chưa xác nhận',
};

const CABINET_ACTIVITY_LABEL: Record<CabinetActivityType, string> = {
  mini_gift: 'Quà nhỏ bỏ tủ',
  hint: 'Thiệp / Hint',
  puzzle: 'Câu đố / Ô chữ',
  surprise: 'Bất ngờ sáng tạo',
};

const CABINET_STATUS_BADGE: Record<
  CabinetAdminStatus,
  { label: string; className: string }
> = {
  pending: { label: 'Chờ duyệt', className: 'badge badge-warn' },
  approved: { label: 'Đã duyệt', className: 'badge badge-success' },
  rejected: { label: 'Cần bổ sung', className: 'badge badge-danger' },
};

function isoToLocalDatetimeInput(iso: string): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const vn = new Date(ms + 7 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${vn.getUTCFullYear()}-${pad(vn.getUTCMonth() + 1)}-${pad(
    vn.getUTCDate()
  )}T${pad(vn.getUTCHours())}:${pad(vn.getUTCMinutes())}`;
}

function localDatetimeInputToIso(val: string): string {
  if (!val) return '';
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(val)) {
    return `${val}:00+07:00`;
  }
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return val;
  return d.toISOString();
}

export function AdminPage({ onEventUpdated }: AdminPageProps) {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authed, setAuthed] = useState(false);
  const [passwordInput, setPasswordInput] = useState('');
  const [loginError, setLoginError] = useState('');
  const [loginBusy, setLoginBusy] = useState(false);

  const [dashboard, setDashboard] = useState<AdminDashboardResponse | null>(null);
  const [activeTab, setActiveTab] = useState<
    'guests' | 'cabinet' | 'codes' | 'event' | 'milestones'
  >('guests');
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  // Guest list, Cabinet & Anonymous codes filter state
  const [guestSearch, setGuestSearch] = useState('');
  const [cabinetFilter, setCabinetFilter] = useState<
    'all' | 'declared' | 'undeclared' | 'pending'
  >('all');
  const [cabinetSearch, setCabinetSearch] = useState('');
  const [cabinetBusyId, setCabinetBusyId] = useState<number | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<{ src: string; caption: string } | null>(
    null
  );
  const [codesFilter, setCodesFilter] = useState<'all' | 'dropped' | 'pending'>('all');
  const [codesCopied, setCodesCopied] = useState(false);

  // Gift tag lookup & dropoff state
  const [lookupCode, setLookupCode] = useState('');
  const [lookupResult, setLookupResult] = useState<GiftLookupResult | null>(null);
  const [lookupError, setLookupError] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);

  // Guest add & bulk import state
  const [singleName, setSingleName] = useState('');
  const [singleGoogleEmail, setSingleGoogleEmail] = useState('');
  const [singleEmail, setSingleEmail] = useState('');
  const [singleNickname, setSingleNickname] = useState('');
  const [bulkText, setBulkText] = useState('');
  const [bulkReplaceAll, setBulkReplaceAll] = useState(false);
  const [busyAction, setBusyAction] = useState(false);

  // Edit guest modal
  const [editingGuest, setEditingGuest] = useState<AdminGuestRow | null>(null);
  const [editName, setEditName] = useState('');
  const [editGoogleEmail, setEditGoogleEmail] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editNickname, setEditNickname] = useState('');

  // Reveal pairings modal
  const [showRevealModal, setShowRevealModal] = useState(false);
  const [revealPassword, setRevealPassword] = useState('');
  const [revealError, setRevealError] = useState('');
  const [pairings, setPairings] = useState<AdminPairingRow[] | null>(null);

  // Confirm reset all picks & factory reset
  const [confirmResetAll, setConfirmResetAll] = useState(false);
  const [showFactoryResetModal, setShowFactoryResetModal] = useState(false);

  // Event & Milestones drafts
  const [eventDraft, setEventDraft] = useState<EventSettings | null>(null);
  const [eventDateLocal, setEventDateLocal] = useState('');

  const loadDashboard = async () => {
    const data = await api.getAdminDashboard();
    setDashboard(data);
    setEventDraft(data.event);
    setEventDateLocal(isoToLocalDatetimeInput(data.event.eventDate));
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const res = await api.adminCheck();
        if (!mounted) return;
        setAuthed(res.authenticated);
        if (res.authenticated) {
          await loadDashboard();
        }
      } catch {
        // ignore
      } finally {
        if (mounted) setCheckingAuth(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  const showSuccess = (text: string) => setFeedback({ type: 'success', text });
  const showError = (err: unknown) =>
    setFeedback({
      type: 'error',
      text: err instanceof ApiError ? err.message : 'Có lỗi xảy ra, vui lòng thử lại.',
    });

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError('');
    setLoginBusy(true);
    try {
      await api.adminLogin(passwordInput);
      setAuthed(true);
      setPasswordInput('');
      await loadDashboard();
    } catch (err) {
      setLoginError(
        err instanceof ApiError ? err.message : 'Đăng nhập quản trị thất bại.'
      );
    } finally {
      setLoginBusy(false);
    }
  };

  const handleLogout = async () => {
    await api.adminLogout();
    setAuthed(false);
    setDashboard(null);
    setPairings(null);
    setLookupResult(null);
  };

  const handleReviewCabinet = async (
    item: CabinetDeclarationItem,
    payload: { adminStatus?: CabinetAdminStatus; specialCreative?: boolean }
  ) => {
    setCabinetBusyId(item.id);
    setFeedback(null);
    try {
      await api.reviewCabinetDeclaration(item.id, payload);
      await loadDashboard();
      showSuccess(
        `Đã cập nhật kê khai Tủ quà Noel của ${item.guestName || `#${item.guestId}`}.`
      );
    } catch (err) {
      showError(err);
    } finally {
      setCabinetBusyId(null);
    }
  };

  const handleToggleCodeDropoff = async (giftCode: string, droppedOff: boolean) => {
    setLookupError('');
    setLookupBusy(true);
    try {
      const res = await api.markGiftDropoff(giftCode, droppedOff);
      if (lookupResult && lookupResult.giftCode === res.giftCode) {
        setLookupResult({ ...lookupResult, giftDroppedOff: res.giftDroppedOff });
      }
      await loadDashboard();
      await onEventUpdated();
      showSuccess(
        res.giftDroppedOff
          ? `Đã tích nhận hộp quà mã ${res.giftCode} (không lộ danh tính).`
          : `Đã bỏ tích hộp quà mã ${res.giftCode}.`
      );
    } catch (err) {
      showError(err);
    } finally {
      setLookupBusy(false);
    }
  };

  const handleMarkDropoff = async (droppedOff: boolean) => {
    const code = lookupCode.trim().toUpperCase();
    if (!code) return;
    setLookupError('');
    setLookupBusy(true);
    try {
      const res = await api.markGiftDropoff(code, droppedOff);
      if (lookupResult && lookupResult.giftCode === res.giftCode) {
        setLookupResult({ ...lookupResult, giftDroppedOff: res.giftDroppedOff });
      }
      await loadDashboard();
      await onEventUpdated();
      showSuccess(
        res.giftDroppedOff
          ? `Đã tích nhận hộp quà mã ${res.giftCode} (không lộ danh tính người tặng/nhận).`
          : `Đã hủy tích nhận hộp quà mã ${res.giftCode}.`
      );
    } catch (err) {
      setLookupError(
        err instanceof ApiError ? err.message : 'Không thể cập nhật trạng thái hộp quà.'
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const handleGiftLookup = async (revealGiver: boolean) => {
    const code = lookupCode.trim().toUpperCase();
    if (!code) return;
    setLookupError('');
    setLookupBusy(true);
    try {
      const res = await api.lookupGiftCode(code, revealGiver);
      setLookupResult(res);
    } catch (err) {
      setLookupResult(null);
      setLookupError(
        err instanceof ApiError ? err.message : 'Không thể tra mã hộp quà.'
      );
    } finally {
      setLookupBusy(false);
    }
  };

  const handleAddSingle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!singleName.trim()) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await api.addSingleGuest({
        name: singleName.trim(),
        nickname: singleNickname.trim(),
        googleEmail: singleGoogleEmail.trim(),
        email: singleEmail.trim(),
      });
      setSingleName('');
      setSingleGoogleEmail('');
      setSingleEmail('');
      setSingleNickname('');
      await loadDashboard();
      await onEventUpdated();
      showSuccess('Đã thêm khách mời mới vào danh sách.');
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleBulkImport = async (e: React.FormEvent) => {
    e.preventDefault();
    const names = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    if (names.length === 0) return;

    setBusyAction(true);
    setFeedback(null);
    try {
      const res = await api.bulkImportGuests(names, bulkReplaceAll);
      setBulkText('');
      setBulkReplaceAll(false);
      setPairings(null);
      setLookupResult(null);
      await loadDashboard();
      await onEventUpdated();
      showSuccess(
        `Đã nhập ${res.addedCount} khách mời${
          res.skippedCount > 0 ? ` (bỏ qua ${res.skippedCount} tên trùng)` : ''
        }.`
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveEditGuest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingGuest) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      await api.updateGuestAdmin(editingGuest.id, {
        name: editName.trim(),
        googleEmail: editGoogleEmail.trim(),
        email: editEmail.trim(),
        nickname: editNickname.trim(),
      });
      setEditingGuest(null);
      await loadDashboard();
      await onEventUpdated();
      showSuccess('Đã cập nhật thông tin khách mời.');
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleUnlinkGoogle = async (guest: AdminGuestRow) => {
    setBusyAction(true);
    setFeedback(null);
    try {
      await api.unlinkGuestGoogle(guest.id);
      await loadDashboard();
      await onEventUpdated();
      showSuccess(
        `Đã gỡ liên kết Google của ${guest.name}. Thành viên có thể đăng nhập và liên kết Gmail mới.`
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetPick = async (guest: AdminGuestRow) => {
    setBusyAction(true);
    setFeedback(null);
    try {
      await api.resetGuestPick(guest.id);
      setPairings(null);
      setLookupResult(null);
      await loadDashboard();
      await onEventUpdated();
      showSuccess(`Đã mở khóa lượt chọn Secret Santa cho ${guest.name}.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDeleteGuest = async (guest: AdminGuestRow) => {
    setBusyAction(true);
    setFeedback(null);
    try {
      await api.deleteGuestAdmin(guest.id);
      setPairings(null);
      setLookupResult(null);
      await loadDashboard();
      await onEventUpdated();
      showSuccess(`Đã xóa ${guest.name} khỏi danh sách.`);
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleResetAllPicks = async () => {
    setBusyAction(true);
    setFeedback(null);
    try {
      await api.resetAllPicks();
      setConfirmResetAll(false);
      setPairings(null);
      setLookupResult(null);
      await loadDashboard();
      await onEventUpdated();
      showSuccess(
        'Đã reset toàn bộ lượt chọn Secret Santa. Mọi người có thể chọn lại từ đầu.'
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  const handleRevealPairings = async (e: React.FormEvent) => {
    e.preventDefault();
    setRevealError('');
    setBusyAction(true);
    try {
      const res = await api.revealPairings(revealPassword);
      setPairings(res.pairings);
      setShowRevealModal(false);
      setRevealPassword('');
    } catch (err) {
      setRevealError(
        err instanceof ApiError ? err.message : 'Mật khẩu xác nhận không đúng.'
      );
    } finally {
      setBusyAction(false);
    }
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!eventDraft) return;
    setBusyAction(true);
    setFeedback(null);
    try {
      const payload: EventSettings = {
        ...eventDraft,
        eventDate: eventDateLocal
          ? localDatetimeInputToIso(eventDateLocal)
          : eventDraft.eventDate,
      };
      const res = await api.updateEvent(payload);
      setEventDraft(res.event);
      setEventDateLocal(isoToLocalDatetimeInput(res.event.eventDate));
      await loadDashboard();
      await onEventUpdated();
      showSuccess(
        'Đã lưu thông tin tiệc & các mốc hành trình. Trang thiệp mời đã được cập nhật!'
      );
    } catch (err) {
      showError(err);
    } finally {
      setBusyAction(false);
    }
  };

  if (checkingAuth) {
    return (
      <div className="container admin-shell">
        <p style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>
          Đang kiểm tra phiên quản trị...
        </p>
      </div>
    );
  }

  if (!authed) {
    return (
      <div className="container admin-shell">
        <div className="admin-login-box">
          <p className="section-kicker">Khu Vực Chủ Tiệc</p>
          <h1
            className="font-script"
            style={{
              fontSize: '2.4rem',
              color: 'var(--xmas-red)',
              marginBottom: '8px',
            }}
          >
            Đăng Nhập Quản Lý
          </h1>
          <p className="field-hint" style={{ marginBottom: '20px' }}>
            Quản lý danh sách khách mời, nhận quà theo Mã ID, tra mã bóc quà 2 bước tối 24/12, hoặc sửa thông tin sự kiện.
          </p>

          <form onSubmit={handleLogin} className="form-stack">
            <div className="field">
              <label className="field-label" htmlFor="admin-password-input">
                Mật khẩu Admin
              </label>
              <input
                id="admin-password-input"
                type="password"
                className="input"
                placeholder="Nhập mật khẩu quản trị..."
                value={passwordInput}
                onChange={(e) => setPasswordInput(e.target.value)}
                autoFocus
              />
              <span className="field-hint">
                Mặc định khi chạy thử: <code>noel2026</code> (đổi qua biến môi trường{' '}
                <code>ADMIN_PASSWORD</code>).
              </span>
            </div>

            {loginError && (
              <div className="alert alert-error" role="alert">
                <span>{loginError}</span>
              </div>
            )}

            <button
              type="submit"
              id="admin-login-btn"
              className="btn btn-primary btn-lg"
              disabled={loginBusy}
            >
              <Lock size={17} />
              <span>{loginBusy ? 'Đang kiểm tra...' : 'Mở trang quản lý'}</span>
            </button>
          </form>
        </div>
      </div>
    );
  }

  if (!dashboard || !eventDraft) {
    return (
      <div className="container admin-shell">
        <p style={{ textAlign: 'center', color: 'var(--ink-muted)' }}>
          Đang tải dữ liệu bảng quản lý...
        </p>
      </div>
    );
  }

  return (
    <div className="container admin-shell">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          marginBottom: '22px',
        }}
      >
        <div>
          <p className="section-kicker" style={{ marginBottom: '4px' }}>
            Trang Điều Hành Tiệc Noel
          </p>
          <h1
            className="font-script"
            style={{
              fontSize: 'clamp(2rem, 3.6vw, 2.7rem)',
              color: 'var(--xmas-red)',
            }}
          >
            Quản Lý Khách Mời &amp; Hộp Quà
          </h1>
        </div>
        <button
          type="button"
          id="admin-logout-btn"
          className="btn btn-outline btn-sm"
          onClick={handleLogout}
        >
          <LogOut size={15} />
          <span>Đăng xuất Admin</span>
        </button>
      </div>

      <div className="admin-stats-grid">
        <div className="stat-card">
          <div className="stat-value">{dashboard.stats.totalActive}</div>
          <div className="stat-label">Khách mời</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{dashboard.stats.pinSetCount}</div>
          <div className="stat-label">Đã tạo PIN</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{dashboard.stats.withWishlistCount}</div>
          <div className="stat-label">Đã ghi wishlist</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{dashboard.stats.pickedCount}</div>
          <div className="stat-label">Đã chọn Secret</div>
        </div>
        <div className="stat-card">
          <div className="stat-value">
            {dashboard.stats.cabinetDeclaredGuestsCount}/{dashboard.stats.totalActive}
          </div>
          <div className="stat-label">
            Kê khai Tủ Noel · {dashboard.stats.sponsorFundTotal.toLocaleString('vi-VN')}đ
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-value">{dashboard.stats.droppedOffCount}</div>
          <div className="stat-label">Hộp quà đã nộp</div>
        </div>
      </div>

      {feedback && (
        <div
          className={`alert ${
            feedback.type === 'success' ? 'alert-success' : 'alert-error'
          }`}
          role="status"
          style={{ marginBottom: '18px' }}
          id="admin-feedback-banner"
        >
          {feedback.type === 'success' && (
            <CheckCircle2 size={18} style={{ flexShrink: 0 }} />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      <div
        className="workspace-tabs"
        style={{
          borderRadius: 'var(--radius-md)',
          border: '1.5px solid var(--border-soft)',
          marginBottom: '22px',
          overflow: 'hidden',
        }}
      >
        <button
          type="button"
          id="admin-tab-guests"
          className={`workspace-tab ${activeTab === 'guests' ? 'active' : ''}`}
          onClick={() => setActiveTab('guests')}
        >
          <Users size={16} />
          <span>Khách mời</span>
        </button>
        <button
          type="button"
          id="admin-tab-cabinet"
          className={`workspace-tab ${activeTab === 'cabinet' ? 'active' : ''}`}
          onClick={() => setActiveTab('cabinet')}
        >
          <Camera size={16} />
          <span>
            Tủ quà Noel
            {dashboard.stats.cabinetPendingCount > 0
              ? ` (${dashboard.stats.cabinetPendingCount} chờ)`
              : ''}
          </span>
        </button>
        <button
          type="button"
          id="admin-tab-codes"
          className={`workspace-tab ${activeTab === 'codes' ? 'active' : ''}`}
          onClick={() => setActiveTab('codes')}
        >
          <Tag size={16} />
          <span>Mã quà ẩn danh ({dashboard.anonymousGiftCodes.length})</span>
        </button>
        <button
          type="button"
          id="admin-tab-event"
          className={`workspace-tab ${activeTab === 'event' ? 'active' : ''}`}
          onClick={() => setActiveTab('event')}
        >
          <Edit3 size={16} />
          <span>Thông tin tiệc</span>
        </button>
        <button
          type="button"
          id="admin-tab-milestones"
          className={`workspace-tab ${activeTab === 'milestones' ? 'active' : ''}`}
          onClick={() => setActiveTab('milestones')}
        >
          <Sparkles size={16} />
          <span>Mốc hành trình</span>
        </button>
      </div>

      {activeTab === 'guests' && (() => {
        const filteredAdminGuests = dashboard.guests.filter((g) =>
          matchesSearchQuery(
            guestSearch,
            g.name,
            g.nickname,
            g.googleEmail,
            g.googleName,
            g.email
          )
        );
        return (
          <div>
            <div className="alert alert-warn" style={{ marginBottom: '20px' }}>
              <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Bảo mật AES-256-GCM &amp; Chống lộ spoiler:</strong> Cặp ghép và Mã ID được mã hóa trong SQLite. Bảng dưới chỉ hiện tiến độ, tuyệt đối không lộ ai tặng cho ai.
              </div>
            </div>

            <AdminGoogleSettingsPanel
              config={dashboard.googleAuth}
              googleLinkedCount={dashboard.stats.googleLinkedCount || 0}
              totalActive={dashboard.stats.totalActive}
              onUpdated={async () => {
                await loadDashboard();
                await onEventUpdated();
              }}
              onFeedback={(type, text) => setFeedback({ type, text })}
            />

            <div className="form-row-2" style={{ marginBottom: '20px' }}>
              <div className="admin-panel" style={{ marginBottom: 0 }}>
                <h2 className="admin-panel-title">Thêm 1 khách mời</h2>
                <form
                  onSubmit={handleAddSingle}
                  className="form-stack"
                  style={{ gap: '12px' }}
                >
                  <div className="field">
                    <label className="field-label" htmlFor="admin-add-name">
                      Tên hiển thị *
                    </label>
                    <input
                      id="admin-add-name"
                      type="text"
                      className="input"
                      placeholder="Ví dụ: Phương Thảo"
                      value={singleName}
                      onChange={(e) => setSingleName(e.target.value)}
                      maxLength={60}
                    />
                  </div>
                  <div className="field">
                    <label className="field-label" htmlFor="admin-add-google-email">
                      Gmail đăng nhập (tùy chọn — để trống cho tự liên kết lần đầu)
                    </label>
                    <input
                      id="admin-add-google-email"
                      type="text"
                      className="input"
                      placeholder="Ví dụ: tuanla90@gmail.com"
                      value={singleGoogleEmail}
                      onChange={(e) => setSingleGoogleEmail(e.target.value)}
                      maxLength={120}
                    />
                  </div>
                  <div className="form-row-2">
                    <div className="field">
                      <label className="field-label" htmlFor="admin-add-email">
                        Email nội bộ (tùy chọn)
                      </label>
                      <input
                        id="admin-add-email"
                        type="text"
                        className="input"
                        placeholder="tuanla2@ncb-bank.vn"
                        value={singleEmail}
                        onChange={(e) => setSingleEmail(e.target.value)}
                        maxLength={120}
                      />
                    </div>
                    <div className="field">
                      <label className="field-label" htmlFor="admin-add-nickname">
                        Biệt danh (tùy chọn)
                      </label>
                      <input
                        id="admin-add-nickname"
                        type="text"
                        className="input"
                        placeholder="Ví dụ: Thảo Bơ"
                        value={singleNickname}
                        onChange={(e) => setSingleNickname(e.target.value)}
                        maxLength={60}
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    id="admin-add-guest-btn"
                    className="btn btn-forest"
                    disabled={busyAction || !singleName.trim()}
                  >
                    <UserPlus size={16} />
                    <span>Thêm khách mời</span>
                  </button>
                </form>
              </div>

              <div className="admin-panel" style={{ marginBottom: 0 }}>
                <h2 className="admin-panel-title">Dán nhanh danh sách hàng loạt</h2>
                <form
                  onSubmit={handleBulkImport}
                  className="form-stack"
                  style={{ gap: '12px' }}
                >
                  <div className="field">
                    <label className="field-label" htmlFor="admin-bulk-textarea">
                      Mỗi dòng 1 người (Họ tên hoặc Họ tên | email@gmail.com, hỗ trợ copy từ Excel)
                    </label>
                    <textarea
                      id="admin-bulk-textarea"
                      className="textarea"
                      placeholder={
                        'Lê Anh Tuấn | tuanla90@gmail.com\nNguyễn Hoài Nam | namnh@gmail.com'
                      }
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      style={{ minHeight: '104px' }}
                    />
                  </div>
                  <label className="checkbox-inline">
                    <input
                      id="admin-bulk-replace"
                      type="checkbox"
                      checked={bulkReplaceAll}
                      onChange={(e) => setBulkReplaceAll(e.target.checked)}
                    />
                    <span>Thay thế toàn bộ danh sách cũ &amp; dữ liệu mẫu</span>
                  </label>
                  <button
                    type="submit"
                    id="admin-bulk-submit-btn"
                    className="btn btn-primary"
                    disabled={busyAction || !bulkText.trim()}
                  >
                    <Plus size={16} />
                    <span>Nhập danh sách</span>
                  </button>
                </form>
              </div>
            </div>

            <div className="admin-panel">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '14px',
                }}
              >
                <h2 className="admin-panel-title" style={{ marginBottom: 0 }}>
                  Danh sách khách mời ({filteredAdminGuests.length}/{dashboard.guests.length})
                </h2>
                <div className="search-box">
                  <Search size={15} className="search-box-icon" />
                  <input
                    id="admin-guest-search-input"
                    type="text"
                    className="input"
                    placeholder="Tìm tên khách mời..."
                    value={guestSearch}
                    onChange={(e) => setGuestSearch(e.target.value)}
                  />
                </div>
              </div>
              <div className="table-scroll">
                <table className="admin-table" id="admin-guests-table">
                  <thead>
                    <tr>
                      <th>Khách mời</th>
                      <th>Tài khoản Google (Gmail)</th>
                      <th>RSVP</th>
                      <th>Wishlist</th>
                      <th>Secret Santa</th>
                      <th>Tủ quà Noel</th>
                      <th>Hộp quà</th>
                      <th>Thao tác</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAdminGuests.map((g) => (
                      <tr key={g.id} id={`admin-guest-row-${g.id}`}>
                        <td>
                          <strong>{g.name}</strong>
                          {g.nickname && (
                            <div className="field-hint">{g.nickname}</div>
                          )}
                          {g.email && (
                            <div className="field-hint" style={{ fontSize: '0.78rem' }}>
                              {g.email}
                            </div>
                          )}
                        </td>
                        <td>
                          {g.googleEmail ? (
                            <div>
                              <span className="badge badge-success">
                                {g.googleEmail}
                              </span>
                              {g.googleName && (
                                <div className="field-hint" style={{ marginTop: '2px' }}>
                                  Google: {g.googleName}
                                </div>
                              )}
                            </div>
                          ) : (
                            <span className="badge badge-neutral">
                              Chưa liên kết Gmail
                            </span>
                          )}
                        </td>
                        <td>{RSVP_LABEL[g.rsvpStatus] || 'Chưa xác nhận'}</td>
                        <td>
                          {g.hasWishlist ? (
                            <span className="badge badge-success">
                              Có ({g.wishlistCount} món)
                            </span>
                          ) : (
                            <span className="badge badge-warn">Chưa điền</span>
                          )}
                        </td>
                        <td>
                          {g.hasPicked ? (
                            <span className="badge badge-burgundy">Đã chọn</span>
                          ) : (
                            <span className="badge badge-neutral">Chưa chọn</span>
                          )}
                        </td>
                        <td>
                          {g.cabinetCount > 0 ? (
                            <span className="badge badge-success">
                              Đã kê khai ({g.cabinetCount})
                              {g.sponsorAmount > 0
                                ? ` · ${g.sponsorAmount.toLocaleString('vi-VN')}đ`
                                : ''}
                            </span>
                          ) : (
                            <span className="badge badge-neutral">Chưa kê khai</span>
                          )}
                        </td>
                        <td>
                          {g.giftDroppedOff ? (
                            <span className="badge badge-success">Đã nộp quà</span>
                          ) : (
                            <span className="badge badge-neutral">Chưa nộp</span>
                          )}
                        </td>
                        <td>
                          <div className="admin-row-actions">
                            <button
                              type="button"
                              className="btn btn-outline btn-sm"
                              onClick={() => {
                                setEditingGuest(g);
                                setEditName(g.name);
                                setEditGoogleEmail(g.googleEmail || '');
                                setEditEmail(g.email || '');
                                setEditNickname(g.nickname);
                              }}
                            >
                              Sửa
                            </button>
                            {g.isGoogleLinked && (
                              <button
                                type="button"
                                id={`admin-unlink-google-${g.id}`}
                                className="btn btn-outline btn-sm"
                                onClick={() => handleUnlinkGoogle(g)}
                                disabled={busyAction}
                              >
                                <KeyRound size={13} />
                                <span>Gỡ Gmail</span>
                              </button>
                            )}
                            {g.hasPicked && (
                              <button
                                type="button"
                                id={`admin-reset-pick-${g.id}`}
                                className="btn btn-outline btn-sm"
                                onClick={() => handleResetPick(g)}
                                disabled={busyAction}
                              >
                                <RotateCcw size={13} />
                                <span>Reset chọn</span>
                              </button>
                            )}
                            <button
                              type="button"
                              id={`admin-delete-guest-${g.id}`}
                              className="btn btn-danger btn-sm"
                              onClick={() => handleDeleteGuest(g)}
                              disabled={busyAction}
                            >
                              Xóa
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="admin-panel">
              <h2 className="admin-panel-title">Công cụ điều hành khẩn cấp</h2>
              <p className="field-hint" style={{ marginBottom: '14px' }}>
                Dùng khi cần reset lại toàn bộ lượt bốc thăm của nhóm hoặc kiểm tra bảng đối chiếu Mã ID khi có sự cố.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '12px' }}>
                <button
                  type="button"
                  id="admin-open-reveal-btn"
                  className="btn btn-outline"
                  onClick={() => {
                    setShowRevealModal(true);
                    setRevealError('');
                    setRevealPassword('');
                  }}
                >
                  <Eye size={16} />
                  <span>Xem bảng đối chiếu Mã ID &amp; cặp ghép (Nhập mật khẩu)</span>
                </button>

                <button
                  type="button"
                  id="admin-reset-all-picks-btn"
                  className="btn btn-danger"
                  onClick={() => setConfirmResetAll(true)}
                  disabled={dashboard.stats.pickedCount === 0}
                >
                  <RotateCcw size={16} />
                  <span>Reset toàn bộ lượt chọn Secret Santa</span>
                </button>

                <button
                  type="button"
                  id="admin-factory-reset-btn"
                  className="btn btn-danger"
                  onClick={() => setShowFactoryResetModal(true)}
                >
                  <RotateCcw size={16} />
                  <span>Khôi phục gốc toàn bộ Database (Factory Reset)</span>
                </button>
              </div>

              {pairings && (
                <div style={{ marginTop: '20px' }}>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      marginBottom: '10px',
                    }}
                  >
                    <strong>Bảng đối chiếu ({pairings.length} cặp)</strong>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => setPairings(null)}
                    >
                      Ẩn lại ngay
                    </button>
                  </div>
                  {pairings.length === 0 ? (
                    <p className="field-hint">Chưa có ai chọn Secret Santa.</p>
                  ) : (
                    <div className="table-scroll">
                      <table className="admin-table" id="admin-pairings-table">
                        <thead>
                          <tr>
                            <th>Mã ID hộp quà</th>
                            <th>Người tặng</th>
                            <th>Tặng cho</th>
                            <th>Nộp quà</th>
                            <th>Hình thức</th>
                          </tr>
                        </thead>
                        <tbody>
                          {pairings.map((p) => (
                            <tr key={p.id}>
                              <td>
                                <code>{p.giftCode}</code>
                              </td>
                              <td>{p.giverName}</td>
                              <td>
                                <strong>{p.recipientName}</strong>
                              </td>
                              <td>{p.giftDroppedOff ? 'Đã nộp' : 'Chưa nộp'}</td>
                              <td>
                                {p.method === 'random' ? 'Ngẫu nhiên' : 'Chọn đích danh'}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'cabinet' && (() => {
        const pendingGuestIds = new Set(
          dashboard.cabinetDeclarations
            .filter((c) => c.adminStatus === 'pending')
            .map((c) => c.guestId)
        );
        const filteredCabGuests = dashboard.guests.filter((g) => {
          if (cabinetFilter === 'declared' && g.cabinetCount === 0) return false;
          if (cabinetFilter === 'undeclared' && g.cabinetCount > 0) return false;
          if (cabinetFilter === 'pending' && !pendingGuestIds.has(g.id)) return false;
          return matchesSearchQuery(cabinetSearch, g.name, g.nickname);
        });
        const filteredDeclarations = dashboard.cabinetDeclarations.filter((c) => {
          if (cabinetFilter === 'pending' && c.adminStatus !== 'pending') return false;
          if (cabinetFilter === 'undeclared') return false;
          return matchesSearchQuery(cabinetSearch, c.guestName, c.guestNickname, c.note);
        });

        return (
          <div id="admin-cabinet-panel">
            <div className="admin-panel" style={{ background: 'var(--snow-soft)' }}>
              <h2 className="admin-panel-title" style={{ color: 'var(--pine-green)' }}>
                Theo Dõi Kê Khai Quà Tủ Noel &amp; Quỹ Hoạt Động TT
              </h2>
              <p className="field-hint" style={{ marginBottom: '14px' }}>
                Admin xem được <strong>ai đã kê khai quà bỏ vào Tủ quà Noel</strong> cùng ảnh tự chụp/link minh chứng để duyệt mức Sponsor <strong>50.000đ</strong> (&ge;1 hoạt động) hoặc <strong>100.000đ</strong> (&ge;2 hoạt động / sáng tạo đặc biệt). Tuyệt đối không lộ tên người nhận!
              </p>

              <div className="progress-metrics" style={{ marginBottom: '12px' }}>
                <span>
                  Đã kê khai: <strong>{dashboard.stats.cabinetDeclaredGuestsCount}</strong>/{dashboard.stats.totalActive} thành viên
                </span>
                <span>
                  Tổng lượt nộp ảnh/link: <strong>{dashboard.stats.cabinetTotalSubmissions}</strong>
                </span>
                <span>
                  Đang chờ duyệt: <strong>{dashboard.stats.cabinetPendingCount}</strong>
                </span>
                <span>
                  Quỹ TT đã duyệt: <strong style={{ color: 'var(--pine-green)' }}>{dashboard.stats.sponsorFundTotal.toLocaleString('vi-VN')}đ</strong> / 4.000.000đ
                </span>
              </div>

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div className="cabinet-filter-pills">
                  <button
                    type="button"
                    className={`filter-pill-btn ${cabinetFilter === 'all' ? 'active' : ''}`}
                    onClick={() => setCabinetFilter('all')}
                  >
                    Tất cả ({dashboard.guests.length})
                  </button>
                  <button
                    type="button"
                    className={`filter-pill-btn ${cabinetFilter === 'declared' ? 'active' : ''}`}
                    onClick={() => setCabinetFilter('declared')}
                  >
                    Đã kê khai ({dashboard.stats.cabinetDeclaredGuestsCount})
                  </button>
                  <button
                    type="button"
                    className={`filter-pill-btn ${cabinetFilter === 'undeclared' ? 'active' : ''}`}
                    onClick={() => setCabinetFilter('undeclared')}
                  >
                    Chưa kê khai (
                    {dashboard.guests.length - dashboard.stats.cabinetDeclaredGuestsCount})
                  </button>
                  <button
                    type="button"
                    className={`filter-pill-btn ${cabinetFilter === 'pending' ? 'active' : ''}`}
                    onClick={() => setCabinetFilter('pending')}
                  >
                    Chờ duyệt ({dashboard.stats.cabinetPendingCount})
                  </button>
                </div>

                <div className="search-box">
                  <Search size={15} className="search-box-icon" />
                  <input
                    id="admin-cabinet-search-input"
                    type="text"
                    className="input"
                    placeholder="Tìm tên Santa hoặc ghi chú..."
                    value={cabinetSearch}
                    onChange={(e) => setCabinetSearch(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {cabinetFilter !== 'undeclared' && (
              <div className="admin-panel">
                <h3 className="admin-panel-title">
                  Ảnh &amp; Link Minh Chứng Đã Nộp ({filteredDeclarations.length})
                </h3>
                {filteredDeclarations.length === 0 ? (
                  <p className="field-hint">
                    Chưa có lượt kê khai ảnh/link nào khớp bộ lọc hiện tại.
                  </p>
                ) : (
                  <div className="cabinet-proof-grid" id="admin-cabinet-list">
                    {filteredDeclarations.map((c) => {
                      const st = CABINET_STATUS_BADGE[c.adminStatus] || CABINET_STATUS_BADGE.pending;
                      const isBusy = cabinetBusyId === c.id;
                      return (
                        <article
                          key={c.id}
                          id={`admin-cabinet-card-${c.id}`}
                          className="cabinet-proof-card"
                        >
                          <div className="cabinet-proof-head">
                            <div>
                              <strong>{c.guestName || `Khách #${c.guestId}`}</strong>
                              <div className="field-hint">
                                {CABINET_ACTIVITY_LABEL[c.activityType] || 'Quà nhỏ'} ·{' '}
                                {new Date(c.createdAt).toLocaleString('vi-VN')}
                              </div>
                            </div>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                              <span className={st.className}>{st.label}</span>
                              {c.specialCreative && (
                                <span className="badge badge-gold">Sáng tạo 100k</span>
                              )}
                            </div>
                          </div>

                          {c.photoData && (
                            <button
                              type="button"
                              className="cabinet-proof-thumb-btn"
                              onClick={() =>
                                setZoomPhoto({
                                  src: c.photoData,
                                  caption: `${c.guestName || 'Santa'} — ${c.note}`,
                                })
                              }
                            >
                              <img
                                src={c.photoData}
                                alt={c.note}
                                className="cabinet-proof-thumb-img"
                              />
                            </button>
                          )}

                          <p style={{ margin: 0, fontSize: '0.9rem' }}>{c.note}</p>

                          {c.proofUrl && (
                            <div>
                              <a
                                href={c.proofUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="wishlist-item-link"
                              >
                                <span>Mở link minh chứng</span>
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          )}

                          <div className="admin-row-actions" style={{ marginTop: 'auto', paddingTop: '6px' }}>
                            <button
                              type="button"
                              id={`admin-cabinet-approve-${c.id}`}
                              className="btn btn-forest btn-sm"
                              disabled={isBusy}
                              onClick={() =>
                                handleReviewCabinet(c, {
                                  adminStatus: 'approved',
                                  specialCreative: false,
                                })
                              }
                            >
                              <Check size={13} />
                              <span>Duyệt (50k/100k)</span>
                            </button>
                            <button
                              type="button"
                              id={`admin-cabinet-creative-${c.id}`}
                              className="btn btn-outline btn-sm"
                              disabled={isBusy}
                              onClick={() =>
                                handleReviewCabinet(c, {
                                  adminStatus: 'approved',
                                  specialCreative: true,
                                })
                              }
                            >
                              <Sparkles size={13} />
                              <span>Sáng tạo đặc biệt (100k)</span>
                            </button>
                            <button
                              type="button"
                              id={`admin-cabinet-reject-${c.id}`}
                              className="btn btn-danger btn-sm"
                              disabled={isBusy}
                              onClick={() =>
                                handleReviewCabinet(c, {
                                  adminStatus: 'rejected',
                                  specialCreative: false,
                                })
                              }
                            >
                              <span>Cần bổ sung</span>
                            </button>
                          </div>
                        </article>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <div className="admin-panel">
              <h3 className="admin-panel-title">
                Bảng Check Danh Sách Thành Viên Kê Khai ({filteredCabGuests.length})
              </h3>
              <div className="table-scroll">
                <table className="admin-table" id="admin-cabinet-guests-table">
                  <thead>
                    <tr>
                      <th>Thành viên (Santa)</th>
                      <th>Trạng thái kê khai</th>
                      <th>Số lượt nộp</th>
                      <th>Đã duyệt</th>
                      <th>Đóng góp Quỹ TT</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredCabGuests.map((g) => (
                      <tr key={g.id}>
                        <td>
                          <strong>{g.name}</strong>
                          {g.nickname && <div className="field-hint">{g.nickname}</div>}
                        </td>
                        <td>
                          {g.cabinetCount > 0 ? (
                            <span className="badge badge-success">Đã kê khai</span>
                          ) : (
                            <span className="badge badge-neutral">Chưa kê khai</span>
                          )}
                        </td>
                        <td>{g.cabinetCount}</td>
                        <td>{g.cabinetApprovedCount}</td>
                        <td>
                          {g.sponsorAmount > 0 ? (
                            <strong style={{ color: 'var(--pine-green)' }}>
                              {g.sponsorAmount.toLocaleString('vi-VN')}đ
                            </strong>
                          ) : (
                            <span className="field-hint">0đ</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        );
      })()}

      {activeTab === 'codes' && (() => {
        const filteredCodes = dashboard.anonymousGiftCodes.filter((item) => {
          if (codesFilter === 'dropped') return item.giftDroppedOff;
          if (codesFilter === 'pending') return !item.giftDroppedOff;
          return true;
        });

        const handleCopyCodes = async () => {
          const text = filteredCodes.map((c) => c.giftCode).join('\n');
          if (!text) return;
          try {
            await navigator.clipboard.writeText(text);
            setCodesCopied(true);
            window.setTimeout(() => setCodesCopied(false), 2000);
          } catch {
            // ignore clipboard errors
          }
        };

        return (
          <div id="admin-codes-tab-panel">
            <div className="admin-panel" id="admin-anonymous-codes-panel">
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  marginBottom: '10px',
                }}
              >
                <div>
                  <h2 className="admin-panel-title" style={{ marginBottom: '4px', color: 'var(--xmas-red)' }}>
                    Danh Sách Mã Quà Mọi Người (Không Kèm Tên)
                  </h2>
                  <p className="field-hint">
                    Các Mã ID được sắp xếp theo thứ tự A–Z (không theo thứ tự chọn) và <strong>tuyệt đối không hiển thị tên người tặng hay người nhận</strong> để Admin điểm danh hộp quà công tâm.
                  </p>
                </div>

                <button
                  type="button"
                  id="admin-copy-codes-btn"
                  className="btn btn-outline btn-sm"
                  disabled={filteredCodes.length === 0}
                  onClick={handleCopyCodes}
                >
                  {codesCopied ? <Check size={14} /> : <Copy size={14} />}
                  <span>{codesCopied ? 'Đã copy danh sách mã!' : 'Copy danh sách mã (không tên)'}</span>
                </button>
              </div>

              <div className="cabinet-filter-pills">
                <button
                  type="button"
                  className={`filter-pill-btn ${codesFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setCodesFilter('all')}
                >
                  Tất cả ({dashboard.anonymousGiftCodes.length})
                </button>
                <button
                  type="button"
                  className={`filter-pill-btn ${codesFilter === 'dropped' ? 'active' : ''}`}
                  onClick={() => setCodesFilter('dropped')}
                >
                  Đã nộp quà (
                  {dashboard.anonymousGiftCodes.filter((c) => c.giftDroppedOff).length})
                </button>
                <button
                  type="button"
                  className={`filter-pill-btn ${codesFilter === 'pending' ? 'active' : ''}`}
                  onClick={() => setCodesFilter('pending')}
                >
                  Chưa nộp quà (
                  {dashboard.anonymousGiftCodes.filter((c) => !c.giftDroppedOff).length})
                </button>
              </div>

              {filteredCodes.length === 0 ? (
                <p className="field-hint" style={{ marginTop: '14px' }}>
                  Chưa có Mã ID hộp quà nào được sinh ra (hoặc chưa khớp bộ lọc).
                </p>
              ) : (
                <div className="anon-code-grid" id="admin-anon-code-grid">
                  {filteredCodes.map((c) => (
                    <div
                      key={c.giftCode}
                      className={`anon-code-chip ${c.giftDroppedOff ? 'dropped' : ''}`}
                    >
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                        }}
                      >
                        <span className="anon-code-pill">{c.giftCode}</span>
                        {c.giftDroppedOff ? (
                          <span className="badge badge-success">Đã nộp</span>
                        ) : (
                          <span className="badge badge-neutral">Chưa nộp</span>
                        )}
                      </div>

                      <div className="admin-row-actions">
                        <button
                          type="button"
                          className={
                            c.giftDroppedOff ? 'btn btn-outline btn-sm' : 'btn btn-forest btn-sm'
                          }
                          disabled={lookupBusy}
                          onClick={() =>
                            handleToggleCodeDropoff(c.giftCode, !c.giftDroppedOff)
                          }
                        >
                          <PackageCheck size={13} />
                          <span>{c.giftDroppedOff ? 'Hủy tích' : 'Tích đã nộp'}</span>
                        </button>
                        <button
                          type="button"
                          className="btn btn-outline btn-sm"
                          onClick={() => {
                            setLookupCode(c.giftCode);
                            setLookupResult(null);
                            setLookupError('');
                          }}
                        >
                          <Search size={13} />
                          <span>Đưa xuống tra mã</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Gift Tag Lookup & Drop-off Panel (Moved to Codes Tab) */}
            <div
              className="admin-panel"
              style={{ borderColor: 'var(--xmas-red)', background: 'var(--snow-soft)' }}
              id="admin-gift-lookup-panel"
            >
              <h2 className="admin-panel-title" style={{ color: 'var(--xmas-red)' }}>
                Nhận Quà (18–22/12) &amp; Tra Mã Hộp Quà 2 Bước (Đêm 24/12)
              </h2>
              <p className="field-hint" style={{ marginBottom: '12px' }}>
                Trên hộp quà chỉ dán Mã ID <code>NOEL-XXXX</code>. Khi tập kết quà hãy bấm <strong>Đánh dấu đã nộp quà</strong> (không lộ tên ai). Đến đêm tiệc, bấm <strong>Tra người nhận</strong> trước để gọi chủ nhân lên bóc quà, rồi mới bấm bật mí Ông Già Noel!
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                <input
                  id="admin-gift-code-input"
                  type="text"
                  className="input"
                  style={{ maxWidth: '220px', textTransform: 'uppercase', fontWeight: 700 }}
                  placeholder="VD: NOEL-7K9P"
                  value={lookupCode}
                  onChange={(e) => setLookupCode(e.target.value.toUpperCase())}
                />
                <button
                  type="button"
                  id="admin-mark-dropoff-btn"
                  className="btn btn-forest btn-sm"
                  disabled={lookupBusy || !lookupCode.trim()}
                  onClick={() => handleMarkDropoff(true)}
                >
                  <PackageCheck size={15} />
                  <span>Đánh dấu đã nộp quà</span>
                </button>
                <button
                  type="button"
                  id="admin-lookup-recipient-btn"
                  className="btn btn-primary btn-sm"
                  disabled={lookupBusy || !lookupCode.trim()}
                  onClick={() => handleGiftLookup(false)}
                >
                  <Search size={15} />
                  <span>Tra người nhận (Bước 1)</span>
                </button>
              </div>

              {lookupError && (
                <div className="alert alert-error" style={{ marginTop: '12px' }}>
                  <span>{lookupError}</span>
                </div>
              )}

              {lookupResult && (
                <div
                  id="admin-lookup-result"
                  style={{
                    marginTop: '14px',
                    padding: '16px',
                    borderRadius: 'var(--radius-md)',
                    background: '#ffffff',
                    border: '1.5px solid var(--border-strong)',
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '14px',
                  }}
                >
                  <div>
                    <div className="field-hint">
                      Mã hộp quà: <strong>{lookupResult.giftCode}</strong> ·{' '}
                      {lookupResult.giftDroppedOff ? (
                        <span style={{ color: 'var(--status-success-text)', fontWeight: 700 }}>
                          Đã nộp quà
                        </span>
                      ) : (
                        <span>Chưa tích nộp quà</span>
                      )}
                    </div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 700, marginTop: '4px' }}>
                      Người nhận quà:{' '}
                      <span style={{ color: 'var(--xmas-red)' }} id="lookup-recipient-name">
                        {lookupResult.recipientName}
                      </span>
                      {lookupResult.recipientNickname
                        ? ` (${lookupResult.recipientNickname})`
                        : ''}
                    </div>
                    {lookupResult.giverName && (
                      <div
                        style={{
                          fontSize: '1.05rem',
                          fontWeight: 700,
                          marginTop: '4px',
                          color: 'var(--pine-green)',
                        }}
                        id="lookup-giver-name"
                      >
                        Ông Già Noel bí mật: {lookupResult.giverName}
                        {lookupResult.giverNickname
                          ? ` (${lookupResult.giverNickname})`
                          : ''}
                      </div>
                    )}
                  </div>

                  {!lookupResult.giverName && (
                    <button
                      type="button"
                      id="admin-reveal-giver-step2-btn"
                      className="btn btn-outline btn-sm"
                      onClick={() => handleGiftLookup(true)}
                      disabled={lookupBusy}
                    >
                      <Gift size={15} />
                      <span>Bật mí Ông Già Noel (Bước 2)</span>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {activeTab === 'event' && (
        <form className="admin-panel form-stack" onSubmit={handleSaveEvent}>
          <h2 className="admin-panel-title">Chỉnh sửa thông tin buổi tiệc</h2>

          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="ev-title">
                Tên sự kiện *
              </label>
              <input
                id="ev-title"
                type="text"
                className="input"
                value={eventDraft.title}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, title: e.target.value })
                }
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ev-subtitle">
                Phụ đề
              </label>
              <input
                id="ev-subtitle"
                type="text"
                className="input"
                value={eventDraft.subtitle}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, subtitle: e.target.value })
                }
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="ev-welcome">
              Lời chào trên thiệp mời
            </label>
            <textarea
              id="ev-welcome"
              className="textarea"
              value={eventDraft.welcomeMessage}
              onChange={(e) =>
                setEventDraft({ ...eventDraft, welcomeMessage: e.target.value })
              }
            />
          </div>

          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="ev-date">
                Ngày &amp; giờ đếm ngược *
              </label>
              <input
                id="ev-date"
                type="datetime-local"
                className="input"
                value={eventDateLocal}
                onChange={(e) => setEventDateLocal(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ev-date-label">
                Nhãn hiển thị thời gian
              </label>
              <input
                id="ev-date-label"
                type="text"
                className="input"
                value={eventDraft.eventDateLabel}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, eventDateLabel: e.target.value })
                }
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="ev-venue">
                Tên địa điểm *
              </label>
              <input
                id="ev-venue"
                type="text"
                className="input"
                value={eventDraft.venueName}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, venueName: e.target.value })
                }
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ev-budget">
                Ngân sách quà Secret Santa
              </label>
              <input
                id="ev-budget"
                type="text"
                className="input"
                value={eventDraft.budgetText}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, budgetText: e.target.value })
                }
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="ev-address">
                Địa chỉ / ghi chú địa điểm
              </label>
              <input
                id="ev-address"
                type="text"
                className="input"
                value={eventDraft.venueAddress}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, venueAddress: e.target.value })
                }
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ev-maps">
                Link chỉ đường Google Maps (để trống nếu Coming Soon)
              </label>
              <input
                id="ev-maps"
                type="url"
                className="input"
                value={eventDraft.mapsUrl}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, mapsUrl: e.target.value })
                }
              />
            </div>
          </div>

          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="ev-dress-title">
                Chủ đề Dresscode
              </label>
              <input
                id="ev-dress-title"
                type="text"
                className="input"
                value={eventDraft.dresscodeTitle}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, dresscodeTitle: e.target.value })
                }
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="ev-dress-desc">
                Mô tả Dresscode
              </label>
              <input
                id="ev-dress-desc"
                type="text"
                className="input"
                value={eventDraft.dresscodeDesc}
                onChange={(e) =>
                  setEventDraft({ ...eventDraft, dresscodeDesc: e.target.value })
                }
              />
            </div>
          </div>

          <div className="field">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span className="field-label">Bảng màu Dresscode</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  setEventDraft({
                    ...eventDraft,
                    dresscodeSwatches: [
                      ...eventDraft.dresscodeSwatches,
                      { name: 'Màu mới', hex: '#B5121B' },
                    ],
                  })
                }
              >
                <Plus size={14} />
                <span>Thêm màu</span>
              </button>
            </div>
            <div style={{ display: 'grid', gap: '8px' }}>
              {eventDraft.dresscodeSwatches.map((sw, idx) => (
                <div
                  key={idx}
                  style={{ display: 'flex', gap: '8px', alignItems: 'center' }}
                >
                  <input
                    type="color"
                    value={sw.hex}
                    onChange={(e) => {
                      const next = [...eventDraft.dresscodeSwatches];
                      next[idx] = { ...sw, hex: e.target.value };
                      setEventDraft({ ...eventDraft, dresscodeSwatches: next });
                    }}
                    style={{
                      width: '44px',
                      height: '40px',
                      padding: '2px',
                      border: '1px solid var(--border-strong)',
                      borderRadius: '6px',
                    }}
                  />
                  <input
                    type="text"
                    className="input"
                    value={sw.name}
                    placeholder="Tên màu"
                    onChange={(e) => {
                      const next = [...eventDraft.dresscodeSwatches];
                      next[idx] = { ...sw, name: e.target.value };
                      setEventDraft({ ...eventDraft, dresscodeSwatches: next });
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const next = eventDraft.dresscodeSwatches.filter(
                        (_, i) => i !== idx
                      );
                      setEventDraft({ ...eventDraft, dresscodeSwatches: next });
                    }}
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="field">
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <span className="field-label">Thể lệ Secret Santa</span>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() =>
                  setEventDraft({
                    ...eventDraft,
                    rules: [...eventDraft.rules, ''],
                  })
                }
              >
                <Plus size={14} />
                <span>Thêm quy định</span>
              </button>
            </div>
            <div style={{ display: 'grid', gap: '8px' }}>
              {eventDraft.rules.map((rule, idx) => (
                <div key={idx} style={{ display: 'flex', gap: '8px' }}>
                  <input
                    type="text"
                    className="input"
                    value={rule}
                    placeholder={`Quy định #${idx + 1}`}
                    onChange={(e) => {
                      const next = [...eventDraft.rules];
                      next[idx] = e.target.value;
                      setEventDraft({ ...eventDraft, rules: next });
                    }}
                  />
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() =>
                      setEventDraft({
                        ...eventDraft,
                        rules: eventDraft.rules.filter((_, i) => i !== idx),
                      })
                    }
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div>
            <button
              type="submit"
              id="admin-save-event-btn"
              className="btn btn-primary btn-lg"
              disabled={busyAction}
            >
              <Save size={17} />
              <span>{busyAction ? 'Đang lưu...' : 'Lưu thông tin sự kiện'}</span>
            </button>
          </div>
        </form>
      )}

      {activeTab === 'milestones' && (
        <form className="admin-panel form-stack" onSubmit={handleSaveEvent}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <h2 className="admin-panel-title" style={{ marginBottom: 0 }}>
              4 Mốc Thời Gian Hành Trình Chibi
            </h2>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={() =>
                setEventDraft({
                  ...eventDraft,
                  milestones: [
                    ...eventDraft.milestones,
                    {
                      key: `m-${Date.now()}`,
                      dateRange: '24/12',
                      title: 'Mốc mới',
                      description: '',
                      chibi: 'party',
                    },
                  ],
                })
              }
            >
              <Plus size={15} />
              <span>Thêm mốc</span>
            </button>
          </div>

          <div style={{ display: 'grid', gap: '12px' }}>
            {eventDraft.milestones.map((item, idx) => (
              <div key={`${item.key}-${idx}`} className="wishlist-editor-row">
                <div className="wishlist-editor-head">
                  <span>Mốc #{idx + 1}</span>
                  <div style={{ display: 'flex', gap: '4px' }}>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={idx === 0}
                      onClick={() => {
                        const next = [...eventDraft.milestones];
                        [next[idx - 1], next[idx]] = [next[idx], next[idx - 1]];
                        setEventDraft({ ...eventDraft, milestones: next });
                      }}
                    >
                      <ArrowUp size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      disabled={idx === eventDraft.milestones.length - 1}
                      onClick={() => {
                        const next = [...eventDraft.milestones];
                        [next[idx + 1], next[idx]] = [next[idx], next[idx + 1]];
                        setEventDraft({ ...eventDraft, milestones: next });
                      }}
                    >
                      <ArrowDown size={14} />
                    </button>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() =>
                        setEventDraft({
                          ...eventDraft,
                          milestones: eventDraft.milestones.filter(
                            (_, i) => i !== idx
                          ),
                        })
                      }
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
                <div className="wishlist-editor-fields">
                  <input
                    type="text"
                    className="input"
                    placeholder="Khoảng ngày (vd: 18/12 – 22/12)"
                    value={item.dateRange}
                    onChange={(e) => {
                      const next = [...eventDraft.milestones];
                      next[idx] = { ...item, dateRange: e.target.value };
                      setEventDraft({ ...eventDraft, milestones: next });
                    }}
                  />
                  <input
                    type="text"
                    className="input"
                    placeholder="Tên mốc"
                    value={item.title}
                    onChange={(e) => {
                      const next = [...eventDraft.milestones];
                      next[idx] = { ...item, title: e.target.value };
                      setEventDraft({ ...eventDraft, milestones: next });
                    }}
                  />
                  <select
                    className="select"
                    value={item.chibi}
                    onChange={(e) => {
                      const next = [...eventDraft.milestones];
                      next[idx] = {
                        ...item,
                        chibi: e.target.value as
                          | 'register'
                          | 'surprise'
                          | 'dropoff'
                          | 'party',
                      };
                      setEventDraft({ ...eventDraft, milestones: next });
                    }}
                  >
                    <option value="register">Chibi Tuần Lộc (Đăng ký)</option>
                    <option value="surprise">Chibi Santa (Tạo bất ngờ)</option>
                    <option value="dropoff">Chibi Hộp Quà (Nhận quà)</option>
                    <option value="party">Chibi Cây Thông (Diễn ra)</option>
                  </select>
                  <input
                    type="text"
                    className="input"
                    placeholder="Mô tả ngắn..."
                    value={item.description}
                    onChange={(e) => {
                      const next = [...eventDraft.milestones];
                      next[idx] = { ...item, description: e.target.value };
                      setEventDraft({ ...eventDraft, milestones: next });
                    }}
                  />
                </div>
              </div>
            ))}
          </div>

          <div>
            <button
              type="submit"
              className="btn btn-primary btn-lg"
              disabled={busyAction}
            >
              <Save size={17} />
              <span>{busyAction ? 'Đang lưu...' : 'Lưu các mốc thời gian'}</span>
            </button>
          </div>
        </form>
      )}

      {/* Edit Guest Modal */}
      {editingGuest && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3 className="modal-title" style={{ marginBottom: '12px' }}>
              Chỉnh sửa khách mời
            </h3>
            <form onSubmit={handleSaveEditGuest} className="form-stack">
              <div className="field">
                <label className="field-label" htmlFor="edit-guest-name">
                  Tên hiển thị *
                </label>
                <input
                  id="edit-guest-name"
                  type="text"
                  className="input"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  required
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="edit-guest-google-email">
                  Gmail đăng nhập Google (ví dụ: abc@gmail.com)
                </label>
                <input
                  id="edit-guest-google-email"
                  type="text"
                  className="input"
                  placeholder="tuanla90@gmail.com"
                  value={editGoogleEmail}
                  onChange={(e) => setEditGoogleEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="edit-guest-email">
                  Email nội bộ (@ncb-bank.vn)
                </label>
                <input
                  id="edit-guest-email"
                  type="text"
                  className="input"
                  placeholder="tuanla2@ncb-bank.vn"
                  value={editEmail}
                  onChange={(e) => setEditEmail(e.target.value)}
                />
              </div>
              <div className="field">
                <label className="field-label" htmlFor="edit-guest-nick">
                  Biệt danh
                </label>
                <input
                  id="edit-guest-nick"
                  type="text"
                  className="input"
                  value={editNickname}
                  onChange={(e) => setEditNickname(e.target.value)}
                />
              </div>
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setEditingGuest(null)}
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={busyAction}
                >
                  Lưu thay đổi
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reveal Pairings Password Modal */}
      {showRevealModal && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3 className="modal-title" style={{ marginBottom: '8px' }}>
              Xác nhận xem bảng đối chiếu bí mật
            </h3>
            <p className="field-hint" style={{ marginBottom: '14px' }}>
              Thao tác này sẽ giải mã danh sách Mã ID &amp; cặp ghép hiện tại. Nhập lại mật khẩu Admin nếu bạn thực sự cần kiểm tra.
            </p>
            <form onSubmit={handleRevealPairings} className="form-stack">
              <input
                id="reveal-password-input"
                type="password"
                className="input"
                placeholder="Nhập lại mật khẩu Admin..."
                value={revealPassword}
                onChange={(e) => setRevealPassword(e.target.value)}
                autoFocus
              />
              {revealError && (
                <div className="alert alert-error">
                  <span>{revealError}</span>
                </div>
              )}
              <div className="modal-actions">
                <button
                  type="button"
                  className="btn btn-outline"
                  onClick={() => setShowRevealModal(false)}
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  id="confirm-reveal-btn"
                  className="btn btn-primary"
                  disabled={busyAction}
                >
                  Xác nhận mở
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Reset All Picks Confirmation Modal */}
      {confirmResetAll && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <h3 className="modal-title" style={{ marginBottom: '10px' }}>
              Reset toàn bộ lượt chọn Secret Santa?
            </h3>
            <div className="alert alert-warn" style={{ marginBottom: '14px' }}>
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>
                Tất cả các cặp ghép, Mã ID hộp quà và manh mối ẩn danh hiện tại sẽ bị xóa để mọi người chọn lại từ đầu.
              </span>
            </div>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => setConfirmResetAll(false)}
              >
                Hủy
              </button>
              <button
                type="button"
                id="confirm-reset-all-btn"
                className="btn btn-danger"
                onClick={handleResetAllPicks}
                disabled={busyAction}
              >
                Xác nhận Reset tất cả
              </button>
            </div>
          </div>
        </div>
      )}

      <AdminFactoryResetModal
        open={showFactoryResetModal}
        onClose={() => setShowFactoryResetModal(false)}
        onResetCompleted={async () => {
          setPairings(null);
          setLookupResult(null);
          await loadDashboard();
          await onEventUpdated();
          showSuccess(
            'Đã khôi phục toàn bộ cơ sở dữ liệu về mặc định 40 thành viên TT Data & AIML.'
          );
        }}
      />

      {/* Zoom Photo Lightbox */}
      {zoomPhoto && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomPhoto(null)}
        >
          <div className="modal-card lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 className="modal-title" style={{ fontSize: '1.1rem' }}>
                {zoomPhoto.caption}
              </h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setZoomPhoto(null)}
                aria-label="Đóng ảnh"
              >
                <X size={18} />
              </button>
            </div>
            <img
              src={zoomPhoto.src}
              alt={zoomPhoto.caption}
              className="lightbox-full-img"
            />
          </div>
        </div>
      )}
    </div>
  );
}
