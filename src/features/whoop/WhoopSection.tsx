import { fmtTime } from "../../lib/format";
import { Row, SectionLabel } from "../../ui/Row";
import { connectWhoop, useWhoopDisconnect, useWhoopStatus } from "./api";

/** Settings → WHOOP: connect or disconnect. Hidden when the deployment has no WHOOP app. */
export function WhoopSection({ result }: { result?: "connected" | "cancelled" | "failed" }) {
  const { data: s } = useWhoopStatus();
  const disconnect = useWhoopDisconnect();
  if (!s?.configured) return null;
  return (
    <>
      <SectionLabel>WHOOP</SectionLabel>
      {s.connected ? (
        <Row>
          <span className="num flex-1 text-[17px]">
            {s.lastSyncAt ? `Synced ${fmtTime(s.lastSyncAt)}` : "Connected"}
          </span>
          <button
            type="button"
            className="h-11 text-[17px] text-warn active:opacity-60"
            onClick={() => disconnect.mutate()}
          >
            Disconnect
          </button>
        </Row>
      ) : (
        <Row>
          <button
            type="button"
            className="h-11 text-[17px] active:opacity-60"
            onClick={connectWhoop}
          >
            Connect
          </button>
          {result === "failed" && (
            <span className="ml-auto text-[13px] text-warn">Connection failed</span>
          )}
        </Row>
      )}
    </>
  );
}
