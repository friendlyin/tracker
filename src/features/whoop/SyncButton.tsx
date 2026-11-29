import { cx } from "../../ui/cx";
import { RefreshIcon } from "../../ui/icons";
import { useWhoopStatus, useWhoopSync } from "./api";

/** Home header: pulls WHOOP data on demand. Shown only when WHOOP is connected. */
export function WhoopSyncButton() {
  const status = useWhoopStatus();
  const sync = useWhoopSync();
  if (!status.data?.connected) return null;
  return (
    <button
      type="button"
      aria-label="Sync WHOOP"
      disabled={sync.isPending}
      onClick={() => sync.mutate()}
      className={cx(
        "grid size-11 place-items-center active:opacity-60",
        sync.isError ? "text-warn" : "text-ink",
      )}
    >
      <RefreshIcon className={cx(sync.isPending && "animate-spin")} />
    </button>
  );
}
