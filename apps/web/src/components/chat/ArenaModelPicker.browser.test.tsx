import {
  DEFAULT_CLIENT_SETTINGS,
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ModelSelection,
} from "@t3tools/contracts";
import { useState } from "react";
import { expect, it } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import "~/index.css";

import { render } from "../../../test/render";
import { __setClientSettingsForTests } from "../../hooks/useSettings";
import { deriveProviderInstanceEntries } from "../../providerInstances";
import { ArenaModelPicker } from "./ArenaModelPicker";

const entries = deriveProviderInstanceEntries([
  {
    instanceId: ProviderInstanceId.make("codex"),
    driver: ProviderDriverKind.make("codex"),
    displayName: "Codex",
    enabled: true,
    installed: true,
    version: null,
    status: "ready" as const,
    auth: { status: "authenticated" as const },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [{ slug: "gpt-5.4", name: "GPT-5.4", isCustom: false, capabilities: {} }],
    slashCommands: [],
    skills: [],
  },
  {
    instanceId: ProviderInstanceId.make("claude"),
    driver: ProviderDriverKind.make("claudeAgent"),
    displayName: "Claude",
    enabled: true,
    installed: true,
    version: null,
    status: "ready" as const,
    auth: { status: "authenticated" as const },
    checkedAt: "2026-01-01T00:00:00.000Z",
    models: [{ slug: "opus-4-6", name: "Claude Opus 4.6", isCustom: false, capabilities: {} }],
    slashCommands: [],
    skills: [],
  },
]);

const options = new Map(entries.map((entry) => [entry.instanceId, entry.models]));

it("opens a flat cross-provider multi-select list and toggles arena mode without shift", async () => {
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);

  function Harness() {
    const [open, setOpen] = useState(false);
    const [single, setSingle] = useState<ModelSelection>({
      instanceId: entries[0]!.instanceId,
      model: "gpt-5.4",
    });
    const [multiple, setMultiple] = useState<ReadonlyArray<ModelSelection> | null>(null);
    const hideSingle = open || (multiple !== null && multiple.length >= 2);
    return (
      <div>
        <ArenaModelPicker
          environmentId={EnvironmentId.make("local")}
          open={open}
          onOpenChange={setOpen}
          instanceEntries={entries}
          modelOptionsByInstance={options}
          selectedModelSelection={single}
          multipleModelSelections={multiple}
          onMultipleModelSelectionsChange={setMultiple}
          onProviderModelSelect={(instanceId, model) => setSingle({ instanceId, model })}
        />
        {hideSingle ? null : <button type="button">Single Model A</button>}
      </div>
    );
  }

  await using screen = await render(<Harness />);
  await expect.element(screen.getByRole("button", { name: "Single Model A" })).toBeVisible();

  const trigger = screen.getByRole("button", { name: "Arena mode" });
  expect(trigger.element().getAttribute("data-arena-active")).toBe("false");
  await trigger.click();

  // Opening hides single model picker A and lists both providers' models flat together.
  await expect
    .element(screen.getByRole("button", { name: "Single Model A" }))
    .not.toBeInTheDocument();
  const gptCheckbox = page.getByRole("checkbox", { name: /GPT-5\.4/ });
  const claudeCheckbox = page.getByRole("checkbox", { name: /Claude Opus 4\.6/ });
  await expect.element(gptCheckbox).toHaveAttribute("aria-checked", "true");
  await expect.element(claudeCheckbox).toHaveAttribute("aria-checked", "false");

  // Single click checks Claude Opus across providers without Shift.
  await claudeCheckbox.click();
  await expect.element(claudeCheckbox).toHaveAttribute("aria-checked", "true");

  // Confirming closes the popover, highlights the Arena trigger, and keeps A hidden.
  await page.getByRole("button", { name: "Done" }).click();
  await expect
    .element(screen.getByRole("button", { name: "Single Model A" }))
    .not.toBeInTheDocument();
  const activeTrigger = screen.getByRole("button", { name: /Arena mode \(2 models\)/ });
  expect(activeTrigger.element().getAttribute("data-arena-active")).toBe("true");

  // Reopening and clicking Exit arena restores single model A.
  await activeTrigger.click();
  await page.getByRole("button", { name: "Exit arena" }).click();
  await expect.element(screen.getByRole("button", { name: "Single Model A" })).toBeVisible();
  expect(
    screen.getByRole("button", { name: "Arena mode" }).element().getAttribute("data-arena-active"),
  ).toBe("false");
  await userEvent.keyboard("{Escape}");
});
