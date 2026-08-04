import { Injectable, computed, signal } from "@angular/core";
import { WorkflowDefinition } from "../models/workflow.model";
import { buildDefaultBpmnXml } from "../modeler/default-bpmn-template";

const STORAGE_KEY = "ethiopiaone.workflow-engine.definitions";

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

function loadFromStorage(): WorkflowDefinition[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    return JSON.parse(raw) as WorkflowDefinition[];
  } catch {
    return [];
  }
}

@Injectable({ providedIn: "root" })
export class WorkflowEngineService {
  private readonly _definitions = signal<WorkflowDefinition[]>(loadFromStorage());

  readonly definitions = this._definitions.asReadonly();

  readonly deployedCount = computed(
    () => this._definitions().filter((d) => d.deployed).length,
  );

  private persist(): void {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(this._definitions()));
  }

  getById(id: string): WorkflowDefinition | undefined {
    return this._definitions().find((d) => d.id === id);
  }

  /** Creates a brand new, undeployed process definition with a starter diagram. */
  createNew(name = "Untitled Process"): WorkflowDefinition {
    const processId = `Process_${nextId("p")}`;
    const now = new Date().toISOString();
    const def: WorkflowDefinition = {
      id: nextId("wf"),
      processId,
      name,
      description: "",
      xml: buildDefaultBpmnXml(processId, name),
      version: 1,
      createdAt: now,
      updatedAt: now,
      deployed: false,
    };
    this._definitions.update((list) => [def, ...list]);
    this.persist();
    return def;
  }

  /** Imports an externally supplied .bpmn file as a new, undeployed definition. */
  importXml(name: string, xml: string, processId: string): WorkflowDefinition {
    const now = new Date().toISOString();
    const def: WorkflowDefinition = {
      id: nextId("wf"),
      processId,
      name,
      description: "",
      xml,
      version: 1,
      createdAt: now,
      updatedAt: now,
      deployed: false,
    };
    this._definitions.update((list) => [def, ...list]);
    this.persist();
    return def;
  }

  updateXml(id: string, xml: string): void {
    this._definitions.update((list) =>
      list.map((d) => (d.id === id ? { ...d, xml, updatedAt: new Date().toISOString() } : d)),
    );
    this.persist();
  }

  rename(id: string, name: string): void {
    this._definitions.update((list) =>
      list.map((d) => (d.id === id ? { ...d, name, updatedAt: new Date().toISOString() } : d)),
    );
    this.persist();
  }

  /** Marks a definition as deployed and bumps its version, like clicking "Deploy" in Camunda Modeler. */
  deploy(id: string): void {
    this._definitions.update((list) =>
      list.map((d) =>
        d.id === id
          ? { ...d, deployed: true, version: d.version + 1, updatedAt: new Date().toISOString() }
          : d,
      ),
    );
    this.persist();
  }

  remove(id: string): void {
    this._definitions.update((list) => list.filter((d) => d.id !== id));
    this.persist();
  }

  duplicate(id: string): WorkflowDefinition | undefined {
    const source = this.getById(id);
    if (!source) return undefined;
    const now = new Date().toISOString();
    const copy: WorkflowDefinition = {
      ...source,
      id: nextId("wf"),
      name: `${source.name} (copy)`,
      deployed: false,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    this._definitions.update((list) => [copy, ...list]);
    this.persist();
    return copy;
  }
}
