import { api, translateError } from '../../lib/api';
import { supabase } from '../../lib/supabase';
import type { ImportOp } from '../../domain/csvImport';

type P = Record<string, unknown>;

function need(ids: Map<string, string>, key: unknown): string {
  const id = ids.get(String(key));
  if (!id) throw new Error(`Chưa có khoản nào được nhập cho import_key "${String(key)}"`);
  return id;
}

/** Thực thi một thao tác import. `ids` ghi nhớ import_key → id khoản đã tạo trong phiên này. */
export async function executeOp(op: ImportOp, ids: Map<string, string>): Promise<void> {
  const p = op.payload as P;
  switch (op.kind) {
    case 'create_savings':
      ids.set(String(p.importKey), await api.createSavings({ base: p.base as P, detail: p.detail as P }));
      return;
    case 'create_cd':
      ids.set(String(p.importKey), await api.createCd({ base: p.base as P, detail: p.detail as P }));
      return;
    case 'create_metal':
      ids.set(String(p.importKey), await api.createMetal({ base: p.base as P, detail: p.detail as P }));
      return;
    case 'sell':
      await api.sellPosition({
        positionId: need(ids, p.importKey),
        onDate: op.date,
        quantity: p.quantity as number,
        proceeds: p.proceeds as number,
      });
      return;
    case 'set_parent': {
      const { error } = await supabase
        .from('positions')
        .update({ parent_id: need(ids, p.parentKey) })
        .eq('id', need(ids, p.childKey));
      if (error) throw new Error(translateError(error.message));
      return;
    }
    case 'fund_buy':
      await api.fundBuy({
        subAccountId: p.subAccountId as string,
        onDate: op.date,
        fundCode: p.fundCode as string,
        units: p.units as number,
        unitPrice: p.unitPrice as number,
        total: p.total as number,
        platformTxnRef: p.platformTxnRef as string | null,
      });
      return;
    case 'fund_sell':
      await api.fundSell({
        subAccountId: p.subAccountId as string,
        fundCode: p.fundCode as string,
        onDate: op.date,
        units: p.units as number,
        proceeds: p.proceeds as number,
        fee: p.fee as number,
      });
      return;
    case 'price':
      await api.upsertManualPrice({
        priceKey: p.priceKey as string,
        onDate: op.date,
        unit: p.unit as 'luong' | 'chi' | 'gram' | 'kg' | 'unit',
        buyPrice: p.buyPrice as number,
        sellPrice: p.sellPrice as number | null,
      });
      return;
    default:
      throw new Error('Loại thao tác không hỗ trợ: ' + op.kind);
  }
}
