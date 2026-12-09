import { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Search,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  GuestEmailAuthMode,
  GuestPublicSummary,
  MePayload,
} from '../types';
import { matchesSearchQuery } from '../utils/text';

/**
 * Thuộc tính đầu vào cho thẻ đăng nhập Email @ncb-bank.vn.
 */
export interface EmailLoginCardProps {
  guests: GuestPublicSummary[];
  onAuthenticated: (payload: MePayload) => Promise<void>;
}

const RSVP_SHORT: Record<string, string> = {
  attending: 'Tham gia',
  remote_gift: 'Gửi quà',
  unsure: 'Đang xếp lịch',
  pending: 'Chưa RSVP',
};

function normalizePreviewEmail(raw: string): string {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return '';
  return trimmed.includes('@') ? trimmed : `${trimmed}@ncb-bank.vn`;
}

/**
 * Thẻ đăng nhập chính thức bằng Email công ty (@ncb-bank.vn) và Mã nhân sự
 * (tự động hỗ trợ PIN 4 số riêng cho các bạn TTS/CTV chưa gắn Mã nhân sự trong danh bạ).
 */
export function EmailLoginCard({
  guests,
  onAuthenticated,
}: EmailLoginCardProps) {
  const [emailInput, setEmailInput] = useState('');
  const [authMode, setAuthMode] = useState<GuestEmailAuthMode>('employee_code');
  const [matchedName, setMatchedName] = useState('');
  const [checkedEmail, setCheckedEmail] = useState('');

  const [credential, setCredential] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [showSecret, setShowSecret] = useState(false);

  const [checkingEmail, setCheckingEmail] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState('');

  const [showDirectory, setShowDirectory] = useState(false);
  const [searchGuest, setSearchGuest] = useState('');

  const filteredGuests = useMemo(() => {
    return guests.filter((g) =>
      matchesSearchQuery(searchGuest, g.name, g.nickname)
    );
  }, [guests, searchGuest]);

  const handleInspectEmail = async (rawValue: string) => {
    const candidate = normalizePreviewEmail(rawValue);
    if (!candidate || candidate === checkedEmail) return;

    setCheckingEmail(true);
    try {
      const info = await api.checkEmailAuth(candidate);
      setCheckedEmail(info.email);
      setMatchedName(info.guestName);
      if (info.authMode !== authMode) {
        setAuthMode(info.authMode);
        setCredential('');
        setConfirmPin('');
      }
      setErrorText('');
    } catch (err) {
      setCheckedEmail('');
      setMatchedName('');
      if (err instanceof ApiError && err.status === 404) {
        setErrorText(err.message);
      }
    } finally {
      setCheckingEmail(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorText('');

    const normalizedEmail = normalizePreviewEmail(emailInput);
    if (!normalizedEmail) {
      setErrorText('Vui lòng nhập địa chỉ email @ncb-bank.vn của bạn.');
      return;
    }

    // Nếu người dùng chưa rời ô email để kiểm tra chế độ xác thực (vd: TTS chưa có mã NS)
    let currentMode = authMode;
    if (normalizedEmail !== checkedEmail) {
      try {
        setCheckingEmail(true);
        const info = await api.checkEmailAuth(normalizedEmail);
        setCheckedEmail(info.email);
        setMatchedName(info.guestName);
        currentMode = info.authMode;
        if (info.authMode !== authMode) {
          setAuthMode(info.authMode);
          setCredential('');
          setConfirmPin('');
          setCheckingEmail(false);
          return;
        }
      } catch (err) {
        setCheckingEmail(false);
        setErrorText(
          err instanceof ApiError
            ? err.message
            : 'Không kiểm tra được email lúc này. Vui lòng thử lại.'
        );
        return;
      } finally {
        setCheckingEmail(false);
      }
    }

    const cleanCred = credential.trim();
    if (currentMode === 'employee_code') {
      if (!cleanCred) {
        setErrorText(
          'Vui lòng nhập Mã nhân sự của bạn (ví dụ: 1.2024.A10734 hoặc A10734).'
        );
        return;
      }
    } else {
      if (!/^\d{4}$/.test(cleanCred)) {
        setErrorText('Mã PIN cá nhân phải gồm đúng 4 chữ số (0–9).');
        return;
      }
      if (currentMode === 'pin_setup' && cleanCred !== confirmPin.trim()) {
        setErrorText('Hai lần nhập mã PIN 4 chữ số chưa khớp nhau.');
        return;
      }
    }

    setSubmitting(true);
    try {
      const payload = await api.loginWithEmail({
        email: normalizedEmail,
        credential: cleanCred,
        confirmPin: currentMode === 'pin_setup' ? confirmPin.trim() : undefined,
      });
      await onAuthenticated(payload);
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : 'Không thể đăng nhập lúc này. Vui lòng thử lại.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="guest-selector-card" id="email-login-card">
      <div
        style={{
          maxWidth: '540px',
          margin: '0 auto',
          padding: '8px 0 12px',
        }}
      >
        <div style={{ textAlign: 'center', marginBottom: '22px' }}>
          <div
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '8px',
              padding: '6px 14px',
              borderRadius: '999px',
              background: 'rgba(181, 18, 27, 0.08)',
              color: 'var(--burgundy)',
              fontSize: '0.84rem',
              fontWeight: 700,
              marginBottom: '10px',
            }}
          >
            <Lock size={14} />
            <span>Xác thực thành viên TT Data &amp; AIML</span>
          </div>
          <h3 style={{ fontSize: '1.45rem', fontWeight: 700, marginBottom: '6px' }}>
            Đăng nhập bằng Email NCB
          </h3>
          <p className="field-hint">
            Nhập email <strong>@ncb-bank.vn</strong> (hoặc chỉ tên tài khoản trước dấu @) và{' '}
            <strong>Mã nhân sự</strong> để mở hồ sơ Wishlist &amp; Secret Santa của riêng bạn.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="form-stack" style={{ gap: '16px' }}>
          <div className="field">
            <label className="field-label" htmlFor="ncb-email-input">
              Email công ty (@ncb-bank.vn) *
            </label>
            <div style={{ position: 'relative' }}>
              <input
                id="ncb-email-input"
                type="text"
                inputMode="email"
                autoComplete="username"
                className="input"
                placeholder="Ví dụ: tuanla2 hoặc tuanla2@ncb-bank.vn"
                value={emailInput}
                onChange={(e) => {
                  setEmailInput(e.target.value);
                  if (errorText) setErrorText('');
                }}
                onBlur={(e) => {
                  if (e.target.value.trim()) {
                    void handleInspectEmail(e.target.value);
                  }
                }}
              />
            </div>
            {emailInput.trim() && !emailInput.includes('@') && (
              <div className="field-hint" style={{ marginTop: '4px' }}>
                Hệ thống sẽ tự nhận diện là:{' '}
                <strong>{normalizePreviewEmail(emailInput)}</strong>
              </div>
            )}
            {matchedName && checkedEmail === normalizePreviewEmail(emailInput) && (
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  marginTop: '6px',
                  color: 'var(--forest)',
                  fontSize: '0.88rem',
                  fontWeight: 600,
                }}
              >
                <CheckCircle2 size={15} />
                <span>Xin chào {matchedName}!</span>
              </div>
            )}
          </div>

          {authMode === 'employee_code' ? (
            <div className="field">
              <label className="field-label" htmlFor="ncb-employee-code-input">
                Mã nhân sự *
              </label>
              <div className="pin-input-wrap">
                <input
                  id="ncb-employee-code-input"
                  type={showSecret ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="input"
                  placeholder="Ví dụ: 1.2024.A10734 hoặc A10734"
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                />
                <button
                  type="button"
                  className="pin-eye-btn"
                  onClick={() => setShowSecret((v) => !v)}
                  aria-label={showSecret ? 'Ẩn mã nhân sự' : 'Hiện mã nhân sự'}
                >
                  {showSecret ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <p className="field-hint" style={{ marginTop: '4px' }}>
                Chấp nhận cả mã đầy đủ (<code>1.2024.A10734</code>) lẫn mã ngắn (<code>A10734</code>).
              </p>
            </div>
          ) : (
            <>
              <div className="alert alert-warn" style={{ padding: '10px 14px' }}>
                <KeyRound size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
                <span style={{ fontSize: '0.88rem' }}>
                  {authMode === 'pin_setup'
                    ? 'Email của bạn chưa gắn Mã nhân sự trong danh bạ — hãy tự đặt Mã PIN 4 số cho lần đăng nhập đầu tiên.'
                    : 'Nhập Mã PIN 4 chữ số bạn đã đặt cho email này.'}
                </span>
              </div>

              <div className="field">
                <label className="field-label" htmlFor="ncb-fallback-pin-input">
                  {authMode === 'pin_setup' ? 'Đặt mã PIN 4 số mới *' : 'Mã PIN 4 số *'}
                </label>
                <div className="pin-input-wrap">
                  <input
                    id="ncb-fallback-pin-input"
                    type={showSecret ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    className="input pin-input"
                    placeholder="0000"
                    value={credential}
                    onChange={(e) =>
                      setCredential(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                  />
                  <button
                    type="button"
                    className="pin-eye-btn"
                    onClick={() => setShowSecret((v) => !v)}
                    aria-label={showSecret ? 'Ẩn mã PIN' : 'Hiện mã PIN'}
                  >
                    {showSecret ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {authMode === 'pin_setup' && (
                <div className="field">
                  <label
                    className="field-label"
                    htmlFor="ncb-fallback-pin-confirm"
                  >
                    Nhập lại mã PIN 4 số *
                  </label>
                  <input
                    id="ncb-fallback-pin-confirm"
                    type={showSecret ? 'text' : 'password'}
                    inputMode="numeric"
                    maxLength={4}
                    className="input pin-input"
                    placeholder="0000"
                    value={confirmPin}
                    onChange={(e) =>
                      setConfirmPin(e.target.value.replace(/\D/g, '').slice(0, 4))
                    }
                  />
                </div>
              )}
            </>
          )}

          {errorText && (
            <div className="alert alert-error" role="alert" id="email-auth-error">
              <span>{errorText}</span>
            </div>
          )}

          <button
            type="submit"
            id="email-login-submit-btn"
            className="btn btn-primary btn-lg"
            style={{ width: '100%', justifyContent: 'center' }}
            disabled={submitting || checkingEmail}
          >
            <KeyRound size={17} />
            <span>
              {submitting
                ? 'Đang xác thực...'
                : checkingEmail
                  ? 'Đang kiểm tra email...'
                  : authMode === 'pin_setup'
                    ? 'Tạo PIN & Đăng nhập'
                    : 'Đăng nhập Secret Santa'}
            </span>
          </button>
        </form>
      </div>

      {/* Bảng xem tiến độ chung (chỉ xem trạng thái Wishlist/RSVP, không cho bấm đăng nhập theo tên) */}
      <div
        style={{
          marginTop: '24px',
          paddingTop: '18px',
          borderTop: '1px dashed var(--border-warm, rgba(120, 80, 50, 0.2))',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <button
            type="button"
            id="toggle-member-progress-btn"
            className="btn btn-outline btn-sm"
            onClick={() => setShowDirectory((v) => !v)}
          >
            <Users size={15} />
            <span>
              {showDirectory
                ? 'Ẩn danh sách tiến độ thành viên'
                : `Xem tiến độ Wishlist của ${guests.length} thành viên`}
            </span>
          </button>

          {showDirectory && (
            <div className="search-box">
              <Search size={15} className="search-box-icon" />
              <input
                id="guest-progress-search-input"
                type="text"
                className="input"
                placeholder="Tìm tên đồng nghiệp..."
                value={searchGuest}
                onChange={(e) => setSearchGuest(e.target.value)}
              />
            </div>
          )}
        </div>

        {showDirectory && (
          <div className="guest-name-grid" style={{ marginTop: '14px' }}>
            {filteredGuests.map((g) => (
              <div
                key={g.id}
                className="guest-pick-tile"
                style={{ cursor: 'default' }}
              >
                <div className="guest-tile-top">
                  <div>
                    <div className="guest-tile-name">{g.name}</div>
                    {g.nickname && (
                      <div className="guest-tile-nick">{g.nickname}</div>
                    )}
                  </div>
                  <span
                    className={
                      g.hasWishlist ? 'badge badge-success' : 'badge badge-neutral'
                    }
                  >
                    <span>{g.hasWishlist ? 'Đã có wishlist' : 'Chưa điền'}</span>
                  </span>
                </div>
                <div className="guest-tile-meta">
                  <span>{RSVP_SHORT[g.rsvpStatus] || 'Chưa RSVP'}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
