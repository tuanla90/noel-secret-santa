import { MessageCircleHeart, Sparkles } from 'lucide-react';
import type { SecretHintPublic } from '../types';

interface AnonymousHintsWallProps {
  hints: SecretHintPublic[];
}

function formatHintTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return new Intl.DateTimeFormat('vi-VN', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: 'Asia/Ho_Chi_Minh',
  }).format(d);
}

export function AnonymousHintsWall({ hints }: AnonymousHintsWallProps) {
  return (
    <section className="section hints-wall-section" id="tuong-bi-mat">
      <div className="container">
        <div className="section-header">
          <p className="section-kicker">Góc Chia Sẻ Chung Của Cả Phòng</p>
          <h2 className="section-title">Tường Thư &amp; Bí Mật Công Khai</h2>
          <p className="section-desc">
            Những bức thư công khai gửi tới Ông Già Noel và lời nhắn từ các Santa chọn chế độ Public cho toàn bộ mọi người cùng đọc.
          </p>
        </div>

        {hints.length === 0 ? (
          <div
            style={{
              maxWidth: '640px',
              margin: '0 auto',
              background: '#ffffff',
              border: '1.5px dashed var(--border-strong)',
              borderRadius: 'var(--radius-md)',
              padding: '28px 20px',
              textAlign: 'center',
              color: 'var(--ink-secondary)',
            }}
          >
            <div
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                fontWeight: 700,
                color: 'var(--xmas-red)',
                marginBottom: '6px',
              }}
            >
              <Sparkles size={18} />
              <span>Chưa có manh mối nào được bật mí!</span>
            </div>
            <p className="field-hint">
              Sau khi chọn Secret Santa xong, hãy vào thẻ <strong>Nhiệm vụ Secret Santa</strong> để gửi lời nhắn ẩn danh đầu tiên lên tường nhé.
            </p>
          </div>
        ) : (
          <div className="hints-grid" id="hints-wall-grid">
            {hints.map((h) => (
              <article key={h.id} className="hint-note-card">
                <div>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px',
                      marginBottom: '8px',
                    }}
                  >
                    <span className="badge badge-burgundy">
                      <MessageCircleHeart size={13} />
                      <span>Gửi {h.recipientName}</span>
                    </span>
                    <span className="field-hint" style={{ fontSize: '0.74rem' }}>
                      {formatHintTime(h.createdAt)}
                    </span>
                  </div>
                  <p style={{ color: 'var(--ink-primary)', fontSize: '0.94rem' }}>
                    “{h.message}”
                  </p>
                </div>
                <div
                  style={{
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    color: 'var(--pine-green)',
                    borderTop: '1px solid var(--border-soft)',
                    paddingTop: '8px',
                  }}
                >
                  — {h.alias}
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
