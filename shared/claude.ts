// Connecting Claude to this deployment. The address follows from the app's own origin, so the
// hostname is never configured or committed.

/** The MCP server's address, pasted into Claude as a custom connector. */
export const mcpUrl = (origin: string) => `${origin}/mcp`;

/**
 * Opens Claude's "Add custom connector" dialog with the name and address filled in; the user still
 * confirms there. Documented at https://claude.com/docs/connectors/building/directory-vs-custom.
 */
export const connectClaudeUrl = (origin: string) =>
  `https://claude.ai/customize/connectors?modal=add-custom-connector&connectorName=Tracker&connectorUrl=${encodeURIComponent(mcpUrl(origin))}`;
