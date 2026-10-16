import { Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { MenuBarComponent } from "./shell/menu-bar.component";
import { StatusBarComponent } from "./shell/status-bar.component";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [RouterOutlet, MenuBarComponent, StatusBarComponent],
  template: `
    <div class="app-shell">
      <app-menu-bar></app-menu-bar>
      <router-outlet></router-outlet>
      <app-status-bar></app-status-bar>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100vh;
      }
      .app-shell {
        display: flex;
        flex-direction: column;
        height: 100vh;
      }
    `,
  ],
})
export class AppComponent {}