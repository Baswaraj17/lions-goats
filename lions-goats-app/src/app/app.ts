import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink, RouterOutlet } from '@angular/router';
import { ApiService } from './api.service';
import { ConfirmDialogComponent } from './confirm-dialog.component';
import { GameService } from './game.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, RouterLink, ConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:keydown)': 'onKey($event)', '(window:beforeunload)': 'onUnload($event)' },
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  protected readonly api = inject(ApiService);
  private readonly game = inject(GameService);
  private readonly router = inject(Router);

  protected async logout(): Promise<void> {
    if (!(await this.game.confirmLeave())) return;
    this.api.logout();
    void this.router.navigateByUrl('/login');
  }

  /** Closing or refreshing the tab mid-game: the browser shows its own warning. */
  protected onUnload(e: BeforeUnloadEvent): void {
    if (this.game.inProgress()) {
      e.preventDefault();
      e.returnValue = '';
    }
  }

  protected onKey(e: KeyboardEvent): void {
    if ((e.target as HTMLElement | null)?.tagName === 'INPUT') return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && this.router.url.startsWith('/play')) {
      e.preventDefault();
      this.game.undo();
    }
  }
}
