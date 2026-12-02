import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import type { EnvironmentId, ServerProviderSkill, ThreadId } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { BookOpenIcon, PlugIcon } from "lucide-react";
import { useState, type ReactNode } from "react";

import { cn } from "../../lib/utils";
import { useRightPanelStore } from "../../rightPanelStore";
import { ThreadDetailsControl, ThreadDetailsMoreButton } from "./ThreadDetailsControl";
import { ThreadDetailsSection } from "./ThreadDetailsSection";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import {
  deriveThreadCapabilities,
  type ThreadCapabilityEntry,
  type ThreadCapabilityMcpServer,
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

/** Skills and MCP servers this thread loaded, plus how many more the provider discovered. */
export function ThreadCapabilitiesPanel(props: ThreadCapabilitiesPanelProps) {
  const gt = useGT();
  const [expanded, setExpanded] = useState(false);
  const threadRef = scopeThreadRef(props.environmentId, props.threadId);
  const capabilities = deriveThreadCapabilities({
    skills: props.skills,
    entries: props.entries,
  });
  const rows = [
    ...capabilities.skills.map((skill) => ({ kind: "skill" as const, skill })),
    ...capabilities.mcpServers.map((server) => ({ kind: "mcp" as const, server })),
  ];
  const availableCount = capabilities.availableSkills.length;
  if (rows.length === 0 && availableCount === 0) return null;

  const visibleRows = expanded ? rows : rows.slice(0, CAPABILITY_ROW_COUNT);
  const remaining = rows.length - visibleRows.length;
  const openInstructions = (path: string) =>
    useRightPanelStore.getState().openFile(threadRef, path);

  return (
    <ThreadDetailsSection
      headingId="thread-details-capabilities-heading"
      title={gt("Skills and MCP")}
    >
      <div>
        <ul className="m-0 list-none p-0">
          {visibleRows.map((row) =>
            row.kind === "skill" ? (
              <SkillRow
                key={`skill:${row.skill.key}`}
                skill={row.skill}
                onOpen={row.skill.path === null ? null : () => openInstructions(row.skill.path!)}
              />
            ) : (
              <McpRow key={row.server.key} server={row.server} />
            ),
          )}
        </ul>
        {availableCount > 0 ? (
          <div className="px-2.5 pt-1 text-2xs text-muted-foreground">
            {gt("{count, plural, one {# skill available} other {# skills available}}", {
              count: availableCount,
            })}
          </div>
        ) : null}
        {rows.length > CAPABILITY_ROW_COUNT ? (
          <ThreadDetailsMoreButton
            expanded={expanded}
            remaining={remaining}
            onToggle={() => setExpanded((current) => !current)}
          />
        ) : null}
      </div>
    </ThreadDetailsSection>
  );
}

function SkillRow(props: {
  readonly skill: Pick<ThreadCapabilitySkill, "name" | "path" | "uses" | "requests">;
  readonly onOpen: (() => void) | null;
}) {
  const gt = useGT();
  const skill = props.skill;
  const state =
    skill.uses > 0 ? `${skill.uses}×` : gt("Requested", { $context: "skill usage state" });
  const detail =
    skill.uses > 0
      ? gt("Loaded {count, plural, one {once} other {# times}}", { count: skill.uses })
      : gt("Mentioned in the thread. The provider has not reported loading it.");
  return (
    <CapabilityRow
      icon={<BookOpenIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />}
      label={skill.name}
      state={state}
      onOpen={props.onOpen}
      tooltip={
        <>
          <span className="text-foreground">{detail}</span>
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

function McpRow(props: { readonly server: Pick<ThreadCapabilityMcpServer, "name" | "calls"> }) {
  const gt = useGT();
  return (
    <CapabilityRow
      icon={<PlugIcon aria-hidden className={THREAD_DETAILS_PANEL_ICON_CLASS} />}
      label={props.server.name}
      state={`${props.server.calls}×`}
      onOpen={null}
      tooltip={
        <span className="text-foreground">
          {gt("Called {count, plural, one {once} other {# times}} in this thread", {
            count: props.server.calls,
          })}
        </span>
      }
    />
  );
}

function CapabilityRow(props: {
  readonly icon: ReactNode;
  readonly label: string;
  readonly state: string;
  readonly onOpen: (() => void) | null;
  readonly tooltip: ReactNode;
}) {
  const content = (
    <>
      {props.icon}
      <span className="min-w-0 flex-1 truncate">{props.label}</span>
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
                aria-label={`${props.label}: ${props.state}`}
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
