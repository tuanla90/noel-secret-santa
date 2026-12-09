import { useState } from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { api, ApiError } from '../api';

/**
 * Thuộc tính cho hộp thoại xác nhận khôi phục toàn bộ Database về mặc định (Factory Reset).
 */
export interface AdminFactoryResetModalProps {
  open: boolean;
  onClose: () => void;
  onResetCompleted: () => Promise<void>;
}

/**
 * Hộp thoại xác nhận bằng mật khẩu Admin trước khi khôi phục toàn bộ SQLite Database.
 */
export function AdminFactoryResetModal({
  open,
  onClose,
  onResetCompleted,
}: AdminFactoryResetModalProps) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorText, setErrorText] = useState('');

  if (!open) return null;

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!password.trim()) {
      setErrorText('Vui lòng nhập mật khẩu Admin để xác nhận.');
      return;
    }
    setBusy(true);
    setErrorText('');
    try {
      await api.factoryResetDatabase(password);
      setPassword('');
      await onResetCompleted();
      onClose();
    } catch (err) {
      setErrorText(
        err instanceof ApiError
          ? err.message
          : 'Không thể khôi phục cơ sở dữ liệu.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" role="dialog" aria-modal="true">
      <div className="modal-card">
        <h3 className="modal-title" style={{ marginBottom: '10px' }}>
          Khôi phục toàn bộ Database về mặc định?
        </h3>
        <div className="alert alert-error" style={{ marginBottom: '14px' }}>
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <span>
            Thao tác này sẽ xóa toàn bộ Wishlist, RSVP, cặp ghép Secret Santa, manh mối,
            kê khai Tủ quà Noel và đưa danh sách 40 thành viên TT Data &amp; AIML cùng thông tin sự kiện về trạng thái gốc ban đầu.
          </span>
        </div>

        <form onSubmit={handleConfirm} className="form-stack">
          <div className="field">
            <label className="field-label" htmlFor="factory-reset-password">
              Nhập mật khẩu Admin để xác nhận *
            </label>
            <input
              id="factory-reset-password"
              type="password"
              className="input"
              placeholder="Nhập mật khẩu Admin..."
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
            />
          </div>

          {errorText && (
            <div className="alert alert-error">
              <span>{errorText}</span>
            </div>
          )}

          <div className="modal-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => {
                setPassword('');
                setErrorText('');
                onClose();
              }}
              disabled={busy}
            >
              Hủy
            </button>
            <button
              type="submit"
              id="confirm-factory-reset-btn"
              className="btn btn-danger"
              disabled={busy}
            >
              <RotateCcw size={15} />
              <span>{busy ? 'Đang khôi phục...' : 'Xác nhận Factory Reset'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
