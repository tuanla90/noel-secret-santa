import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Lock,
  Search,
  ShieldAlert,
  UserCheck,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  GoogleUnlinkedGuestOption,
  GuestPublicSummary,
  MePayload,
} from '../types';
import { matchesSearchQuery } from '../utils/text';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    ux_mode?: 'popup' | 'redirect';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
      locale?: string;
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

/**
 * Thuộc tính đầu vào cho thẻ Đăng nhập bằng Google (Google Identity Services).
 */
export interface GoogleLoginCardProps {
  googleClientId: string;
  guests: GuestPublicSummary[];
  onAuthenticated: (payload: MePayload) => Promise<void>;
}

const RSVP_SHORT: Record<string, string> = {
  attending: 'Tham gia',
  remote_gift: 'Gửi quà',
  unsure: 'Đang xếp lịch',
  pending: 'Chưa RSVP',
};

const GSI_SCRIPT_ID = 'google-identity-services-sdk';

function isEmbeddedWebView(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  return /Zalo|FBAN|FBAV|Instagram|Line\//i.test(ua);
}

/**
 * Giao diện xác thực chính chủ qua Google OAuth 2.0 (Sign in with Google)
 * kèm bước liên kết 1-1 cố định với tên thành viên ở lần đăng nhập đầu tiên.
 */
