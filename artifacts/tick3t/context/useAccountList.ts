import { useQuery } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { authenticatedGet } from './AuthContext';

export type ListState = { status: 'ready' | 'loading' | 'error'; retry: () => void };

export function useAccountList<T>(account: string | undefined, path: string, valid: (row: T) => boolean) {
  const [saving, setSaving] = useState(false);
  const lock = useRef(false);
  const query = useQuery({
    queryKey: ['account-list', account, path], enabled: !!account, gcTime: 0, retry: false,
    queryFn: async () => {
      const rows = await authenticatedGet<T[]>(path);
      if (!Array.isArray(rows) || !rows.every(row => row != null && valid(row))) throw new Error('Invalid account response');
      return rows;
    },
  });
  const status: ListState['status'] = !account ? 'ready'
    : saving || query.isPending || (query.isError && query.isFetching) ? 'loading'
    : query.isError ? 'error' : 'ready';
  const retry = () => { if (account && !lock.current) void query.refetch(); };
  async function change<R>(send: () => Promise<R>) {
    if (!account || status !== 'ready' || lock.current) throw new Error('Account data unavailable');
    lock.current = true;
    setSaving(true);
    try {
      return await send();
    } finally {
      // A lost response can still mean the server committed the change.
      try { await query.refetch(); }
      finally { lock.current = false; setSaving(false); }
    }
  }
  return { rows: status === 'ready' ? query.data ?? [] : [], state: { status, retry }, change };
}
