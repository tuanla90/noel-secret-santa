export function downloadGiftTagPng(giftCode: string, partyTitle: string) {
  const canvas = document.createElement('canvas');
  canvas.width = 760;
  canvas.height = 440;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  ctx.fillStyle = '#FFFDF9';
  ctx.fillRect(0, 0, 760, 440);

  ctx.strokeStyle = '#A30D14';
  ctx.lineWidth = 8;
  ctx.setLineDash([18, 12]);
  ctx.strokeRect(22, 22, 716, 396);
  ctx.setLineDash([]);

  ctx.fillStyle = '#A30D14';
  ctx.fillRect(22, 22, 716, 92);

  ctx.fillStyle = '#FFFFFF';
  ctx.textAlign = 'center';
  ctx.font = 'bold 34px system-ui, sans-serif';
  ctx.fillText('NHÃN DÁN HỘP QUÀ SECRET SANTA', 380, 68);
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillStyle = '#FFE4E6';
  ctx.fillText(partyTitle || 'Đêm Giáng Sinh Ấm Áp 2026', 380, 98);

  ctx.fillStyle = '#5C4747';
  ctx.font = '600 22px system-ui, sans-serif';
  ctx.fillText('CHỈ DÁN DUY NHẤT MÃ ID NÀY LÊN HỘP QUÀ (KHÔNG GHI TÊN)', 380, 162);

  ctx.fillStyle = '#FDEEEF';
  ctx.fillRect(140, 192, 480, 122);
  ctx.strokeStyle = '#A30D14';
  ctx.lineWidth = 4;
  ctx.strokeRect(140, 192, 480, 122);

  ctx.fillStyle = '#A30D14';
  ctx.font = 'bold 72px monospace';
  ctx.fillText(giftCode, 380, 276);

  ctx.fillStyle = '#146B53';
  ctx.font = '600 20px system-ui, sans-serif';
  ctx.fillText('Admin sẽ tra mã vào tối 24/12 để gọi chủ nhân lên mở quà!', 380, 368);

  const link = document.createElement('a');
  link.download = `nhan-qua-${giftCode}.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
}
