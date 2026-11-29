import { ChangeDetectionStrategy, Component, input, linkedSignal, output } from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { MatButtonModule } from '@angular/material/button';
import { TranslateModule } from '@ngx-translate/core';
import { GeoLocationPicker } from '../../../../shared/ui/geo-location-picker/geo-location-picker';
import { GeoPoint } from '../../../../shared/domain/geo-point';
import { GrantedReading } from '../../../domain/model/location-reading';

/**
 * Map of an imprecise reading (QAS14): the point the browser gave with its margin drawn around it.
 * The consumer can tap the map or drag the marker to where they are, and search from that point.
 */
@Component({
  selector: 'app-confirm-point',
  standalone: true,
  imports: [DecimalPipe, MatButtonModule, TranslateModule, GeoLocationPicker],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <geo-location-picker
      [point]="chosen()"
      [radiusMeters]="reading().accuracyMeters"
      (pointSelected)="chosen.set($event)" />
    <p class="hint">{{ 'nearbyPage.imprecise.mapHint' | translate }}</p>
    <button mat-flat-button type="button" data-testid="confirm-point" (click)="confirmed.emit(chosen())">
      {{ 'nearbyPage.imprecise.confirm' | translate: { meters: (reading().accuracyMeters | number: '1.0-0') } }}
    </button>
  `,
  styles: [
    `:host { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
     geo-location-picker { height: 220px; }
     .hint { margin: 0; font: 400 12.5px/1.45 var(--font-brand); color: var(--text-dim); }
     button { align-self: flex-start; }`,
  ],
})
export class ConfirmPoint {
  readonly reading = input.required<GrantedReading>();
  readonly confirmed = output<GeoPoint>();

  /** Starts on the point read by the browser and follows the marker when the consumer moves it. */
  protected readonly chosen = linkedSignal<GeoPoint>(() => this.reading().point);
}
