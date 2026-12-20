import { goToLogin, outbox, useLoginNeeded, useOutbox } from "../lib/api";
import { cx } from "./cx";
import { CloudUpIcon } from "./icons";

// Writes not yet synced (no signal), in the header of every screen. Nothing shows when all is synced.
// Writes the server refused are shown in the warning color until tapped. When the login has expired
// and the app could not reach the login page on its own, a log-in button takes its place.

interface Props {
  count: number;
  refused: boolean;
}

function IconCount({ count, refused }: Props) {
  return (
    <span className={cx("flex items-center gap-1 px-1", refused ? "text-warn" : "text-ink-2")}>
      <CloudUpIcon className="size-5" />
      <span className="num text-[15px]">{count}</span>
    </span>
  );
}

export function SyncState() {
  const s = useOutbox();
  const login = useLoginNeeded();
  if (login) {
    return (
      <button
        type="button"
        onClick={goToLogin}
        className="flex h-11 items-center px-2 text-[15px] font-semibold text-warn"
      >
        Log in
      </button>
    );
  }
  const refused = s.rejected > 0;
  if (!refused && s.pending === 0) return null;
  const view = <IconCount count={refused ? s.rejected : s.pending} refused={refused} />;
  if (!refused) return <span className="flex h-11 items-center">{view}</span>;
  return (
    <button
      type="button"
      onClick={outbox.clearRejected}
      aria-label={`${s.rejected} not saved`}
      className="flex h-11 min-w-11 items-center justify-center"
    >
      {view}
    </button>
  );
}
