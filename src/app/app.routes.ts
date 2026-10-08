import { Routes } from "@angular/router";
import { UnsavedChangesGuard } from "./core/guards/unsaved-changes.guard";
import { BpmnModelerPageComponent } from "./modeler/bpmn-modeler-page.component";

export const routes: Routes = [
  {
    path: "",
    pathMatch: "full",
    redirectTo: "modeler",
  },
  {
    path: "modeler",
    component: BpmnModelerPageComponent,
    canDeactivate: [UnsavedChangesGuard],
  },
  { path: "**", redirectTo: "modeler" },
];