import { Injectable, signal } from '@angular/core';

interface ConfirmDialog { title: string; message: string; resolve: (answer: boolean) => void; }

/** Shows a Yes / No pop-up and resolves with the player's choice. */
@Injectable({ providedIn: 'root' })
export class ConfirmService {
  readonly dialog = signal<ConfirmDialog | null>(null);

  ask(message: string, title = 'Are you sure?'): Promise<boolean> {
    this.dialog()?.resolve(false); // never stack two dialogs
    return new Promise((resolve) => this.dialog.set({ title, message, resolve }));
  }

  answer(answer: boolean): void {
    const d = this.dialog();
    if (!d) return;
    this.dialog.set(null);
    d.resolve(answer);
  }
}