export function GoogleLoginCard({
  googleClientId,
  guests,
  onAuthenticated,
}: GoogleLoginCardProps) {
  const buttonContainerRef = useRef<HTMLDivElement | null>(null);
  const onAuthRef = useRef(onAuthenticated);
  onAuthRef.current = onAuthenticated;

  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorText, setErrorText] = useState('');

  // Trạng thái liên kết tên thành viên ở lần đầu đăng nhập bằng Gmail cá nhân
  const [pendingLink, setPendingLink] = useState<{
    linkToken: string;
    email: string;
    googleName: string;
    availableGuests: GoogleUnlinkedGuestOption[];
  } | null>(null);
  const [linkSearch, setLinkSearch] = useState('');
  const [selectedGuestId, setSelectedGuestId] = useState<number | null>(null);
  const [linkingBusy, setLinkingBusy] = useState(false);

  // Bảng xem tiến độ Wishlist chỉ đọc
  const [showDirectory, setShowDirectory] = useState(false);
  const [searchGuest, setSearchGuest] = useState('');

  const embeddedBrowser = useMemo(() => isEmbeddedWebView(), []);

  useEffect(() => {
    if (!googleClientId) return;

    if (window.google?.accounts?.id) {
      setSdkReady(true);
      return;
    }

    const existing = document.getElementById(
      GSI_SCRIPT_ID
    ) as HTMLScriptElement | null;
    if (existing) {
      const onLoad = () => setSdkReady(true);
      const onError = () =>
        setSdkError(
          'Không tải được bộ công cụ đăng nhập Google. Vui lòng kiểm tra kết nối mạng hoặc tắt trình chặn quảng cáo.'
        );
      existing.addEventListener('load', onLoad);
      existing.addEventListener('error', onError);
      return () => {
        existing.removeEventListener('load', onLoad);
        existing.removeEventListener('error', onError);
      };
    }

    const script = document.createElement('script');
    script.id = GSI_SCRIPT_ID;
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => setSdkReady(true);
    script.onerror = () =>
      setSdkError(
        'Không tải được bộ công cụ đăng nhập Google. Vui lòng kiểm tra kết nối mạng.'
      );
    document.head.appendChild(script);
  }, [googleClientId]);

  useEffect(() => {
    if (!googleClientId || !sdkReady || pendingLink) return;
    const gsi = window.google?.accounts?.id;
    const container = buttonContainerRef.current;
    if (!gsi || !container) return;

    container.innerHTML = '';
    gsi.initialize({
      client_id: googleClientId,
      ux_mode: 'popup',
      callback: async (response: GoogleCredentialResponse) => {
        const cred = response?.credential || '';
        if (!cred) {
          setErrorText('Không nhận được mã xác thực từ Google. Vui lòng thử lại.');
          return;
        }
        setVerifying(true);
        setErrorText('');
        try {
          const res = await api.loginWithGoogle(cred);
          if (res.status === 'authenticated') {
            await onAuthRef.current(res.me);
          } else {
            setPendingLink({
              linkToken: res.linkToken,
              email: res.googleProfile.email,
              googleName: res.googleProfile.name,
              availableGuests: res.availableGuests,
            });
            setSelectedGuestId(null);
            setLinkSearch('');
          }
        } catch (err) {
          setErrorText(
            err instanceof ApiError
              ? err.message
              : 'Xác thực Google thất bại. Vui lòng thử lại.'
          );
        } finally {
          setVerifying(false);
        }
      },
    });

    gsi.renderButton(container, {
      type: 'standard',
      theme: 'outline',
      size: 'large',
      text: 'signin_with',
      shape: 'pill',
      logo_alignment: 'left',
      width: 300,
      locale: 'vi',
    });
  }, [googleClientId, sdkReady, pendingLink]);

  const filteredUnlinked = useMemo(() => {
    if (!pendingLink) return [];
    return pendingLink.availableGuests.filter((g) =>
      matchesSearchQuery(linkSearch, g.name, g.nickname)
    );
  }, [pendingLink, linkSearch]);

  const filteredGuests = useMemo(() => {
    return guests.filter((g) =>
      matchesSearchQuery(searchGuest, g.name, g.nickname)
    );
  }, [guests, searchGuest]);

  const handleConfirmLink = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingLink || !selectedGuestId) {
      setErrorText('Vui lòng chọn đúng tên của bạn trong danh sách.');
      return;
    }
    setLinkingBusy(true);
    setErrorText('');
    try {
      const mePayload = await api.linkGoogleAccount(
        pendingLink.linkToken,
        selectedGuestId
      );
      setPendingLink(null);
      await onAuthenticated(mePayload);
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : 'Không thể liên kết tài khoản Google lúc này.'
      );
    } finally {
      setLinkingBusy(false);
    }
  };

  return (
    <div className="guest-selector-card" id="google-login-card">
      <div style={{ maxWidth: '580px', margin: '0 auto', padding: '8px 0 12px' }}>
        <div style={{ textAlign: 'center', marginBottom: '20px' }}>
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
            <span>Xác thực chính chủ Google OAuth 2.0</span>
          </div>
          <h3 style={{ fontSize: '1.45rem', fontWeight: 700, marginBottom: '6px' }}>
            {pendingLink
              ? 'Liên kết tài khoản Google của bạn'
              : 'Đăng nhập bằng Google (Gmail)'}
          </h3>
          <p className="field-hint">
            {pendingLink
              ? 'Chỉ cần chọn đúng tên của bạn 1 lần duy nhất. Từ lần sau bấm Đăng nhập bằng Google là vào thẳng!'
              : 'Sử dụng tài khoản Google cá nhân của bạn để bảo vệ tuyệt đối hồ sơ Wishlist & kết quả bốc thăm Secret Santa.'}
          </p>
        </div>

        {embeddedBrowser && (
          <div className="alert alert-warn" style={{ marginBottom: '16px' }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              Bạn đang mở link bên trong ứng dụng chat (Zalo/Messenger). Nếu Google chặn cửa sổ đăng nhập, hãy bấm nút tùy chọn ở góc trên và chọn{' '}
              <strong>Mở bằng trình duyệt (Safari / Chrome)</strong> nhé!
            </span>
          </div>
        )}

        {!googleClientId ? (
          <div className="alert alert-warn" id="google-missing-client-id">
            <ShieldAlert size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              <strong>Chưa cấu hình Google Client ID:</strong> Chủ tiệc vui lòng truy cập{' '}
              <a href="/admin" style={{ fontWeight: 700, textDecoration: 'underline' }}>
                trang Quản lý (/admin)
              </a>{' '}
              để dán mã <code>GOOGLE_CLIENT_ID</code> kích hoạt nút đăng nhập Google.
            </div>
          </div>
        ) : pendingLink ? (
          <form onSubmit={handleConfirmLink} className="form-stack" style={{ gap: '16px' }}>
            <div
              style={{
                padding: '12px 16px',
                borderRadius: '12px',
                background: 'rgba(20, 107, 83, 0.08)',
                border: '1px solid rgba(20, 107, 83, 0.22)',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <CheckCircle2 size={18} style={{ color: 'var(--forest)', flexShrink: 0 }} />
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                    {pendingLink.email}
                  </div>
                  {pendingLink.googleName && (
                    <div className="field-hint">
                      Tài khoản Google: {pendingLink.googleName}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                onClick={() => {
                  setPendingLink(null);
                  setErrorText('');
                }}
              >
                Đổi Gmail khác
              </button>
            </div>

            <div className="alert alert-warn" style={{ padding: '10px 14px' }}>
              <ShieldAlert size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
              <span style={{ fontSize: '0.86rem' }}>
                <strong>Lưu ý minh bạch:</strong> Địa chỉ Gmail thật{' '}
                <strong>{pendingLink.email}</strong> sẽ được ghi nhận vào danh sách quản trị của BTC và khóa cố định 1-1 với tên bạn chọn. Vui lòng chọn đúng tên của chính bạn.
              </span>
            </div>

            <div className="search-box" style={{ width: '100%' }}>
              <Search size={16} className="search-box-icon" />
              <input
                id="google-link-search-input"
                type="text"
                className="input"
                placeholder="Tìm tên của bạn trong danh sách..."
                value={linkSearch}
                onChange={(e) => setLinkSearch(e.target.value)}
              />
            </div>

            <div
              style={{
                maxHeight: '260px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                gap: '8px',
                padding: '4px 2px',
              }}
            >
              {filteredUnlinked.length === 0 ? (
                <p className="field-hint" style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '16px 0' }}>
                  Không tìm thấy tên chưa liên kết phù hợp. Nếu tên của bạn đã bị ai đó liên kết nhầm, hãy báo BTC gỡ liên kết ngay nhé!
                </p>
              ) : (
                filteredUnlinked.map((g) => {
                  const isSelected = selectedGuestId === g.id;
                  return (
                    <button
                      key={g.id}
                      type="button"
                      id={`google-link-guest-${g.id}`}
                      className="guest-pick-tile"
                      onClick={() => setSelectedGuestId(g.id)}
                      style={{
                        textAlign: 'left',
                        padding: '10px 12px',
                        borderColor: isSelected ? 'var(--burgundy)' : undefined,
                        background: isSelected ? 'rgba(181, 18, 27, 0.06)' : undefined,
                      }}
                    >
                      <div style={{ fontWeight: 700 }}>{g.name}</div>
                      {g.nickname && (
                        <div className="field-hint">{g.nickname}</div>
                      )}
                    </button>
                  );
                })
              )}
            </div>

            {errorText && (
              <div className="alert alert-error" role="alert">
                <span>{errorText}</span>
              </div>
            )}

            <button
              type="submit"
              id="confirm-google-link-btn"
              className="btn btn-primary btn-lg"
              style={{ width: '100%', justifyContent: 'center' }}
              disabled={!selectedGuestId || linkingBusy}
            >
              <UserCheck size={17} />
              <span>
                {linkingBusy
                  ? 'Đang liên kết tài khoản...'
                  : selectedGuestId
                    ? `Xác nhận tôi là ${
                        pendingLink.availableGuests.find((x) => x.id === selectedGuestId)
                          ?.name || ''
                      }`
                    : 'Chọn tên của bạn để tiếp tục'}
              </span>
            </button>
          </form>
        ) : (
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px',
              padding: '12px 0 8px',
            }}
          >
            <div
              ref={buttonContainerRef}
              id="google-signin-button-slot"
              style={{ minHeight: '44px', display: 'flex', justifyContent: 'center' }}
            />

            {!sdkReady && !sdkError && (
              <p className="field-hint">Đang tải nút Đăng nhập Google...</p>
            )}

            {verifying && (
              <p className="field-hint" style={{ fontWeight: 600, color: 'var(--burgundy)' }}>
                Đang xác thực chữ ký bảo mật với Google...
              </p>
            )}

            {sdkError && (
              <div className="alert alert-error" style={{ width: '100%' }}>
                <span>{sdkError}</span>
              </div>
            )}

            {errorText && (
              <div className="alert alert-error" role="alert" style={{ width: '100%' }}>
                <span>{errorText}</span>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Bảng xem tiến độ chung chỉ đọc */}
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
