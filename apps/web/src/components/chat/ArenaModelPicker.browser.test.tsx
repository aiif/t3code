import {
  DEFAULT_CLIENT_SETTINGS,
  EnvironmentId,
  ProviderDriverKind,
  ProviderInstanceId,
  type ModelSelection,
} from "@t3tools/contracts";
import { createModelCapabilities } from "@t3tools/shared/model";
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
    models: [
      {
        slug: "gpt-5.4",
        name: "GPT-5.4",
        isCustom: false,
        capabilities: createModelCapabilities({
          optionDescriptors: [
            {
              id: "effort",
              label: "Effort",
              type: "select",
              role: "reasoning",
              currentValue: "medium",
              options: [
                { id: "low", label: "Low" },
                { id: "medium", label: "Medium", isDefault: true },
                { id: "high", label: "High" },
              ],
            },
          ],
        }),
      },
    ],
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
    models: [
      {
        slug: "opus-4-6",
        name: "Claude Opus 4.6",
        isCustom: false,
        capabilities: createModelCapabilities({
          optionDescriptors: [
            {
              id: "effort",
              label: "Effort",
              type: "select",
              role: "reasoning",
              currentValue: "medium",
              options: [
                { id: "medium", label: "Medium", isDefault: true },
                { id: "max", label: "Max" },
              ],
            },
          ],
        }),
      },
    ],
    slashCommands: [],
    skills: [],
  },
]);

const options = new Map(entries.map((entry) => [entry.instanceId, entry.models]));

it("opens a centered dialog with flat cross-provider models and per-model reasoning effort", async () => {
  __setClientSettingsForTests(DEFAULT_CLIENT_SETTINGS);
  let latestMultiple: ReadonlyArray<ModelSelection> | null = null;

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
          onMultipleModelSelectionsChange={(next) => {
            latestMultiple = next;
            setMultiple(next);
          }}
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

  // Dialog opens centered with both providers flat together and hides A.
  await expect.element(page.getByRole("dialog")).toBeVisible();
  await expect
    .element(screen.getByRole("button", { name: "Single Model A" }))
    .not.toBeInTheDocument();

  const gptCheckbox = page.getByRole("checkbox", { name: /GPT-5\.4/ });
  const claudeCheckbox = page.getByRole("checkbox", { name: /Claude Opus 4\.6/ });
  await expect.element(gptCheckbox).toHaveAttribute("aria-checked", "true");
  await expect.element(claudeCheckbox).toHaveAttribute("aria-checked", "false");

  // Checking Claude Opus checks it without Shift and focuses its reasoning effort levels.
  await claudeCheckbox.click();
  await expect.element(claudeCheckbox).toHaveAttribute("aria-checked", "true");
  await page.getByRole("radio", { name: "Max" }).click();

  // Switch focus back to GPT-5.4 via its candidate pill and set its effort to High.
  await page
    .getByRole("button", { name: /GPT-5\.4/ })
    .first()
    .click();
  await page.getByRole("radio", { name: "High" }).click();

  await page.getByRole("button", { name: "Done" }).click();
  await expect.element(page.getByRole("dialog")).not.toBeInTheDocument();
  await expect
    .element(screen.getByRole("button", { name: "Single Model A" }))
    .not.toBeInTheDocument();
  expect(latestMultiple).toEqual([
    {
      instanceId: entries[0]!.instanceId,
      model: "gpt-5.4",
      options: [{ id: "effort", value: "high" }],
    },
    {
      instanceId: entries[1]!.instanceId,
      model: "opus-4-6",
      options: [{ id: "effort", value: "max" }],
    },
  ]);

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
