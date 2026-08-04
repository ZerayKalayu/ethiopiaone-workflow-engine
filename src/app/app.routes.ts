import { Routes } from "@angular/router";
import { WorkflowDashboardComponent } from "./dashboard/workflow-dashboard.component";
import { BpmnModelerPageComponent } from "./modeler/bpmn-modeler-page.component";

export const routes: Routes = [
  { path: "", component: WorkflowDashboardComponent },
  { path: "modeler/:id", component: BpmnModelerPageComponent },
  { path: "**", redirectTo: "" },
];
