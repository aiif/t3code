import { describe, expect, it } from "vite-plus/test";

import {
  mergeImportedEnvironmentVariables,
  parseEnvironmentVariables,
  type EnvironmentDraftRow,
} from "./environmentVariables.logic";

describe("parseEnvironmentVariables", () => {
  it("reads .env files with comments, export lines, and quoted values", () => {
    expect(
      parseEnvironmentVariables(`# Claude Code
ANTHROPIC_BASE_URL=https://apiking.ai
export ANTHROPIC_AUTH_TOKEN="sk-ant-123"
PLAIN='hello world'
EMPTY=
ESCAPED="first\\nsecond"
INLINE=value # trailing comment
`),
    ).toEqual([
      { name: "ANTHROPIC_BASE_URL", value: "https://apiking.ai" },
      { name: "ANTHROPIC_AUTH_TOKEN", value: "sk-ant-123" },
      { name: "PLAIN", value: "hello world" },
      { name: "EMPTY", value: "" },
      { name: "ESCAPED", value: "first\nsecond" },
      { name: "INLINE", value: "value" },
    ]);
  });

  it("reads assignments inside a shell alias with line continuations", () => {
    expect(
      parseEnvironmentVariables(`alias ka="IS_SANDBOX=1 \\
CLAUDE_CODE_NO_FLICKER=1 \\
CLAUDE_CODE_MAX_CONTEXT_TOKENS=983616 \\
ANTHROPIC_BASE_URL=https://apiking.ai \\
API_TIMEOUT_MS=3000000 \\
CLAUDE_CODE_SUBAGENT_MODEL=auto \\
claude --dangerously-skip-permissions --effort max"`),
    ).toEqual([
      { name: "IS_SANDBOX", value: "1" },
      { name: "CLAUDE_CODE_NO_FLICKER", value: "1" },
      { name: "CLAUDE_CODE_MAX_CONTEXT_TOKENS", value: "983616" },
      { name: "ANTHROPIC_BASE_URL", value: "https://apiking.ai" },
      { name: "API_TIMEOUT_MS", value: "3000000" },
      { name: "CLAUDE_CODE_SUBAGENT_MODEL", value: "auto" },
    ]);
  });

  it("keeps values that contain '=' and URL query separators", () => {
    expect(
      parseEnvironmentVariables("FLAGS=--effort=max\nBASE_URL=https://example.test/?a=1&b=2"),
    ).toEqual([
      { name: "FLAGS", value: "--effort=max" },
      { name: "BASE_URL", value: "https://example.test/?a=1&b=2" },
    ]);
  });

  it("accepts spaces around the equals sign and CRLF line endings", () => {
    expect(parseEnvironmentVariables("FOO = bar\r\nBAZ=qux\r\n")).toEqual([
      { name: "FOO", value: "bar" },
      { name: "BAZ", value: "qux" },
    ]);
  });

  it("reads PowerShell env assignments", () => {
    expect(
      parseEnvironmentVariables(
        '$env:ANTHROPIC_BASE_URL = "https://apiking.ai"\n$Env:API_TIMEOUT_MS=3000000',
      ),
    ).toEqual([
      { name: "ANTHROPIC_BASE_URL", value: "https://apiking.ai" },
      { name: "API_TIMEOUT_MS", value: "3000000" },
    ]);
  });

  it("keeps the last value for duplicate names", () => {
    expect(parseEnvironmentVariables("FOO=1\nBAR=2\nFOO=3")).toEqual([
      { name: "FOO", value: "3" },
      { name: "BAR", value: "2" },
    ]);
  });

  it("ignores lowercase names, flags, and commented-out assignments", () => {
    expect(
      parseEnvironmentVariables(`#DISABLED=1
lower_case=1
--flag=value
not a variable`),
    ).toEqual([]);
  });

  it("finds assignments wrapped in a quoted alias body", () => {
    expect(parseEnvironmentVariables(`alias opt="FOO=1 BAR=2"`)).toEqual([
      { name: "FOO", value: "1" },
      { name: "BAR", value: "2" },
    ]);
  });
});

const draftRow = (
  id: string,
  name: string,
  value: string,
  sensitive: boolean,
  valueRedacted?: boolean,
): EnvironmentDraftRow => ({
  id,
  name,
  value,
  sensitive,
  ...(valueRedacted === undefined ? {} : { valueRedacted }),
});

describe("mergeImportedEnvironmentVariables", () => {
  const newIds = () => {
    let next = 0;
    return () => `new-${next++}`;
  };

  it("drops an empty placeholder row and appends imports in order", () => {
    expect(
      mergeImportedEnvironmentVariables({
        rows: [draftRow("blank", "", "", true)],
        imported: [
          { name: "FOO", value: "1" },
          { name: "BAR", value: "2" },
        ],
        nextId: newIds(),
      }),
    ).toEqual([
      { id: "new-0", name: "FOO", value: "1", sensitive: false },
      { id: "new-1", name: "BAR", value: "2", sensitive: false },
    ]);
  });

  it("replaces an existing row's value in place and makes a redacted row editable again", () => {
    expect(
      mergeImportedEnvironmentVariables({
        rows: [
          draftRow("secret", "ANTHROPIC_AUTH_TOKEN", "", true, true),
          draftRow("plain", "BASE_URL", "https://old.test", false),
        ],
        imported: [
          { name: "ANTHROPIC_AUTH_TOKEN", value: "new-token" },
          { name: "BASE_URL", value: "https://new.test" },
        ],
        nextId: newIds(),
      }),
    ).toEqual([
      {
        id: "secret",
        name: "ANTHROPIC_AUTH_TOKEN",
        value: "new-token",
        sensitive: true,
      },
      { id: "plain", name: "BASE_URL", value: "https://new.test", sensitive: false },
    ]);
  });

  it("leaves policy-managed names out of the import", () => {
    expect(
      mergeImportedEnvironmentVariables({
        rows: [],
        imported: [
          { name: "MANAGED_URL", value: "https://managed.test" },
          { name: "OTHER", value: "1" },
        ],
        managedNames: new Set(["MANAGED_URL"]),
        nextId: newIds(),
      }),
    ).toEqual([{ id: "new-0", name: "OTHER", value: "1", sensitive: false }]);
  });

  it("returns the rows unchanged when nothing can be imported", () => {
    const rows = [draftRow("secret", "MANAGED_URL", "", true, true)];
    expect(
      mergeImportedEnvironmentVariables({
        rows,
        imported: [{ name: "MANAGED_URL", value: "https://managed.test" }],
        managedNames: new Set(["MANAGED_URL"]),
        nextId: newIds(),
      }),
    ).toBe(rows);
  });
});
