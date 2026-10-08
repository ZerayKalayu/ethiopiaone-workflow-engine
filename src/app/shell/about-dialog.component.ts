import { Component, Inject } from "@angular/core";
import { MatButtonModule } from "@angular/material/button";
import { MatDialogModule, MAT_DIALOG_DATA } from "@angular/material/dialog";
import { MatIconModule } from "@angular/material/icon";

/**
 * Camunda-Modeler-style About box for Malam Workflow Modeler. Carries the
 * product tagline that used to live on the welcome page, plus the current
 * stack overview.
 */
@Component({
  selector: "app-about-dialog",
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="about">
      <mat-icon class="about__logo">account_tree</mat-icon>
      <h1 mat-dialog-title>Malam Workflow Modeler</h1>
      <div mat-dialog-content>
        <p class="about__tagline">
          Model BPMN workflows — open or create a <code>.bpmn</code> file, edit it on the
          canvas, then deploy it to the EthiopiaOne workflow engine — just like a desktop
          modeler.
        </p>
        <div class="about__grid">
          <div>
            <span class="about__label">Engine</span>
            <span>bpmn-js 17 · Angular 17</span>
          </div>
          <div>
            <span class="about__label">Backend</span>
            <span>EthiopiaOne Integration Service :8084</span>
          </div>
          <div>
            <span class="about__label">Citizen UI</span>
            <span>ServiceFlow :4200</span>
          </div>
        </div>
      </div>
      <div mat-dialog-actions align="end">
        <button mat-stroked-button [mat-dialog-close]="true">Close</button>
      </div>
    </div>
  `,
  styles: [
    `
      .about {
        text-align: center;
        padding: 8px 8px 0;
      }
      .about__logo {
        font-size: 44px;
        height: 44px;
        width: 44px;
        color: #ffb74d;
      }
      h1 {
        margin: 4px 0 8px;
        font-weight: 600;
      }
      .about__tagline {
        color: #55606e;
        line-height: 1.5;
        margin: 0 0 16px;
      }
      .about__tagline code {
        background: #eef1f6;
        padding: 1px 5px;
        border-radius: 4px;
        font-size: 0.92em;
      }
      .about__grid {
        display: grid;
        grid-template-columns: 1fr;
        gap: 8px;
        text-align: left;
      }
      .about__grid > div {
        display: flex;
        justify-content: space-between;
        gap: 16px;
        font-size: 13px;
        padding: 8px 10px;
        background: #f6f7f9;
        border-radius: 6px;
      }
      .about__label {
        font-weight: 600;
        color: #1f2937;
      }
    `,
  ],
})
export class AboutDialogComponent {
  constructor(@Inject(MAT_DIALOG_DATA) public data: unknown) {}
}