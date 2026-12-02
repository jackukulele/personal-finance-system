import { describe, expect, test } from 'vitest';
import { ASSET_TYPE_LABEL } from './assetRows';

describe('asset type labels', () => {
  test('certificate of deposit is CCTG (chứng chỉ tiền gửi), not CCCD (căn cước công dân)', () => {
    expect(ASSET_TYPE_LABEL.cd).toBe('CCTG');
  });
});
