import {
  Component,
  Input,
  Output,
  EventEmitter,
} from "@angular/core";
import { CommonModule } from "@angular/common";
import { CodePanelComponent } from "../code-panel/code-panel.component";
import type { CodeIssue } from "../code-import";

/**
 * Thin wrapper around {@link CodePanelComponent} for BPMN / DMN XML documents.
 *
 * The page owns the value, baseline, issues and modified state; this panel only
 * presents the editor and forwards toolbar actions. Keep it thin - all logic
 * lives in the page and the shared code-panel.
 */
@Component({
  selector: "app-xml-panel",
  standalone: true,
  imports: [CommonModule, CodePanelComponent],
  template: `
    <app-code-panel
      [title]="title"
      [kind]="kind"
      [language]="'xml'"
      [value]="value"
      [issues]="issues"
      [modified]="modified"
      [statusText]="statusText"
      (close)="close.emit()"
      (apply)="apply.emit()"
      (revert)="revert.emit()"
      (format)="format.emit()"
      (copy)="copy.emit()"
      (download)="download.emit()"
      (importFiles)="importFiles.emit($event)"
      (valueChange)="valueChange.emit($event)"
    ></app-code-panel>
  `,
})
export class XmlPanelComponent {
  @Input() title = "BPMN 2.0 XML";
  @Input() kind: "bpmn" | "dmn" = "bpmn";
  @Input() value = "";
  @Input() issues: CodeIssue[] = [];
  @Input() modified = false;
  @Input() statusText = "Valid";

  @Output() close = new EventEmitter<void>();
  @Output() apply = new EventEmitter<void>();
  @Output() revert = new EventEmitter<void>();
  @Output() format = new EventEmitter<void>();
  @Output() copy = new EventEmitter<void>();
  @Output() download = new EventEmitter<void>();
  @Output() importFiles = new EventEmitter<FileList>();
  @Output() valueChange = new EventEmitter<string>();
}
