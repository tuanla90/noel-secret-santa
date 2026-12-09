import { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Coins,
  Lock,
  Search,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import type { BlindBoxSlotItem, RecipientCandidate } from '../types';
import { matchesSearchQuery } from '../utils/text';

/**
 * Thuộc tính cho Popup Mua Chỉ Định Trực Tiếp người nhận Secret Santa.
 */
export interface DirectPickModalProps {
  open: boolean;
  candidates: RecipientCandidate[];
  preselectedSlot: BlindBoxSlotItem | null;
  directPickCost: number;
  coinsBalance: number;
  busy: boolean;
  errorText: string | null;
  onConfirmByRecipientId: (recipientId: number) => void;
  onConfirmBySlotIndex: (slotIndex: number) => void;
  onClose: () => void;
}

/**
 * Hộp thoại cho phép người chơi dùng Xu Mua Chỉ Định Trực Tiếp người nhận (theo Tên đồng nghiệp hoặc theo Hồ sơ sở thích #XX),
 * bỏ qua bước quay ngẫu nhiên và khóa cứng 1-1 ngay lập tức. Những người đã có chủ vẫn hiển thị ở trạng thái Disabled.
 */
export function DirectPickModal({
  open,
  candidates,
  preselectedSlot,
  directPickCost,
  coinsBalance,
  busy,
  errorText,
  onConfirmByRecipientId,
  onConfirmBySlotIndex,
  onClose,
}: DirectPickModalProps) {
  const [search, setSearch] = useState('');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, busy, onClose]);

  const filteredCandidates = useMemo(() => {
    return candidates.filter((c) =>
      matchesSearchQuery(search, c.name, c.nickname, ...c.hobbiesTags)
    );
  }, [candidates, search]);

  const selectedCandidate = useMemo(
    () =>
      candidates.find((c) => c.id === selectedId && c.canPick) || null,
    [candidates, selectedId]
  );

  if (!open) return null;

  const insufficientCoins = coinsBalance < directPickCost;

  return (
    <div
      className="modal-backdrop"
      id="direct-pick-modal"
      role="dialog"
      aria-modal="true"
      aria-labelledby="direct-pick-modal-title"
    >
      <div
        className="modal-card"
        style={{
          maxWidth: '650px',
          width: '94vw',
          maxHeight: '90vh',
          overflowY: 'auto',
          border: '2px solid rgba(181, 18, 27, 0.3)',
          boxShadow: '0 22px 55px rgba(45, 22, 12, 0.35)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '12px',
            marginBottom: '10px',
          }}
        >
          <div>
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: 'var(--burgundy)',
                fontWeight: 800,
                fontSize: '0.83rem',
                textTransform: 'uppercase',
                letterSpacing: '0.03em',
              }}
            >
              <Sparkles size={15} />
              <span>Đặc Quyền Xu Noel · Khóa Cứng 1-1 Tức Thì</span>
            </div>
            <h3
              id="direct-pick-modal-title"
              className="modal-title"
              style={{ fontSize: '1.4rem', marginTop: '4px' }}
            >
              {preselectedSlot
                ? `Mua Chỉ Định ${preselectedSlot.label}`
                : 'Mua Vé Chỉ Định Người Nhận Trực Tiếp'}
            </h3>
          </div>

          <button
            type="button"
            className="btn btn-outline btn-sm"
            disabled={busy}
            onClick={onClose}
            style={{ padding: '6px 8px', flexShrink: 0 }}
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            gap: '8px',
            marginBottom: '14px',
          }}
        >
          <span className="badge badge-warn">
            <Coins size={12} />
            <span>Giá vé Chỉ Định: -{directPickCost} Xu</span>
          </span>
          <span
            className={
              insufficientCoins ? 'badge badge-danger' : 'badge badge-success'
            }
          >
            <Coins size={12} />
            <span>Ví của bạn: {coinsBalance} Xu</span>
          </span>
          <span className="badge badge-neutral">
            <span>Thưởng hoàn thành chốt cặp: +50 Điểm &amp; +50 Xu</span>
          </span>
        </div>

        {insufficientCoins && (
          <div className="alert alert-warn" style={{ marginBottom: '14px' }}>
            <Coins size={17} style={{ flexShrink: 0, marginTop: '2px' }} />
            <span>
              Bạn cần tối thiểu <strong>{directPickCost} Xu</strong> để Mua Chỉ Định (hiện có{' '}
              <strong>{coinsBalance} Xu</strong>). Hãy hoàn thành đủ 3 sở thích ở tab{' '}
              <strong>1. Hồ sơ &amp; Wishlist</strong> để nhận ngay 100–200 Xu nhé!
            </span>
          </div>
        )}

        {preselectedSlot ? (
          <div
            style={{
              padding: '16px 18px',
              borderRadius: '12px',
              background: '#fffdf9',
              border: '1.5px solid rgba(20, 107, 83, 0.3)',
              marginBottom: '14px',
            }}
          >
            <div style={{ fontWeight: 800, marginBottom: '8px' }}>
              Bạn đang chọn khóa trực tiếp {preselectedSlot.label} (bỏ qua Vòng Quay):
            </div>
            {preselectedSlot.hobbiesTags.length > 0 ? (
              <div className="mini-tag-list" style={{ marginBottom: '8px' }}>
                {preselectedSlot.hobbiesTags.map((t) => (
                  <span key={t} className="mini-tag">
                    {t}
                  </span>
                ))}
              </div>
            ) : (
              <p className="field-hint" style={{ marginBottom: '8px' }}>
                Ứng viên này chưa khai báo thẻ sở thích.
              </p>
            )}
            {preselectedSlot.hobbiesNote && (
              <p style={{ fontSize: '0.9rem', marginBottom: '6px' }}>
                <strong>Gu chia sẻ thêm:</strong> {preselectedSlot.hobbiesNote}
              </p>
            )}
            <p className="field-hint">
              Ngay sau khi xác nhận (-{directPickCost} Xu, không trừ Điểm Xếp Hạng), hệ thống sẽ bật mí tên thật, khóa cứng người nhận này cho riêng bạn và cộng lại +50 Điểm &amp; +50 Xu thưởng hoàn thành!
            </p>
          </div>
        ) : (
          <div>
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                marginBottom: '10px',
              }}
            >
              <span className="field-hint">
                Chọn 1 đồng nghiệp còn trống bên dưới (ai đã có người chọn sẽ hiện Disabled):
              </span>
              <div className="search-box">
                <Search size={15} className="search-box-icon" />
                <input
                  id="direct-pick-search-input"
                  type="text"
                  className="input"
                  placeholder="Tìm theo tên hoặc sở thích..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>

            <div
              style={{
                maxHeight: '300px',
                overflowY: 'auto',
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(240px, 1fr))',
                gap: '10px',
                padding: '4px 2px',
                marginBottom: '14px',
              }}
            >
              {filteredCandidates.map((c) => {
                const disabled = !c.canPick;
                const isSelected = selectedCandidate?.id === c.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    id={`direct-pick-candidate-${c.id}`}
                    disabled={disabled || busy}
                    onClick={() => setSelectedId(c.id)}
                    style={{
                      textAlign: 'left',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      cursor: disabled ? 'not-allowed' : 'pointer',
                      opacity: disabled ? 0.52 : 1,
                      border: isSelected
                        ? '2px solid var(--forest)'
                        : disabled
                          ? '1.5px dashed rgba(120, 80, 40, 0.25)'
                          : '1.5px solid rgba(120, 80, 40, 0.2)',
                      background: isSelected
                        ? 'rgba(20, 107, 83, 0.08)'
                        : disabled
                          ? '#f5f2ed'
                          : '#ffffff',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px',
                        marginBottom: '6px',
                      }}
                    >
                      <strong style={{ fontSize: '0.94rem' }}>
                        {c.name}
                        {c.nickname ? ` (${c.nickname})` : ''}
                      </strong>

                      {c.alreadyClaimed ? (
                        <span className="badge badge-neutral">
                          <Lock size={11} />
                          <span>Đã chọn (Disabled)</span>
                        </span>
                      ) : c.lockedByDeadlockGuard ? (
                        <span className="badge badge-warn">
                          <Lock size={11} />
                          <span>Khóa lượt cuối</span>
                        </span>
                      ) : isSelected ? (
                        <span className="badge badge-success">
                          <UserCheck size={11} />
                          <span>Đang chọn</span>
                        </span>
                      ) : null}
                    </div>

                    {c.hobbiesTags.length > 0 ? (
                      <div className="mini-tag-list">
                        {c.hobbiesTags.slice(0, 4).map((t) => (
                          <span key={t} className="mini-tag">
                            {t}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="field-hint" style={{ fontSize: '0.78rem' }}>
                        Chưa điền thẻ sở thích
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {errorText && (
          <div className="alert alert-error" style={{ marginBottom: '12px' }}>
            <span>{errorText}</span>
          </div>
        )}

        <div
          className="modal-actions"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            gap: '10px',
          }}
        >
          <button
            type="button"
            className="btn btn-outline"
            disabled={busy}
            onClick={onClose}
          >
            <span>Quay lại Vòng Quay</span>
          </button>

          {preselectedSlot ? (
            <button
              type="button"
              id="confirm-direct-pick-slot-btn"
              className="btn btn-forest"
              disabled={busy || insufficientCoins}
              onClick={() => onConfirmBySlotIndex(preselectedSlot.slotIndex)}
            >
              <CheckCircle2 size={17} />
              <span>
                {busy
                  ? 'Đang khóa chỉ định...'
                  : `Xác Nhận Chỉ Định ${preselectedSlot.label} (-${directPickCost} Xu)`}
              </span>
            </button>
          ) : (
            <button
              type="button"
              id="confirm-direct-pick-person-btn"
              className="btn btn-forest"
              disabled={busy || insufficientCoins || !selectedCandidate}
              onClick={() => {
                if (selectedCandidate) {
                  onConfirmByRecipientId(selectedCandidate.id);
                }
              }}
            >
              <CheckCircle2 size={17} />
              <span>
                {busy
                  ? 'Đang khóa chỉ định...'
                  : selectedCandidate
                    ? `Chỉ Định & Khóa ${selectedCandidate.name} (-${directPickCost} Xu)`
                    : `Chọn 1 người để Chỉ Định (-${directPickCost} Xu)`}
              </span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
