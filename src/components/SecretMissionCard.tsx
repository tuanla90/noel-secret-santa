import { useState } from 'react';
import {
  Camera,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  Gift,
  Lock,
  MessageCircleHeart,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { api, ApiError } from '../api';
import type {
  CabinetActivityType,
  CabinetDeclarationItem,
  ChecklistState,
  MePayload,
  MyHintItem,
  SecretAssignment,
  SecretHintPublic,
} from '../types';
import { downloadGiftTagPng } from '../utils/giftTag';
import { compressImageFile } from '../utils/imageUpload';

interface SecretMissionCardProps {
  eventTitle: string;
  assignment: SecretAssignment;
  myHints: MyHintItem[];
  myCabinetDeclarations: CabinetDeclarationItem[];
  mySponsorAmount: number;
  onRefresh: () => Promise<void>;
  onAssignmentUpdated: (payload: MePayload) => void;
  onHintsUpdated: (hints: SecretHintPublic[]) => void;
}

const CABINET_ACTIVITY_LABELS: Record<CabinetActivityType, string> = {
  mini_gift: 'Quà nhỏ bỏ tủ',
  hint: 'Thiệp / Hint',
  puzzle: 'Câu đố / Ô chữ',
  surprise: 'Bất ngờ sáng tạo',
};

const CABINET_STATUS_BADGE: Record<
  CabinetDeclarationItem['adminStatus'],
  { label: string; className: string }
> = {
  pending: { label: 'Chờ BTC duyệt', className: 'badge badge-warn' },
  approved: { label: 'BTC đã duyệt', className: 'badge badge-success' },
  rejected: { label: 'Cần bổ sung', className: 'badge badge-danger' },
};

const CHECKLIST_ITEMS: {
  key: keyof ChecklistState;
  title: string;
  desc: string;
}[] = [
  {
    key: 'chooseGift',
    title: 'Chọn quà chính (Min 250.000đ) & thiệp',
    desc: 'Quà chính tối thiểu 250.000đ, khuyến khích kèm thiệp (ký tên hoặc ẩn danh tuỳ bạn).',
  },
  {
    key: 'stickId',
    title: 'Dán duy nhất Mã ID lên hộp quà',
    desc: 'Gói quà xong chỉ dán Mã ID bên trên — tuyệt đối không ghi tên người nhận hay người gửi!',
  },
  {
    key: 'miniSurprise',
    title: 'Thực hiện hành trình bất ngờ & góp quỹ TT',
    desc: 'Bỏ quà nhỏ/hint/câu đố vào Tủ quà Noel (Admin mở tủ 10:00 mỗi sáng) và nộp bill/ảnh trước ngày tiệc để góp 50k–100k vào quỹ TT.',
  },
  {
    key: 'keepSecret',
    title: 'Giữ bí mật tuyệt đối tới giờ khui quà',
    desc: 'Luật vàng: Giữ bí mật tuyệt đối người bạn tặng cho tới tiệc trao quà! Mọi thắc mắc liên hệ BTC: Phương.',
  },
];

const SURPRISE_IDEAS = [
  'Quà nhỏ: Ly trà sữa/cà phê đặt lên bàn kèm note "From your Santa"; hộp kẹo; chậu cây mini (bỏ vào Tủ quà Noel mở lúc 10:00 sáng).',
  'Hint: Mỗi tuần 1 gợi ý về Santa — vd: "Santa của bạn ngồi gần cửa sổ", "Santa thích màu xanh".',
  'Câu đố: Câu đố/ô chữ liên quan đến người nhận; giải xong được thêm 1 hint thú vị.',
  'Bất ngờ: Nhờ shipper giao đồ ăn sáng; dán sticker Noel trang trí bàn làm việc; nhạc Noel qua tin nhắn ẩn danh.',
  'Sponsor góp quỹ TT: Nộp ảnh bill/món quà trước khi bỏ tủ -> BTC duyệt góp 50.000đ (>=1 hoạt động) hoặc 100.000đ (>=2 hoạt động / sáng tạo đặc biệt) vào quỹ hoạt động TT!',
];

export function SecretMissionCard({
  eventTitle,
  assignment,
  myHints,
  myCabinetDeclarations,
  mySponsorAmount,
  onRefresh,
  onAssignmentUpdated,
  onHintsUpdated,
}: SecretMissionCardProps) {
  const [hidden, setHidden] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savingCheck, setSavingCheck] = useState(false);

  const [hintAlias, setHintAlias] = useState('');
  const [hintMessage, setHintMessage] = useState('');
  const [hintBusy, setHintBusy] = useState(false);
  const [hintFeedback, setHintFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const [cabType, setCabType] = useState<CabinetActivityType>('mini_gift');
  const [cabNote, setCabNote] = useState('');
  const [cabPhotoData, setCabPhotoData] = useState('');
  const [cabProofUrl, setCabProofUrl] = useState('');
  const [cabBusy, setCabBusy] = useState(false);
  const [cabCompressing, setCabCompressing] = useState(false);
  const [cabFeedback, setCabFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [zoomPhoto, setZoomPhoto] = useState<string | null>(null);

  const { recipient, method, giftCode, checklist, giftDroppedOff } = assignment;

  const doneCount = CHECKLIST_ITEMS.filter((item) => checklist[item.key]).length;
  const approvedCabList = myCabinetDeclarations.filter(
    (c) => c.adminStatus === 'approved'
  );
  const myCabinetPointsEarned =
    (approvedCabList.length >= 1 ? 100 : 0) +
    (approvedCabList.length >= 2 ? 80 : 0) +
    Math.max(0, Math.min(approvedCabList.length, 5) - 2) * 50 +
    (approvedCabList.some((c) => c.specialCreative) ? 60 : 0);

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await onRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(giftCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleToggleChecklist = async (key: keyof ChecklistState) => {
    if (savingCheck) return;
    setSavingCheck(true);
    const next: ChecklistState = {
      ...checklist,
      [key]: !checklist[key],
    };
    try {
      const updated = await api.updateChecklist(next);
      onAssignmentUpdated(updated);
    } finally {
      setSavingCheck(false);
    }
  };

  const handleSendHint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!hintMessage.trim() || hintBusy) return;
    setHintBusy(true);
    setHintFeedback(null);
    try {
      const res = await api.postHint(hintAlias.trim(), hintMessage.trim());
      onAssignmentUpdated(res);
      onHintsUpdated(res.hints);
      setHintMessage('');
      setHintFeedback({
        type: 'success',
        text: 'Đã gửi manh mối ẩn danh lên Tường Bí Mật Nhỏ!',
      });
    } catch (err) {
      setHintFeedback({
        type: 'error',
        text:
          err instanceof ApiError
            ? err.message
            : 'Không thể gửi lời nhắn lúc này.',
      });
    } finally {
      setHintBusy(false);
    }
  };

  const handleCabinetPhotoChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setCabFeedback(null);
    setCabCompressing(true);
    try {
      const dataUrl = await compressImageFile(file);
      setCabPhotoData(dataUrl);
    } catch (err) {
      setCabFeedback({
        type: 'error',
        text: err instanceof Error ? err.message : 'Không thể xử lý ảnh đã chọn.',
      });
    } finally {
      setCabCompressing(false);
      e.target.value = '';
    }
  };

  const handleCreateCabinet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!cabNote.trim() || cabBusy || cabCompressing) return;
    if (!cabPhotoData && !cabProofUrl.trim()) {
      setCabFeedback({
        type: 'error',
        text: 'Vui lòng chụp/chọn 1 ảnh hoặc dán link ảnh minh chứng.',
      });
      return;
    }
    setCabBusy(true);
    setCabFeedback(null);
    try {
      const updated = await api.createCabinetDeclaration({
        activityType: cabType,
        note: cabNote.trim(),
        photoData: cabPhotoData,
        proofUrl: cabProofUrl.trim(),
      });
      onAssignmentUpdated(updated);
      setCabNote('');
      setCabPhotoData('');
      setCabProofUrl('');
      setCabFeedback({
        type: 'success',
        text: 'Đã gửi kê khai vào Tủ quà Noel! Admin sẽ kiểm tra và duyệt góp quỹ TT.',
      });
    } catch (err) {
      setCabFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể gửi kê khai lúc này.',
      });
    } finally {
      setCabBusy(false);
    }
  };

  const handleDeleteCabinet = async (id: number) => {
    if (cabBusy) return;
    setCabBusy(true);
    setCabFeedback(null);
    try {
      const updated = await api.deleteCabinetDeclaration(id);
      onAssignmentUpdated(updated);
    } catch (err) {
      setCabFeedback({
        type: 'error',
        text: err instanceof ApiError ? err.message : 'Không thể xóa lượt kê khai.',
      });
    } finally {
      setCabBusy(false);
    }
  };

  return (
    <div className="animate-in">
      <div className="mission-envelope" id="secret-mission-card">
        <div className="mission-kicker">
          Nhiệm Vụ Bí Mật Của Bạn ·{' '}
          {method === 'random' ? 'Bốc Thăm Ngẫu Nhiên' : 'Bạn Tự Chọn'}
        </div>

        <div className="mission-reveal-row">
          <div>
            {hidden ? (
              <div className="mission-recipient-masked" id="mission-name-masked">
                ••••••••••
              </div>
            ) : (
              <div>
                <h3 className="mission-recipient-name" id="mission-recipient-name">
                  {recipient.name}
                </h3>
                {recipient.nickname && (
                  <div style={{ color: 'var(--gold-soft)', fontSize: '0.92rem' }}>
                    Biệt danh: {recipient.nickname}
                  </div>
                )}
              </div>
            )}
          </div>

          <button
            type="button"
            id="toggle-mission-privacy-btn"
            className="btn btn-outline btn-sm"
            onClick={() => setHidden((prev) => !prev)}
          >
            {hidden ? <Eye size={15} /> : <EyeOff size={15} />}
            <span>
              {hidden ? 'Hiện tên người nhận' : 'Ẩn tên (tránh nhìn trộm)'}
            </span>
          </button>
        </div>

        {/* Gift Tag ID Card */}
        <div className="gift-tag-card" id="gift-tag-card">
          <div>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '7px',
                fontSize: '0.84rem',
                fontWeight: 700,
                color: 'var(--xmas-red)',
              }}
            >
              <Tag size={16} />
              <span>MÃ ID DÁN LÊN HỘP QUÀ CỦA BẠN</span>
              {giftDroppedOff && (
                <span className="badge badge-success">Admin đã nhận quà</span>
              )}
            </div>
            <div className="gift-code-pill" id="my-gift-code">
              {giftCode}
            </div>
            <p className="field-hint" style={{ marginTop: '6px' }}>
              Trên hộp quà <strong>CHỈ dán duy nhất mã này</strong> (không ghi tên người nhận hay người tặng).
            </p>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <button
              type="button"
              id="copy-gift-code-btn"
              className="btn btn-outline btn-sm"
              onClick={handleCopyCode}
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              <span>{copied ? 'Đã copy!' : 'Copy Mã ID'}</span>
            </button>
            <button
              type="button"
              id="download-gift-tag-btn"
              className="btn btn-primary btn-sm"
              onClick={() => downloadGiftTagPng(giftCode, eventTitle)}
            >
              <Download size={15} />
              <span>Tải nhãn PNG</span>
            </button>
          </div>
        </div>

        {/* Recipient Live Wishlist Paper */}
        {!hidden && (
          <div className="mission-paper">
            <div className="mission-paper-head">
              <div>
                <strong style={{ fontSize: '1.02rem' }}>
                  Hồ sơ &amp; Wishlist mới nhất của {recipient.name}
                </strong>
                <div className="field-hint">
                  Luôn tự cập nhật nếu {recipient.name} chỉnh sửa thêm món mới.
                </div>
              </div>
              <button
                type="button"
                id="refresh-recipient-wishlist-btn"
                className="btn btn-outline btn-sm"
                onClick={handleRefresh}
                disabled={refreshing}
              >
                <RefreshCw size={14} />
                <span>{refreshing ? 'Đang tải...' : 'Làm mới wishlist'}</span>
              </button>
            </div>

            {recipient.hobbiesTags.length > 0 && (
              <div style={{ marginBottom: '12px' }}>
                <div className="field-hint" style={{ marginBottom: '6px' }}>
                  Sở thích &amp; gu:
                </div>
                <div className="mini-tag-list" style={{ marginTop: 0 }}>
                  {recipient.hobbiesTags.map((tag) => (
                    <span key={tag} className="mini-tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            )}

            {recipient.hobbiesNote && (
              <p
                style={{
                  marginBottom: '14px',
                  fontSize: '0.94rem',
                  color: 'var(--ink-secondary)',
                }}
              >
                {recipient.hobbiesNote}
              </p>
            )}

            {recipient.wishlist.length > 0 ? (
              <div>
                <div className="field-label" style={{ marginBottom: '6px' }}>
                  Danh sách quà mong muốn:
                </div>
                <ul className="wishlist-preview-list" style={{ marginTop: 0 }}>
                  {recipient.wishlist.map((item, idx) => (
                    <li key={idx} className="wishlist-preview-item">
                      <div className="wishlist-item-title">
                        <Gift
                          size={14}
                          className="wishlist-item-icon"
                          aria-hidden="true"
                        />
                        <span>{item.title}</span>
                      </div>
                      {item.note && (
                        <div className="wishlist-item-note">{item.note}</div>
                      )}
                      {item.url && (
                        <a
                          href={item.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="wishlist-item-link"
                        >
                          <span>Mở link tham khảo</span>
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <p style={{ color: 'var(--ink-muted)', fontStyle: 'italic' }}>
                {recipient.name} chưa thêm món quà nào vào wishlist. Hãy thử bấm "Làm mới wishlist" sau vài hôm hoặc dựa vào sở thích để tạo bất ngờ nhé!
              </p>
            )}

            {recipient.dislikes && (
              <div className="dislike-box">
                <strong>Lưu ý tránh tặng:</strong> {recipient.dislikes}
              </div>
            )}

            <div
              style={{
                marginTop: '16px',
                paddingTop: '12px',
                borderTop: '1px solid var(--border-soft)',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                fontSize: '0.84rem',
                color: 'var(--ink-muted)',
              }}
            >
              <Lock size={14} />
              <span>
                Kết quả đã được mã hóa AES-256-GCM trong cơ sở dữ liệu để giữ bí mật tuyệt đối.
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Post-Pick Checklist & Surprise Ideas */}
      <div className="checklist-grid">
        <div className="checklist-panel" id="secret-checklist-panel">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '8px',
              marginBottom: '12px',
            }}
          >
            <h4 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--xmas-red)' }}>
              Checklist Việc Cần Làm Sau Khi Chọn Secret
            </h4>
            <span className="badge badge-success">{doneCount}/4 hoàn thành</span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {CHECKLIST_ITEMS.map((item) => {
              const checked = Boolean(checklist[item.key]);
              return (
                <label
                  key={item.key}
                  className={`checklist-item ${checked ? 'done' : ''}`}
                >
                  <input
                    type="checkbox"
                    id={`checklist-${item.key}`}
                    checked={checked}
                    disabled={savingCheck}
                    onChange={() => handleToggleChecklist(item.key)}
                  />
                  <div>
                    <div
                      style={{
                        fontWeight: 700,
                        fontSize: '0.9rem',
                        color: 'var(--ink-primary)',
                        textDecoration: checked ? 'line-through' : 'none',
                      }}
                    >
                      {item.title}
                    </div>
                    <div className="field-hint" style={{ fontSize: '0.78rem' }}>
                      {item.desc}
                    </div>
                  </div>
                </label>
              );
            })}
          </div>
        </div>

        <div className="checklist-panel" style={{ background: '#ffffff' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '7px',
              fontSize: '1.02rem',
              fontWeight: 700,
              color: 'var(--pine-green)',
              marginBottom: '10px',
            }}
          >
            <Sparkles size={17} />
            <span>Góc Gợi Ý Tạo Bất Ngờ Nhỏ</span>
          </div>
          <ul
            style={{
              margin: 0,
              paddingLeft: '18px',
              display: 'grid',
              gap: '8px',
              fontSize: '0.84rem',
              color: 'var(--ink-secondary)',
            }}
          >
            {SURPRISE_IDEAS.map((idea, idx) => (
              <li key={idx}>{idea}</li>
            ))}
          </ul>
        </div>
      </div>

      {/* Send Anonymous Hint to Secret Wall */}
      <div
        className="checklist-panel"
        style={{ marginTop: '16px', background: 'var(--blush-bg)' }}
        id="send-hint-box"
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: '8px',
            fontWeight: 700,
            color: 'var(--xmas-red)',
            marginBottom: '6px',
          }}
        >
          <MessageCircleHeart size={18} />
          <span>Gửi Manh Mối Ẩn Danh lên Tường Bí Mật Nhỏ</span>
        </div>
        <p className="field-hint" style={{ marginBottom: '12px' }}>
          Lời nhắn sẽ hiện công khai ở mục Tường Bí Mật Nhỏ với tên người nhận (tuyệt đối giấu danh tính của bạn).
        </p>

        <form onSubmit={handleSendHint} className="form-stack" style={{ gap: '10px' }}>
          <div className="form-row-2">
            <input
              id="hint-alias-input"
              type="text"
              className="input"
              placeholder="Biệt danh ký tên (vd: Tuần Lộc Thầm Lặng)"
              value={hintAlias}
              onChange={(e) => setHintAlias(e.target.value)}
              maxLength={50}
            />
            <input
              id="hint-message-input"
              type="text"
              className="input"
              placeholder="Lời nhắn / manh mối vui cho người ấy..."
              value={hintMessage}
              onChange={(e) => setHintMessage(e.target.value)}
              maxLength={280}
              required
            />
          </div>

          {hintFeedback && (
            <div
              className={`alert ${
                hintFeedback.type === 'success' ? 'alert-success' : 'alert-error'
              }`}
            >
              {hintFeedback.type === 'success' && (
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
              )}
              <span>{hintFeedback.text}</span>
            </div>
          )}

          <div>
            <button
              type="submit"
              id="send-hint-btn"
              className="btn btn-primary btn-sm"
              disabled={hintBusy || !hintMessage.trim()}
            >
              <Send size={14} />
              <span>{hintBusy ? 'Đang gửi...' : 'Gửi lên Tường Bí Mật'}</span>
            </button>
          </div>
        </form>

        {myHints.length > 0 && (
          <div style={{ marginTop: '12px', fontSize: '0.8rem', color: 'var(--ink-secondary)' }}>
            Bạn đã gửi {myHints.length} manh mối ẩn danh.
          </div>
        )}
      </div>

      {/* Tủ Quà Noel Proof Declaration & Sponsor Fund Box */}
      <div
        className="checklist-panel"
        style={{ marginTop: '16px', background: '#ffffff' }}
        id="cabinet-declaration-box"
      >
        <div
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '8px',
            marginBottom: '6px',
          }}
        >
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '8px',
              fontWeight: 700,
              color: 'var(--pine-green)',
            }}
          >
            <Camera size={18} />
            <span>
              Kê Khai Quà Tủ Noel – Tích Điểm Đua Top &amp; Góp Quỹ TT
            </span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            <span
              className={
                myCabinetPointsEarned > 0
                  ? 'badge badge-burgundy'
                  : 'badge badge-warn'
              }
            >
              <Sparkles size={13} />
              <span>
                Điểm Tủ quà đã nhận: +{myCabinetPointsEarned} Điểm &amp; +{myCabinetPointsEarned} Xu
              </span>
            </span>
            <span
              className={
                mySponsorAmount > 0 ? 'badge badge-success' : 'badge badge-neutral'
              }
              id="my-sponsor-badge"
            >
              <ShieldCheck size={13} />
              <span>
                Đã góp quỹ TT: {mySponsorAmount.toLocaleString('vi-VN')}đ
              </span>
            </span>
          </div>
        </div>

        <p className="field-hint" style={{ marginBottom: '12px' }}>
          Mỗi khi bỏ quà nhỏ/hint/câu đố vào <strong>Tủ quà Noel</strong> và được BTC duyệt ảnh minh chứng, bạn được{' '}
          <strong>cộng Điểm Xếp Hạng &amp; Xu Noel</strong>:{' '}
          <strong>Lần 1 (+100 Điểm/Xu)</strong> · <strong>Lần 2 (+80 Điểm/Xu)</strong> ·{' '}
          <strong>Lần 3–5 (+50 Điểm/Xu mỗi lần)</strong> ·{' '}
          <strong>Sáng tạo đặc biệt (+60 Điểm/Xu)</strong>, đồng thời góp <strong>50.000đ – 100.000đ</strong> vào quỹ TT!
        </p>

        <form onSubmit={handleCreateCabinet} className="form-stack" style={{ gap: '10px' }}>
          <div className="form-row-2">
            <div className="field">
              <label className="field-label" htmlFor="cabinet-type-select">
                Loại hoạt động
              </label>
              <select
                id="cabinet-type-select"
                className="select"
                value={cabType}
                onChange={(e) => setCabType(e.target.value as CabinetActivityType)}
              >
                {Object.entries(CABINET_ACTIVITY_LABELS).map(([k, lbl]) => (
                  <option key={k} value={k}>
                    {lbl}
                  </option>
                ))}
              </select>
            </div>
            <div className="field">
              <label className="field-label" htmlFor="cabinet-url-input">
                Link ảnh / Drive minh chứng (tuỳ chọn nếu đã chọn ảnh)
              </label>
              <input
                id="cabinet-url-input"
                type="url"
                className="input"
                placeholder="https://drive.google.com/..."
                value={cabProofUrl}
                onChange={(e) => setCabProofUrl(e.target.value)}
                maxLength={500}
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="cabinet-note-input">
              Mô tả ngắn món quà / hint / bất ngờ *
            </label>
            <input
              id="cabinet-note-input"
              type="text"
              className="input"
              placeholder="Ví dụ: Bỏ ly matcha + thiệp hint ngồi gần cửa sổ vào ngăn 2 lúc 9:30 sáng"
              value={cabNote}
              onChange={(e) => setCabNote(e.target.value)}
              maxLength={280}
              required
            />
          </div>

          <div className="field">
            <span className="field-label">Chụp / Tải ảnh trực tiếp (JPG, PNG, WebP)</span>
            <div className="cabinet-upload-drop">
              <label
                htmlFor="cabinet-photo-input"
                className="btn btn-outline btn-sm"
                style={{ cursor: 'pointer', margin: 0 }}
              >
                <Camera size={14} />
                <span>{cabCompressing ? 'Đang nén ảnh...' : 'Chọn hoặc chụp ảnh'}</span>
              </label>
              <input
                id="cabinet-photo-input"
                type="file"
                accept="image/*"
                onChange={handleCabinetPhotoChange}
                style={{ display: 'none' }}
                disabled={cabCompressing || cabBusy}
              />
              <span className="field-hint">
                Hệ thống tự nén gọn ảnh trước khi gửi lên máy chủ.
              </span>
            </div>

            {cabPhotoData && (
              <div className="cabinet-preview-wrap">
                <img
                  src={cabPhotoData}
                  alt="Ảnh minh chứng sắp gửi"
                  className="cabinet-preview-img"
                />
                <button
                  type="button"
                  className="btn btn-danger btn-sm"
                  style={{ position: 'absolute', top: '6px', right: '6px', padding: '4px 8px' }}
                  onClick={() => setCabPhotoData('')}
                  aria-label="Xóa ảnh đã chọn"
                >
                  <X size={13} />
                </button>
              </div>
            )}
          </div>

          {cabFeedback && (
            <div
              id="cabinet-feedback-banner"
              className={`alert ${
                cabFeedback.type === 'success' ? 'alert-success' : 'alert-error'
              }`}
            >
              {cabFeedback.type === 'success' && (
                <CheckCircle2 size={17} style={{ flexShrink: 0 }} />
              )}
              <span>{cabFeedback.text}</span>
            </div>
          )}

          <div>
            <button
              type="submit"
              id="cabinet-submit-btn"
              className="btn btn-forest btn-sm"
              disabled={cabBusy || cabCompressing || !cabNote.trim()}
            >
              <Send size={14} />
              <span>{cabBusy ? 'Đang lưu...' : 'Gửi kê khai vào Tủ quà Noel'}</span>
            </button>
          </div>
        </form>

        {myCabinetDeclarations.length > 0 && (
          <div style={{ marginTop: '16px', paddingTop: '14px', borderTop: '1px solid var(--border-soft)' }}>
            <div className="field-label" style={{ marginBottom: '4px' }}>
              Lịch sử kê khai của bạn ({myCabinetDeclarations.length})
            </div>
            <div className="cabinet-proof-grid" id="my-cabinet-list">
              {myCabinetDeclarations.map((item) => {
                const st = CABINET_STATUS_BADGE[item.adminStatus] || CABINET_STATUS_BADGE.pending;
                return (
                  <article key={item.id} className="cabinet-proof-card">
                    <div className="cabinet-proof-head">
                      <span className="badge badge-neutral">
                        {CABINET_ACTIVITY_LABELS[item.activityType] || 'Quà nhỏ'}
                      </span>
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                        <span className={st.className}>{st.label}</span>
                        {item.specialCreative && (
                          <span className="badge badge-gold">Sáng tạo 100k</span>
                        )}
                      </div>
                    </div>

                    {item.photoData && (
                      <button
                        type="button"
                        className="cabinet-proof-thumb-btn"
                        onClick={() => setZoomPhoto(item.photoData)}
                        aria-label="Phóng to ảnh minh chứng"
                      >
                        <img
                          src={item.photoData}
                          alt={item.note}
                          className="cabinet-proof-thumb-img"
                        />
                      </button>
                    )}

                    <p style={{ margin: 0, fontSize: '0.88rem', color: 'var(--ink-primary)' }}>
                      {item.note}
                    </p>

                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        marginTop: 'auto',
                        paddingTop: '6px',
                      }}
                    >
                      {item.proofUrl ? (
                        <a
                          href={item.proofUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="wishlist-item-link"
                        >
                          <span>Mở link minh chứng</span>
                          <ExternalLink size={12} />
                        </a>
                      ) : (
                        <span className="field-hint">
                          {new Date(item.createdAt).toLocaleString('vi-VN')}
                        </span>
                      )}

                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        disabled={cabBusy}
                        onClick={() => handleDeleteCabinet(item.id)}
                      >
                        <Trash2 size={13} />
                        <span>Xóa</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {zoomPhoto && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          onClick={() => setZoomPhoto(null)}
        >
          <div className="modal-card lightbox-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-head">
              <h3 className="modal-title">Ảnh minh chứng Tủ quà Noel</h3>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setZoomPhoto(null)}
                aria-label="Đóng ảnh"
              >
                <X size={18} />
              </button>
            </div>
            <img src={zoomPhoto} alt="Ảnh minh chứng" className="lightbox-full-img" />
          </div>
        </div>
      )}
    </div>
  );
}
