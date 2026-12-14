import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type {
  EnvironmentId,
  PersonalLiveMcpServer,
  PersonalThreadCapabilities,
  ServerProviderSkill,
  ThreadId,
} from "@t3tools/contracts";
import { formatTokens } from "@t3tools/shared/usageFormat";
import { useGT } from "gt-react";
import {
  BookOpenIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  PlugIcon,
  RefreshCwIcon,
} from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { personalThreadCapabilities } from "../../state/personal";
import { useEnvironmentQuery } from "../../state/query";
import { ThreadDetailsControl, ThreadDetailsMoreButton } from "./ThreadDetailsControl";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  deriveThreadCapabilities,
  mergeLiveMcpServers,
  type ThreadCapabilityEntry,
  type ThreadCapabilityMcpRow,
  type ThreadCapabilitySkill,
} from "./threadCapabilities.logic";
import {
  THREAD_DETAILS_PANEL_ICON_CLASS,
  THREAD_DETAILS_PANEL_LOCKED_ROW_CLASS,
} from "./threadDetailsPanelStyles";

const CAPABILITY_ROW_COUNT = 5;

interface ThreadCapabilitiesPanelProps {
  readonly environmentId: EnvironmentId;
  readonly threadId: ThreadId;
  readonly skills: ReadonlyArray<ServerProviderSkill>;
  readonly entries: ReadonlyArray<ThreadCapabilityEntry>;
}

const STATUS_DOT: Record<PersonalLiveMcpServer["status"], string> = {
  connected: "bg-success",
  pending: "bg-warning",
  "needs-auth": "bg-warning",
  failed: "bg-destructive",
  disabled: "bg-muted-foreground/40",
};

