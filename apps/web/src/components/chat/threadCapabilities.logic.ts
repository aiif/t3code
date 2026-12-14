import type {
  OrchestrationV2TurnItem,
  PersonalLiveMcpServer,
  ServerProviderSkill,
  ToolActivitySource,
} from "@t3tools/contracts";
import { formatProviderSkillDisplayName, matchInlineSkills } from "@t3tools/shared/inlineSkills";
import { mcpServerName, skillInvocation } from "@t3tools/shared/toolActivity";

/** The slice of a timeline entry the capabilities panel reads. */
export interface ThreadCapabilityEntry {
  readonly kind: string;
  readonly message?: { readonly role: string; readonly text: string } | null;
  readonly entry?: {
    readonly structuredPayload?: OrchestrationV2TurnItem | null;
    readonly toolSource?: ToolActivitySource | null;
    readonly toolTitle?: string | null;
    readonly label?: string | null;
  } | null;
}

export interface ThreadCapabilitySkill {
  readonly key: string;
  readonly name: string;
  readonly rawName: string;
  readonly path: string | null;
  readonly scope: string | null;
  readonly enabled: boolean;
  readonly uses: number;
  readonly requests: number;
}

export interface ThreadCapabilityMcpServer {
  readonly key: string;
  readonly name: string;
  readonly calls: number;
}

export interface ThreadCapabilities {
  /** Skills the thread loaded or the user asked for, most used first. */
  readonly skills: ReadonlyArray<ThreadCapabilitySkill>;
  /** Discovered skills the thread never used or mentioned. */
  readonly availableSkills: ReadonlyArray<ThreadCapabilitySkill>;
  readonly mcpServers: ReadonlyArray<ThreadCapabilityMcpServer>;
}

const T3_MCP_SERVER = "t3-code";

/** T3 registers its own MCP server per thread (`t3-code-thread_<id>` on OpenCode). */
function isT3McpServer(name: string): boolean {
  const normalized = normalizeSkillKey(name);
  return (
    normalized === T3_MCP_SERVER ||
    normalized.startsWith(`${T3_MCP_SERVER}-`) ||
    normalized.startsWith(`${T3_MCP_SERVER}_`)
  );
}

function normalizeSkillKey(name: string): string {
  return name.trim().toLowerCase();
}

function skillLabel(value: string): string {
  return value.replaceAll(/[_-]+/gu, " ").trim();
}

function serverKey(name: string): string {
  return `mcp:${name.trim().toLowerCase()}`;
}

