import { Link } from 'react-router-dom';
import { useLineageIndex, type LineageNode } from '../useAssets';

/** Từ vị thế đi ngược parent_id tới gốc (gốc trước); chống vòng lặp. */
export function ancestorsOf(id: string, nodes: LineageNode[]): LineageNode[] {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const chain: LineageNode[] = [];
  const seen = new Set<string>([id]);
  let cur = byId.get(id)?.parent_id ?? null;
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const n = byId.get(cur);
    if (!n) break;
    chain.unshift(n);
    cur = n.parent_id;
  }
  return chain;
}

export const childrenOf = (id: string, nodes: LineageNode[]) =>
  nodes.filter((n) => n.parent_id === id);

function NodeLink({ node }: { node: LineageNode }) {
  return (
    <Link to={`/assets/${node.id}`} className="inline-flex min-h-11 items-center text-blue-700 underline">
      {node.code}
    </Link>
  );
}

export function LineageSection({ id, code }: { id: string; code: string }) {
  const q = useLineageIndex();
  if (q.isPending) return <p className="text-sm text-slate-500">Đang tải nguồn gốc…</p>;
  if (q.error) return <p className="text-sm text-red-600">Không tải được nguồn gốc: {q.error.message}</p>;
  const nodes = q.data ?? [];
  const ancestors = ancestorsOf(id, nodes);
  const children = childrenOf(id, nodes);
  return (
    <section aria-label="Nguồn gốc" className="flex flex-col gap-1">
      <h2 className="font-semibold">Nguồn gốc</h2>
      {ancestors.length === 0 && children.length === 0 ? (
        <p className="text-sm text-slate-500">Khoản gốc, chưa tách / sửa / chuyển.</p>
      ) : (
        <>
          <p className="flex flex-wrap items-center gap-x-1 text-sm">
            {ancestors.map((a) => (
              <span key={a.id} className="flex items-center gap-x-1">
                <NodeLink node={a} />
                <span aria-hidden>›</span>
              </span>
            ))}
            <strong>{code}</strong>
          </p>
          {children.length > 0 && (
            <div className="text-sm">
              <span className="text-slate-600">Khoản con:</span>
              <ul className="flex flex-wrap gap-x-3">
                {children.map((c) => (
                  <li key={c.id}>
                    <NodeLink node={c} />
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}
