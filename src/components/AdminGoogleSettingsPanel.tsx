import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, Lock, Save, ShieldAlert } from 'lucide-react';
import { api, ApiError } from '../api';
import type { GoogleAuthConfig } from '../types';

/**
 * Thuộc tính bảng cấu hình Google Sign-In dành cho Admin.
 */
export interface AdminGoogleSettingsPanelProps {
  config: GoogleAuthConfig;
  googleLinkedCount: number;
  totalActive: number;
  onUpdated: () => Promise<void>;
  onFeedback: (type: 'success' | 'error', text: string) => void;
}

/**
 * Bảng quản lý Google OAuth Client ID và chế độ tự liên kết Gmail 1 lần ngay trên trang /admin.
 */
export function AdminGoogleSettingsPanel({
  config,
  googleLinkedCount,
  totalActive,
  onUpdated,
  onFeedback,
}: AdminGoogleSettingsPanelProps) {
  const [clientIdInput, setClientIdInput] = useState(config.googleClientId);
  const [allowSelfLink, setAllowSelfLink] = useState(config.allowGoogleSelfLink);
  const [saving, setSaving] = useState(false);
  const [showGuide, setShowGuide] = useState(!config.googleClientId);

  useEffect(() => {
    setClientIdInput(config.googleClientId);
    setAllowSelfLink(config.allowGoogleSelfLink);
  }, [config.googleClientId, config.allowGoogleSelfLink]);

  const currentOrigin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://noel-secret-santa-production.up.railway.app';

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateGoogleSettings({
        googleClientId: clientIdInput.trim(),
        allowGoogleSelfLink: allowSelfLink,
      });
      await onUpdated();
      onFeedback('success', 'Đã lưu cấu hình đăng nhập Google thành công.');
    } catch (err) {
      onFeedback(
        'error',
        err instanceof ApiError
          ? err.message
          : 'Không thể lưu cấu hình Google Sign-In.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-panel" id="admin-google-settings-panel">
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          marginBottom: '12px',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
          <Lock size={18} style={{ color: 'var(--burgundy)' }} />
          <h2 className="admin-panel-title" style={{ marginBottom: 0 }}>
            Cấu hình Đăng nhập Google (Sign in with Google)
          </h2>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
          {config.googleClientId ? (
            <span className="badge badge-success">
              <CheckCircle2 size={13} />
              <span>
                Đang bật ({googleLinkedCount}/{totalActive} đã liên kết Gmail)
              </span>
            </span>
          ) : (
            <span className="badge badge-danger">Chưa nhập Google Client ID</span>
          )}

          <button
            type="button"
            className="btn btn-outline btn-sm"
            onClick={() => setShowGuide((v) => !v)}
          >
            {showGuide ? 'Ẩn hướng dẫn lấy mã' : 'Hướng dẫn lấy Client ID (1 phút)'}
          </button>
        </div>
      </div>

      {showGuide && (
        <div
          className="alert alert-warn"
          style={{ marginBottom: '14px', flexDirection: 'column', gap: '6px' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 700 }}>
            <ShieldAlert size={17} />
            <span>4 bước lấy Google OAuth Client ID miễn phí (chỉ làm 1 lần):</span>
          </div>
          <ol style={{ margin: '4px 0 0 20px', fontSize: '0.88rem', lineHeight: 1.6 }}>
            <li>
              Mở{' '}
              <a
                href="https://console.cloud.google.com/apis/credentials"
                target="_blank"
                rel="noreferrer"
                style={{ fontWeight: 700, textDecoration: 'underline' }}
              >
                Google Cloud Console — Credentials <ExternalLink size={12} />
              </a>{' '}
              (tạo Project mới nếu chưa có, cấu hình OAuth Consent Screen chọn External).
            </li>
            <li>
              Bấm <strong>Create Credentials</strong> → <strong>OAuth client ID</strong> → Application type chọn{' '}
              <strong>Web application</strong>.
            </li>
            <li>
              Ở mục <strong>Authorized JavaScript origins</strong>, bấm Add URI và dán chính xác:{' '}
              <code>{currentOrigin}</code>
            </li>
            <li>
              Bấm <strong>Create</strong>, copy mã có đuôi{' '}
              <code>.apps.googleusercontent.com</code> dán vào ô bên dưới và bấm Lưu!
            </li>
          </ol>
        </div>
      )}

      <form onSubmit={handleSave} className="form-stack" style={{ gap: '12px' }}>
        <div className="field">
          <label className="field-label" htmlFor="admin-google-client-id">
            Google OAuth Client ID
            {config.clientIdSource === 'env'
              ? ' (Đang ưu tiên lấy từ biến môi trường GOOGLE_CLIENT_ID trên Railway)'
              : ''}
          </label>
          <input
            id="admin-google-client-id"
            type="text"
            className="input"
            placeholder="1234567890-abcdefg.apps.googleusercontent.com"
            value={clientIdInput}
            onChange={(e) => setClientIdInput(e.target.value)}
            disabled={config.clientIdSource === 'env'}
          />
        </div>

        <label className="checkbox-inline">
          <input
            id="admin-allow-google-self-link"
            type="checkbox"
            checked={allowSelfLink}
            onChange={(e) => setAllowSelfLink(e.target.checked)}
          />
          <span>
            Cho phép thành viên tự chọn tên 1 lần ở lần đăng nhập Google đầu tiên (khóa cứng 1-1 và ghi nhận địa chỉ Gmail thật vào bảng dưới; tắt đi nếu bạn muốn tự gán trước Gmail cho tất cả)
          </span>
        </label>

        <div>
          <button
            type="submit"
            id="admin-save-google-settings-btn"
            className="btn btn-primary"
            disabled={saving}
          >
            <Save size={16} />
            <span>{saving ? 'Đang lưu...' : 'Lưu cấu hình Google'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