export function deriveThreadCapabilities(input: {
  readonly skills: ReadonlyArray<ServerProviderSkill>;
  readonly entries: ReadonlyArray<ThreadCapabilityEntry>;
}): ThreadCapabilities {
  const knownSkills = new Map<string, ServerProviderSkill>();
  for (const skill of input.skills) {
    knownSkills.set(normalizeSkillKey(skill.name), skill);
    const displayKey =
      skill.displayName === undefined ? null : normalizeSkillKey(skill.displayName);
    if (displayKey !== null && displayKey.length > 0 && !knownSkills.has(displayKey)) {
      knownSkills.set(displayKey, skill);
    }
  }

  const skills = new Map<
    string,
    {
      readonly known: ServerProviderSkill | null;
      readonly name: string;
      uses: number;
      requests: number;
    }
  >();
  const mcpServers = new Map<string, ThreadCapabilityMcpServer>();

  const ensureSkill = (name: string) => {
    const trimmed = name.trim();
    const known = knownSkills.get(normalizeSkillKey(trimmed)) ?? null;
    // Aliases (a display name) collapse onto the provider skill's own id.
    const key = normalizeSkillKey(known?.name ?? trimmed);
    const existing = skills.get(key);
    if (existing !== undefined) return existing;
    const row = {
      known,
      name: known === null ? skillLabel(trimmed) : formatProviderSkillDisplayName(known),
      uses: 0,
      requests: 0,
    };
    skills.set(key, row);
    return row;
  };

  const recordMcpCall = (key: string, name: string) => {
    const existing = mcpServers.get(key);
    if (existing !== undefined) {
      mcpServers.set(key, { ...existing, calls: existing.calls + 1 });
    } else {
      mcpServers.set(key, { key, name: skillLabel(name), calls: 1 });
    }
  };

  for (const entry of input.entries) {
    if (entry.kind === "message" && entry.message?.role === "user") {
      const seen = new Set<string>();
      for (const { skill } of matchInlineSkills(entry.message.text, input.skills)) {
        const key = normalizeSkillKey(skill.name);
        if (seen.has(key)) continue;
        seen.add(key);
        ensureSkill(skill.name).requests += 1;
      }
      continue;
    }
    if (entry.kind !== "work") continue;

    const payload = entry.entry?.structuredPayload;
    const toolName =
      payload?.type === "dynamic_tool"
        ? payload.toolName
        : (entry.entry?.toolTitle ?? entry.entry?.label ?? null);
    const skill = skillInvocation(
      toolName,
      payload?.type === "dynamic_tool" ? payload.input : undefined,
    );
    if (skill !== undefined) {
      ensureSkill(skill.name).uses += 1;
      continue;
    }

    const source =
      (payload?.type === "dynamic_tool" ? payload.toolSource : undefined) ??
      entry.entry?.toolSource ??
      null;
    if (source !== null && source.kind === "integration" && source.key.startsWith("mcp:")) {
      const server = source.key.slice("mcp:".length);
      if (isT3McpServer(server)) continue;
      recordMcpCall(source.key, source.name);
      continue;
    }
    const server = mcpServerName(toolName);
    if (server !== undefined && !isT3McpServer(server)) {
      recordMcpCall(serverKey(server), server);
    }
  }

  const rows: ThreadCapabilitySkill[] = [...skills.entries()].map(([key, row]) => {
    const known = row.known;
    return {
      key,
      name: row.name,
      rawName: known?.name ?? row.name,
      path: known?.path ?? null,
      scope: known?.scope ?? null,
      enabled: known?.enabled ?? true,
      uses: row.uses,
      requests: row.requests,
    };
  });

  const used = rows
    .filter((row) => row.uses > 0 || row.requests > 0)
    .toSorted(
      (left, right) =>
        right.uses - left.uses ||
        right.requests - left.requests ||
        left.name.localeCompare(right.name),
    );
  const available = input.skills
    .filter((skill) => skill.enabled && !skills.has(normalizeSkillKey(skill.name)))
    .map((skill): ThreadCapabilitySkill => ({
      key: normalizeSkillKey(skill.name),
      name: formatProviderSkillDisplayName(skill),
      rawName: skill.name,
      path: skill.path,
      scope: skill.scope ?? null,
      enabled: skill.enabled,
      uses: 0,
      requests: 0,
    }))
    .toSorted((left, right) => left.name.localeCompare(right.name));

  return {
    skills: used,
    availableSkills: available,
    mcpServers: [...mcpServers.values()].toSorted(
      (left, right) => right.calls - left.calls || left.name.localeCompare(right.name),
    ),
  };
}

export interface ThreadCapabilityMcpRow {
  readonly key: string;
  readonly name: string;
  readonly calls: number;
  /** What the running session reports; null when it reported nothing about this server. */
  readonly live: PersonalLiveMcpServer | null;
}

// Claude reports tool calls under `mcp__<name>__` with characters outside [a-zA-Z0-9_-] replaced.
const mcpMatchKey = (name: string) =>
  name
    .trim()
    .toLowerCase()
    .replaceAll(/[^a-z0-9_-]/gu, "_");

/** Joins the session's live MCP servers with the calls this thread made, biggest context cost first. */
export function mergeLiveMcpServers(
  called: ReadonlyArray<ThreadCapabilityMcpServer>,
  live: ReadonlyArray<PersonalLiveMcpServer> | null,
): ReadonlyArray<ThreadCapabilityMcpRow> {
  const rows = new Map<string, ThreadCapabilityMcpRow>();
  for (const server of live ?? []) {
    rows.set(mcpMatchKey(server.name), {
      key: `mcp:${server.name.trim().toLowerCase()}`,
      name: server.name,
      calls: 0,
      live: server,
    });
  }
  for (const server of called) {
    const matchKey = mcpMatchKey(server.key.slice("mcp:".length));
    const existing = rows.get(matchKey);
    rows.set(
      matchKey,
      existing === undefined
        ? { ...server, live: null }
        : { ...existing, calls: existing.calls + server.calls },
    );
  }
  return [...rows.values()].toSorted(
    (left, right) =>
      (right.live?.contextTokens ?? 0) - (left.live?.contextTokens ?? 0) ||
      right.calls - left.calls ||
      left.name.localeCompare(right.name),
  );
}
