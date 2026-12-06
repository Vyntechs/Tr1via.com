import { describe, it, expect } from "vitest";
import { manualSaveErrorCopy } from "@/lib/host/manualSaveMessages";

describe("manualSaveErrorCopy", () => {
  it("returns the exact plain copy for each code", () => {
    expect(manualSaveErrorCopy("game_started")).toBe("The game already started, so these questions weren't saved.");
    expect(manualSaveErrorCopy("build_running")).toBe("Questions are still being written for this category. Wait for it to finish, then try again.");
    expect(manualSaveErrorCopy("not_editable")).toBe("This category is already locked. Go back to setup to change it.");
    expect(manualSaveErrorCopy("save_failed")).toBe("We couldn't save your questions. Nothing was changed. Try again.");
  });
});