/** Skills and MCP servers: what the running session loaded and what they cost, plus what the thread used. */
export function ThreadCapabilitiesPanel(props: ThreadCapabilitiesPanelProps) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const [showAvailable, setShowAvailable] = useState(false);
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const liveQuery = useEnvironmentQuery(
    personalThreadCapabilities({
      environmentId: props.environmentId,
      input: { threadId: props.threadId },
    }),
  );
  const live: PersonalThreadCapabilities | null = liveQuery.data;
  const capabilities = deriveThreadCapabilities({ skills: props.skills, entries: props.entries });
  const mcpRows = mergeLiveMcpServers(
    capabilities.mcpServers,
    live?.session === "live" ? live.mcpServers : null,
  );
  const skillTokens = new Map(
    (live?.skills?.entries ?? []).map((skill) => [skill.name.toLowerCase(), skill.tokens]),
  );
  const rows = [
    ...capabilities.skills.map((skill) => ({ kind: "skill" as const, skill })),
    ...mcpRows.map((server) => ({ kind: "mcp" as const, server })),
  ];
  const available = capabilities.availableSkills;
  if (rows.length === 0 && available.length === 0) return null;

  const visibleRows = expanded ? rows : rows.slice(0, CAPABILITY_ROW_COUNT);
  const openInstructions = (path: string) =>
    useRightPanelStore.getState().openFile(threadRef, path);
  const openSkill = (skill: ThreadCapabilitySkill) =>
    skill.path === null ? null : () => openInstructions(skill.path!);
  const mcpContextTokens = mcpRows.reduce((sum, row) => sum + (row.live?.contextTokens ?? 0), 0);

  return (
    <ThreadDetailsSection
      headingId="thread-details-capabilities-heading"
      title={gt("Skills and MCP")}
      actions={
        <ThreadDetailsControl
          part="icon"
          variant="ghost"
          size="icon-xs"
          aria-label={gt("Refresh live status")}
          disabled={liveQuery.isPending}
          onClick={liveQuery.refresh}
        >
          <RefreshCwIcon aria-hidden className="size-3.5" />
        </ThreadDetailsControl>
      }
    >
      <div>
        <LiveSummary live={live} error={liveQuery.error} mcpContextTokens={mcpContextTokens} />
        <ul className="m-0 list-none p-0">
          {visibleRows.map((row) =>
            row.kind === "skill" ? (
              <SkillRow
                key={`skill:${row.skill.key}`}
                skill={row.skill}
                listingTokens={skillTokens.get(row.skill.rawName.toLowerCase())}
                onOpen={openSkill(row.skill)}
              />
            ) : (
              <McpRow key={row.server.key} server={row.server} />
            ),
          )}
        </ul>
        {rows.length > CAPABILITY_ROW_COUNT ? (
          <ThreadDetailsMoreButton
            expanded={expanded}
            remaining={rows.length - visibleRows.length}
            onToggle={() => setExpanded((current) => !current)}
          />
        ) : null}
        {available.length > 0 ? (
          <>
            <ThreadDetailsControl
              variant="ghost"
              size="sm"
              tone="muted"
              aria-expanded={showAvailable}
              onClick={() => setShowAvailable((current) => !current)}
              className="w-full active:scale-100"
            >
              {showAvailable ? (
                <ChevronUpIcon aria-hidden className="size-4 shrink-0" />
              ) : (
                <ChevronDownIcon aria-hidden className="size-4 shrink-0" />
              )}
              {gt(
                "{count, plural, one {# skill listed, not used yet} other {# skills listed, not used yet}}",
                { count: available.length },
              )}
            </ThreadDetailsControl>
            {showAvailable ? (
              <ul className="m-0 list-none p-0">
                {available.map((skill) => (
                  <SkillRow
                    key={`available:${skill.key}`}
                    skill={skill}
                    listingTokens={skillTokens.get(skill.rawName.toLowerCase())}
                    onOpen={openSkill(skill)}
                  />
                ))}
              </ul>
            ) : null}
          </>
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

function LiveSummary(props: {
  readonly live: PersonalThreadCapabilities | null;
  readonly error: string | null;
  readonly mcpContextTokens: number;
}) {
  const gt = useGT();
  const live = props.live;
  const lines: string[] = [];
  if (live === null) {
    lines.push(
      props.error === null
        ? gt("Checking the agent session…")
        : gt("Couldn't read live status: {error}", { error: props.error }),
    );
  } else if (live.session === "stopped") {
    lines.push(gt("The agent session isn't running. Send a message to see what it loads."));
  } else if (live.session === "unsupported") {
    lines.push(
      gt("This provider doesn't report what it loaded. Counts below come from the thread."),
    );
  } else {
    if (live.skills !== undefined) {
      lines.push(
        gt("Skill list in context: {tokens} tokens ({included} of {total})", {
          tokens: formatTokens(live.skills.tokens),
          included: live.skills.included,
          total: live.skills.total,
        }),
      );
    }
    if (live.mcpServers.some((server) => server.contextTokens !== undefined)) {
      lines.push(
        gt("MCP in context: {tokens} tokens", { tokens: formatTokens(props.mcpContextTokens) }),
      );
    }
    if (lines.length === 0) lines.push(gt("Live from the running agent session"));
  }
  return (
    <div className="flex flex-col gap-0.5 px-2.5 pb-1 text-2xs text-muted-foreground">
      {lines.map((line) => (
        <span key={line}>{line}</span>
      ))}
    </div>
  );
}

function SkillRow(props: {
  readonly skill: Pick<ThreadCapabilitySkill, "name" | "path" | "uses" | "requests">;
  readonly listingTokens: number | undefined;
  readonly onOpen: (() => void) | null;
}) {
  const gt = useGT();
  const skill = props.skill;
  const state =
    skill.uses > 0
      ? gt("Loaded {count}×", { count: skill.uses })
      : skill.requests > 0
        ? gt("Requested", { $context: "skill usage state" })
        : props.listingTokens === undefined
          ? ""
          : gt("Listed", { $context: "skill usage state" });
  const detail =
    skill.uses > 0
      ? gt(
          "Loaded {count, plural, one {once} other {# times}}. Its full instructions are in context.",
          {
            count: skill.uses,
          },
        )
      : skill.requests > 0
        ? gt("Mentioned in the thread. The provider has not reported loading it.")
        : gt("Only its name and description are in context until the agent uses it.");
  return (
    <CapabilityRow
      icon={<BookOpenIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />}
      label={skill.name}
      state={state}
      onOpen={props.onOpen}
      tooltip={
        <>
          <span className="text-foreground">{detail}</span>
          {props.listingTokens === undefined ? null : (
            <span className="text-muted-foreground">
              {gt("Listing: {tokens} tokens", { tokens: formatTokens(props.listingTokens) })}
            </span>
          )}
          {skill.uses > 0 && skill.requests > 0 ? (
            <span className="text-muted-foreground">{gt("Also mentioned in the thread")}</span>
          ) : null}
          {skill.path === null ? null : <span className="text-muted-foreground">{skill.path}</span>}
          {props.onOpen === null ? null : (
            <span className="text-muted-foreground">{gt("Open skill instructions")}</span>
          )}
        </>
      }
    />
  );
}

function McpRow(props: { readonly server: ThreadCapabilityMcpRow }) {
  const gt = useGT();
  const { live, calls } = props.server;
  const statusLabel =
    live === null
      ? null
      : {
          connected: gt("Connected", { $context: "MCP server status" }),
          pending: gt("Connecting", { $context: "MCP server status" }),
          "needs-auth": gt("Needs sign-in", { $context: "MCP server status" }),
          failed: gt("Failed", { $context: "MCP server status" }),
          disabled: gt("Disabled", { $context: "MCP server status" }),
        }[live.status];
  const state =
    live?.contextTokens !== undefined && live.status === "connected"
      ? formatTokens(live.contextTokens)
      : calls > 0
        ? `${calls}×`
        : (statusLabel ?? "");
  return (
    <CapabilityRow
      icon={<PlugIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />}
      label={props.server.name}
      state={state}
      dotClass={live === null ? null : STATUS_DOT[live.status]}
      onOpen={null}
      tooltip={
        <>
          {statusLabel === null ? (
            <span className="text-foreground">{gt("Not reported by the running session")}</span>
          ) : (
            <span className="text-foreground">{statusLabel}</span>
          )}
          {live?.toolCount === undefined ? null : (
            <span className="text-muted-foreground">
              {gt("{count, plural, one {# tool} other {# tools}}", { count: live.toolCount })}
            </span>
          )}
          {live?.contextTokens === undefined ? null : (
            <span className="text-muted-foreground">
              {gt("In context: {tokens} tokens", { tokens: formatTokens(live.contextTokens) })}
            </span>
          )}
          {live?.deferredTokens ? (
            <span className="text-muted-foreground">
              {gt("Deferred until searched: {tokens} tokens", {
                tokens: formatTokens(live.deferredTokens),
              })}
            </span>
          ) : null}
          <span className="text-muted-foreground">
            {gt("Called {count, plural, =0 {not yet} one {once} other {# times}} in this thread", {
              count: calls,
            })}
          </span>
          {live?.error === undefined ? null : (
            <span className="text-destructive-foreground">{live.error}</span>
          )}
        </>
      }
    />
  );
}

function CapabilityRow(props: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly state: string;
  readonly dotClass?: string | null;
  readonly onOpen: (() => void) | null;
  readonly tooltip: ReactNode;
}) {
  const content = (
    <>
      {props.icon}
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
      {props.dotClass ? (
        <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", props.dotClass)} />
      ) : null}
      <span className="shrink-0 text-2xs font-normal tabular-nums text-muted-foreground">
        {props.state}
      </span>
    </>
  );
  return (
    <li className="flex items-center rounded-lg">
      <Tooltip>
        <TooltipTrigger
          delay={200}
          render={
            props.onOpen === null ? (
              <div
                tabIndex={0}
                aria-label={props.state.length > 0 ? `${props.label}: ${props.state}` : props.label}
                className={cn(THREAD_DETAILS_PANEL_LOCKED_ROW_CLASS, "flex items-center gap-2.5")}
              />
            ) : (
              <ThreadDetailsControl size="sm" variant="ghost" part="row" onClick={props.onOpen} />
            )
          }
        >
          {content}
        </TooltipTrigger>
        <TooltipPopup side="left">
          <div className="flex flex-col gap-0.5">{props.tooltip}</div>
        </TooltipPopup>
      </Tooltip>
    </li>
  );
}
