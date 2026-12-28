import { expect, it } from "vitest";
import { connectClaudeUrl, mcpUrl } from "./claude";

it("points Claude at this deployment's MCP server", () => {
  expect(mcpUrl("https://tracker.example.com")).toBe("https://tracker.example.com/mcp");
});

it("prefills Claude's connector dialog with the encoded address", () => {
  const link = connectClaudeUrl("https://tracker.example.com");
  expect(link).toContain("connectorUrl=https%3A%2F%2Ftracker.example.com%2Fmcp");
  const { origin, pathname, searchParams } = new URL(link);
  expect(origin + pathname).toBe("https://claude.ai/customize/connectors");
  expect(Object.fromEntries(searchParams)).toEqual({
    modal: "add-custom-connector",
    connectorName: "Tracker",
    connectorUrl: "https://tracker.example.com/mcp",
  });
});
