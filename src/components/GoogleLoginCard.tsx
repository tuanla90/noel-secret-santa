import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Lock,
  Search,
  ShieldAlert,
  Users,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type { GuestPublicSummary, MePayload } from '../types';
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
 * Thuộc tính đầu vào cho thẻ Đăng nhập bằng Google (khớp cứng email @ncb-bank.vn).
 */
export interface GoogleLoginCardProps {
  googleClientId: string;
  allowLocalDevLogin?: boolean;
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
 * Giao diện đăng nhập Google OAuth 2.0 bắt buộc khớp chính xác email @ncb-bank.vn trong danh sách.
 */
export function GoogleLoginCard({
  googleClientId,
  allowLocalDevLogin,
  guests,
  onAuthenticated,
}: GoogleLoginCardProps) {
  const [devGuestId, setDevGuestId] = useState<string>('');
  const buttonContainerRef = useRef<HTMLDivElement | null>(null);
  const onAuthRef = useRef(onAuthenticated);
  onAuthRef.current = onAuthenticated;

  const [sdkReady, setSdkReady] = useState(false);
  const [sdkError, setSdkError] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [errorText, setErrorText] = useState('');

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
    if (!googleClientId || !sdkReady) return;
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
            setErrorText(
              'Email này không nằm trong danh sách được phép truy cập. Vui lòng dùng đúng email @ncb-bank.vn của bạn.'
            );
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
  }, [googleClientId, sdkReady]);

  const filteredGuests = useMemo(() => {
    return guests.filter((g) =>
      matchesSearchQuery(searchGuest, g.name, g.nickname)
    );
  }, [guests, searchGuest]);

  const handleLocalDevLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!devGuestId) return;
    setVerifying(true);
    setErrorText('');
    try {
      const res = await api.localDevLogin(Number(devGuestId));
      await onAuthenticated(res.me);
    } catch (err) {
      setErrorText(
        err instanceof ApiError ? err.message : 'Không thể đăng nhập thử nghiệm.'
      );
    } finally {
      setVerifying(false);
    }
  };

  return (
    <div className="guest-selector-card" id="google-login-card">
      <div style={{ maxWidth: '560px', margin: '0 auto', padding: '8px 0 12px' }}>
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
            <span>Xác thực Google theo danh sách TT Data &amp; AIML</span>
          </div>
          <h3 style={{ fontSize: '1.45rem', fontWeight: 700, marginBottom: '6px' }}>
            Đăng nhập bằng Google (@ncb-bank.vn)
          </h3>
          <p className="field-hint">
            Bắt buộc sử dụng tài khoản Google gắn với đúng địa chỉ email công ty{' '}
            <strong>@ncb-bank.vn</strong> của bạn trong danh sách. Các email không khớp danh sách sẽ không thể truy cập.
          </p>
        </div>

        {allowLocalDevLogin && (
          <form
            onSubmit={handleLocalDevLogin}
            style={{
              marginBottom: '18px',
              padding: '14px 16px',
              borderRadius: '12px',
              background: '#f2faf6',
              border: '1.5px dashed var(--forest)',
            }}
          >
            <div style={{ fontWeight: 800, color: 'var(--forest)', marginBottom: '4px' }}>
              Chế độ Chạy Thử Localhost (Tự động tắt trên Production/Railway)
            </div>
            <p className="field-hint" style={{ marginBottom: '10px' }}>
              Chọn nhanh bất kỳ thành viên nào để đóng vai thử nghiệm Khai hồ sơ, Sàn Túi Mù, Đấu Giá Kín, Đặt Nước và Đoán Santa ngay trên máy của bạn:
            </p>
            <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
              <select
                id="local-dev-guest-select"
                className="select"
                style={{ flex: 1, minWidth: '220px' }}
                value={devGuestId}
                onChange={(e) => setDevGuestId(e.target.value)}
              >
                <option value="">-- Chọn nhân vật đóng vai để test --</option>
                {guests.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                  </option>
                ))}
              </select>
              <button
                type="submit"
                id="local-dev-login-btn"
                className="btn btn-forest"
                disabled={!devGuestId || verifying}
              >
                <span>Vào đóng vai ngay</span>
              </button>
            </div>
          </form>
        )}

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
              <p
                className="field-hint"
                style={{ fontWeight: 600, color: 'var(--burgundy)' }}
              >
                Đang kiểm tra email @ncb-bank.vn với danh sách TT Data &amp; AIML...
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

            <p
              className="field-hint"
              style={{ textAlign: 'center', maxWidth: '480px', marginTop: '4px' }}
            >
              Mẹo: Nếu email <code>@ncb-bank.vn</code> của bạn chưa từng đăng ký Google, trong cửa sổ Google bấm{' '}
              <strong>Tạo tài khoản → Sử dụng địa chỉ email hiện tại của tôi</strong> là dùng được ngay.
            </p>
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
