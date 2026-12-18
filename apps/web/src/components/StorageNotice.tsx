import { useStore } from '@/lib/store/store-context';

export function StorageNotice() {
  if (useStore().durable) return null;
  return (
    <p role="status" className="mb-6 border-y py-3 text-sm leading-relaxed">
      This browser is blocking storage. Keep this tab open until your reviews sync.
    </p>
  );
}
