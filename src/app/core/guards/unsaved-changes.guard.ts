import { Injectable, inject } from "@angular/core";
import { CanDeactivate } from "@angular/router";
import { WorkflowSessionService } from "../../services/workflow-session.service";

/**
 * Warns before leaving the editor with unsaved changes, matching the confirm
 * behaviour of a desktop modeler when a file has been modified.
 */
@Injectable({ providedIn: "root" })
export class UnsavedChangesGuard implements CanDeactivate<unknown> {
  private readonly session = inject(WorkflowSessionService);

  canDeactivate(): boolean {
    if (!this.session.dirty()) return true;
    return window.confirm(
      "This diagram has unsaved changes. Leave the editor without saving?",
    );
  }
}
