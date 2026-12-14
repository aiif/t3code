import type {
  PersonalLiveMcpServer,
  PersonalMcpServerStatus,
  PersonalThreadCapabilities,
} from "@t3tools/contracts";

/** T3 registers its own MCP server in every session; users never configured it. */
const isT3Server = (name: string) => /^t3-code([-_]|$)/u.test(name.trim().toLowerCase());

const CLAUDE_STATUSES: ReadonlySet<string> = new Set([
  "connected",
  "pending",
  "needs-auth",
  "failed",
  "disabled",
]);

/** The slices of Claude's `mcpServerStatus()` and `getContextUsage()` this reads. */
export interface ClaudeCapabilitySources {
  readonly statuses: ReadonlyArray<{
    readonly name: string;
    readonly status: string;
    readonly error?: string;
    readonly tools?: ReadonlyArray<unknown>;
  }>;
  readonly usage: {
    readonly mcpTools: ReadonlyArray<{
      readonly name: string;
      readonly serverName: string;
      readonly tokens: number;
      readonly isLoaded?: boolean;
    }>;
    readonly mcpInstructions?: ReadonlyArray<{
      readonly serverName: string;
      readonly tokens: number;
    }>;
    readonly skills?: {
      readonly totalSkills: number;
      readonly includedSkills: number;
      readonly tokens: number;
      readonly skillFrontmatter: ReadonlyArray<{ readonly name: string; readonly tokens: number }>;
    };
  } | null;
}

const normalized = (name: string) => name.replace(/[^a-zA-Z0-9_-]/gu, "_");

export function claudeThreadCapabilities(
  sources: ClaudeCapabilitySources,
): Omit<PersonalThreadCapabilities, "session" | "checkedAt"> {
  const usage = sources.usage;
  const mcpServers = sources.statuses
    .filter((server) => !isT3Server(server.name) && server.name.trim().length > 0)
    .map((server): PersonalLiveMcpServer => {
      // mcpTools[].serverName is normalized like tool names; mcpInstructions keeps the raw name.
      const tools = usage?.mcpTools.filter(
        (tool) => tool.serverName === server.name || tool.serverName === normalized(server.name),
      );
      const instructions =
        usage?.mcpInstructions?.find((entry) => entry.serverName === server.name)?.tokens ?? 0;
      const inContext = (tools ?? []).reduce(
        (sum, tool) => sum + (tool.isLoaded === false ? 0 : tool.tokens),
        0,
      );
      const deferred = (tools ?? []).reduce(
        (sum, tool) => sum + (tool.isLoaded === false ? tool.tokens : 0),
        0,
      );
      const toolCount = server.tools?.length ?? tools?.length;
      return {
        name: server.name.trim(),
        status: (CLAUDE_STATUSES.has(server.status)
          ? server.status
          : "pending") as PersonalMcpServerStatus,
        ...(toolCount === undefined ? {} : { toolCount }),
        ...(usage === null ? {} : { contextTokens: inContext + instructions }),
        ...(usage === null ? {} : { deferredTokens: deferred }),
        ...(server.error === undefined || server.error.length === 0 ? {} : { error: server.error }),
      };
    });
  const skills = usage?.skills;
  return {
    mcpServers,
    ...(skills === undefined
      ? {}
      : {
          skills: {
            tokens: skills.tokens,
            included: skills.includedSkills,
            total: skills.totalSkills,
            entries: skills.skillFrontmatter
              .filter((skill) => skill.name.trim().length > 0)
              .map((skill) => ({
                name: skill.name.trim(),
                tokens: Math.max(0, Math.round(skill.tokens)),
              })),
          },
        }),
  };
}

const CODEX_STATUSES: Readonly<Record<string, PersonalMcpServerStatus>> = {
  connected: "connected",
  notStarted: "pending",
  starting: "pending",
  authenticationRequired: "needs-auth",
  failed: "failed",
  cancelled: "failed",
  disabled: "disabled",
};

/** Codex's `mcpServerStatus/list` reports connection and sign-in state, but no token counts. */
export function codexThreadCapabilities(
  servers: ReadonlyArray<{
    readonly name: string;
    readonly authStatus: string;
    readonly runtimeStatus?: string | null;
    readonly tools: Readonly<Record<string, unknown>>;
    readonly toolsError?: string | null;
  }>,
): Omit<PersonalThreadCapabilities, "session" | "checkedAt"> {
  return {
    mcpServers: servers
      .filter((server) => !isT3Server(server.name) && server.name.trim().length > 0)
      .map((server): PersonalLiveMcpServer => {
        const toolCount = Object.keys(server.tools).length;
        const status =
          (server.runtimeStatus == null ? undefined : CODEX_STATUSES[server.runtimeStatus]) ??
          (server.authStatus === "notLoggedIn"
            ? "needs-auth"
            : toolCount > 0
              ? "connected"
              : "pending");
        return {
          name: server.name.trim(),
          status,
          toolCount,
          ...(server.toolsError ? { error: server.toolsError } : {}),
        };
      }),
  };
}
