/**
 * Mã VietQR (chuẩn NAPAS / EMVCo Merchant-Presented QR) tạo cục bộ, không gọi dịch vụ ngoài.
 * Mỗi trường TLV: id (2 chữ số) + độ dài (2 chữ số, có số 0 đệm) + giá trị.
 */

const MAX_TLV_LENGTH = 99;
const MAX_MESSAGE_LENGTH = 50;
const NAPAS_AID = 'A000000727';
const SERVICE_CODE = 'QRIBFTTA';

/** CRC-16/CCITT-FALSE: poly 0x1021, init 0xFFFF, không đảo bit, không xorout. */
export function crc16ccitt(s: string): string {
  let crc = 0xffff;
  for (const byte of new TextEncoder().encode(s)) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) {
      crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

/** Bỏ dấu tiếng Việt, đ/Đ → d/D, để chuỗi chỉ còn ASCII. */
export function stripDiacritics(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D');
}

function tlv(id: string, value: string): string {
  if (value.length > MAX_TLV_LENGTH) {
    throw new Error(`Trường ${id} vượt quá ${MAX_TLV_LENGTH} ký tự`);
  }
  return id + String(value.length).padStart(2, '0') + value;
}

export type VietQrParams = {
  bankBin: string;
  accountNo: string;
  amount?: number;
  message?: string;
};

export function buildVietQrPayload(p: VietQrParams): string {
  if (!/^\d{6}$/.test(p.bankBin)) {
    throw new Error('Mã BIN ngân hàng phải gồm đúng 6 chữ số');
  }
  if (!/^\d+$/.test(p.accountNo)) {
    throw new Error('Số tài khoản chỉ được gồm chữ số');
  }
  if (p.amount !== undefined && !(Number.isSafeInteger(p.amount) && p.amount > 0)) {
    throw new Error('Số tiền phải là số nguyên dương');
  }

  let message: string | undefined;
  if (p.message !== undefined) {
    const ascii = stripDiacritics(p.message);
    if (/[^\x00-\x7F]/.test(ascii)) {
      throw new Error('Nội dung chuyển khoản chỉ được dùng chữ và số không dấu');
    }
    if (ascii.length > MAX_MESSAGE_LENGTH) {
      throw new Error('Nội dung chuyển khoản tối đa 50 ký tự');
    }
    message = ascii.length > 0 ? ascii : undefined;
  }

  let body = '';
  body += tlv('00', '01');
  body += tlv('01', p.amount === undefined ? '11' : '12');
  body += tlv(
    '38',
    tlv('00', NAPAS_AID) +
      tlv('01', tlv('00', p.bankBin) + tlv('01', p.accountNo)) +
      tlv('02', SERVICE_CODE),
  );
  body += tlv('53', '704');
  if (p.amount !== undefined) {
    body += tlv('54', String(p.amount));
  }
  body += tlv('58', 'VN');
  if (message !== undefined) {
    body += tlv('62', tlv('08', message));
  }
  body += '6304';
  return body + crc16ccitt(body);
}
