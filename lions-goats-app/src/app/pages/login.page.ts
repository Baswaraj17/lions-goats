import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router } from '@angular/router';
import { ApiService } from '../api.service';

@Component({
  selector: 'app-login',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="panel narrow">
      <h1>Welcome</h1>
      <p class="muted">Log in to save your results and join the leaderboard.</p>
      <div class="form">
        <input #un placeholder="Username" maxlength="20" autocomplete="username" />
        <input #pw type="password" placeholder="Password" autocomplete="current-password"
          (keydown.enter)="submit('login', un.value, pw.value)" />
        <div class="row">
          <button class="primary" [disabled]="api.busy()" (click)="submit('login', un.value, pw.value)">Log in</button>
          <button [disabled]="api.busy()" (click)="submit('register', un.value, pw.value)">Register</button>
        </div>
        <!-- <button [disabled]="api.busy()" (click)="submit('guest', '', '')">Play as guest</button>
        <button class="link" (click)="skip()">Continue without saving</button> -->
      </div>
      <p class="muted">Games you play while logged in are saved, move by move, to improve the computer opponent.</p>
      @if (api.error()) { <p class="error">{{ api.error() }}</p> }
      @if (api.offline()) { <p class="muted">Server offline: you can still play, but results won't be saved.</p> }
    </section>
  `,
})
export class LoginPage {
  protected readonly api = inject(ApiService);
  private readonly router = inject(Router);

  constructor() {
    if (this.api.user()) void this.router.navigateByUrl('/home');
  }

  protected async submit(kind: 'login' | 'register' | 'guest', userName: string, password: string): Promise<void> {
    if (kind === 'login') await this.api.login(userName, password);
    else if (kind === 'register') await this.api.register(userName, password);
    else await this.api.guest();
    if (this.api.user()) void this.router.navigateByUrl('/home');
  }

  protected skip(): void {
    this.api.skipped.set(true);
    void this.router.navigateByUrl('/home');
  }
}
