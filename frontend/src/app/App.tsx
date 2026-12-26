import { createSyncStoragePersister } from '@tanstack/query-sync-storage-persister';
import { QueryClient } from '@tanstack/react-query';
import { PersistQueryClientProvider } from '@tanstack/react-query-persist-client';
import { Scanner } from '@/features/scanner';

const DAY = 24 * 60 * 60 * 1000;

// Prices move daily, so each card is requested at most once a day and kept across restarts.
const queryClient = new QueryClient({
  defaultOptions: { queries: { staleTime: DAY, gcTime: 7 * DAY, retry: 2 } },
});
const persister = createSyncStoragePersister({ storage: window.localStorage, key: 'card-prices' });

export function App() {
  return (
    <PersistQueryClientProvider client={queryClient} persistOptions={{ persister, maxAge: 7 * DAY }}>
      <Scanner />
    </PersistQueryClientProvider>
  );
}
