import { ChangeDetectionStrategy, Component, ElementRef, effect, inject, viewChild } from '@angular/core';
import { ConfirmService } from './confirm.service';

@Component({
  selector: 'app-confirm',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '(window:keydown.escape)': 'confirm.answer(false)' },
  template: `
    @if (confirm.dialog(); as d) {
      <div class="backdrop" (click)="confirm.answer(false)">
        <div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="dialog-title" (click)="$event.stopPropagation()">
          <h2 id="dialog-title">{{ d.title }}</h2>
          <p>{{ d.message }}</p>
          <div class="row">
            <button (click)="confirm.answer(true)">Yes</button>
            <button class="primary" #no (click)="confirm.answer(false)">No</button>
          </div>
        </div>
      </div>
    }
  `,
})
export class ConfirmDialogComponent {
  readonly confirm = inject(ConfirmService);
  private readonly noButton = viewChild<ElementRef<HTMLButtonElement>>('no');

  constructor() {
    // "No" is the highlighted, pre-selected answer
    effect(() => this.noButton()?.nativeElement.focus());
  }
}
