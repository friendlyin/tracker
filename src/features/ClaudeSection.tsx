import { type ReactNode, useEffect, useState } from "react";
import { connectClaudeUrl, mcpUrl } from "../../shared/claude";
import { useVariant } from "../dev/variants";
import { Row, SectionLabel } from "../ui/Row";
import { useMe } from "./profile";

// Settings → Claude: connect your own Claude to this app's MCP server, by a link that fills in
// Claude's connector dialog or by copying the address (another device, or Claude Code).

export function ClaudeSection() {
  const View = useVariant("settings.claude", { link: ConnectLink, steps: Steps });
  return (
    <>
      <SectionLabel>Claude</SectionLabel>
      <View />
      <Address />
    </>
  );
}

function ConnectLink() {
  return (
    <Row>
      <OpenClaude className="flex-1">Connect</OpenClaude>
    </Row>
  );
}

function Steps() {
  const me = useMe();
  return (
    <ol>
      <Step n={1}>
        <OpenClaude className="flex-1">Open Claude</OpenClaude>
      </Step>
      <Step n={2}>Continue, Add, Connect</Step>
      <Step n={3}>
        <span className="min-w-0 break-words">Log in as {me.data?.email ?? "yourself"}, Allow</span>
      </Step>
    </ol>
  );
}

function Step({ n, children }: { n: number; children: ReactNode }) {
  return (
    <li className="flex min-h-13 items-center gap-3 border-b border-line text-[17px]">
      <span className="num w-4 text-ink-3">{n}</span>
      {children}
    </li>
  );
}

function OpenClaude({ children, className }: { children: ReactNode; className: string }) {
  return (
    <a
      href={connectClaudeUrl(window.location.origin)}
      target="_blank"
      rel="noreferrer"
      className={`flex min-h-13 items-center text-[17px] active:opacity-60 ${className}`}
    >
      {children}
    </a>
  );
}

function Address() {
  const url = mcpUrl(window.location.origin);
  const [result, setResult] = useState<"Copied" | "Failed" | null>(null);
  useEffect(() => {
    if (!result) return;
    const id = setTimeout(() => setResult(null), 2000);
    return () => clearTimeout(id);
  }, [result]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setResult("Copied");
    } catch {
      setResult("Failed");
    }
  };

  return (
    <Row>
      <span className="min-w-0 flex-1 select-all truncate text-[15px] text-ink-2">{url}</span>
      <button
        type="button"
        aria-label="Copy address"
        className="h-11 min-w-11 text-right text-[17px] active:opacity-60"
        onClick={() => void copy()}
      >
        <span aria-live="polite">{result ?? "Copy"}</span>
      </button>
    </Row>
  );
}
