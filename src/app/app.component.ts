import { Component } from "@angular/core";
import { RouterOutlet } from "@angular/router";
import { MenuBarComponent } from "./shell/menu-bar.component";

@Component({
  selector: "app-root",
  standalone: true,
  imports: [RouterOutlet, MenuBarComponent],
  template: `
    <div class="app-shell">
      <app-menu-bar></app-menu-bar>
      <router-outlet></router-outlet>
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