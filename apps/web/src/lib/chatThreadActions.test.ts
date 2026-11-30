import { ProviderInstanceId, type ModelSelection } from "@t3tools/contracts";
import { describe, expect, it } from "vite-plus/test";
import {
  resolveNewThreadCarryModelSelection,
  resolveNewThreadModelSelectionOverride,
} from "./chatThreadActions";

const PROJECT_DEFAULT_SELECTION: ModelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "project-default",
};
const CARRIED_SELECTION: ModelSelection = {
  instanceId: ProviderInstanceId.make("codex"),
  model: "carried-model",
};

describe("chatThreadActions", () => {
  it("does not carry a non-explicit model from the destination draft back into itself", () => {
    expect(
      resolveNewThreadModelSelectionOverride({
        projectDefaultSelection: null,
        carrySelection: CARRIED_SELECTION,
        carrySourceDraftId: "draft-a",
        destinationDraftId: "draft-a",
      }),
    ).toBeNull();
  });

  it("keeps the project default above any carried selection", () => {
    expect(
      resolveNewThreadModelSelectionOverride({
        projectDefaultSelection: PROJECT_DEFAULT_SELECTION,
        carrySelection: CARRIED_SELECTION,
        carrySourceDraftId: "draft-a",
        destinationDraftId: "draft-b",
      }),
    ).toEqual(PROJECT_DEFAULT_SELECTION);
  });

  it("does not carry an arena candidate's model into the next task", () => {
    expect(
      resolveNewThreadCarryModelSelection({
        sourceIsArenaCandidate: true,
        composerSelection: null,
        threadSelection: CARRIED_SELECTION,
      }),
    ).toBeNull();
  });

  it("carries a normal thread's model into the next task", () => {
    expect(
      resolveNewThreadCarryModelSelection({
        sourceIsArenaCandidate: false,
        composerSelection: null,
        threadSelection: CARRIED_SELECTION,
      }),
    ).toEqual(CARRIED_SELECTION);
  });
});
