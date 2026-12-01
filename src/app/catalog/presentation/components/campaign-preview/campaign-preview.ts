import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { DatePipe, DecimalPipe } from '@angular/common';
import { TranslateModule } from '@ngx-translate/core';
import { GeoOfferCard } from '../../../../shared/ui/geo-offer-card/geo-offer-card';
import { CampaignZone } from '../../../domain/model/campaign';
import { validityLabel } from '../../validity-label';

export interface PreviewOffer {
  readonly title: string;
  readonly category: string;
  readonly price: number;
  readonly regularPrice: number | null;
  readonly validTo: string;
  readonly imageUrl: string | null;
}

export interface CampaignPreviewData {
  readonly name: string;
  readonly start: string;
  readonly end: string;
  readonly address: string;
  readonly zone: CampaignZone | null;
  readonly offers: readonly PreviewOffer[];
}

/** The campaign as it will be published and its offers as consumers will see them (QAS13). */
@Component({
  selector: 'app-campaign-preview',
  standalone: true,
  imports: [DatePipe, DecimalPipe, TranslateModule, GeoOfferCard],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl class="summary" data-testid="campaign-preview-summary">
      <div>
        <dt class="geo-meta">{{ 'createCampaign.preview.campaign' | translate }}</dt>
        <dd class="geo-body-strong">{{ campaign().name }}</dd>
      </div>
      <div>
        <dt class="geo-meta">{{ 'createCampaign.preview.period' | translate }}</dt>
        <dd class="geo-tabular">{{ campaign().start | date: dateFormat }} – {{ campaign().end | date: dateFormat }}</dd>
      </div>
      <div>
        <dt class="geo-meta">{{ 'createCampaign.preview.store' | translate }}</dt>
        <dd>{{ campaign().address }}</dd>
      </div>
      <div>
        <dt class="geo-meta">{{ 'createCampaign.preview.zone' | translate }}</dt>
        <dd data-testid="campaign-preview-zone">
          @if (campaign().zone; as zone) {
            @if (zone.type === 'RADIUS') {
              {{ 'createCampaign.preview.radius' | translate: { meters: (zone.radiusMeters | number: '1.0-0') } }}
            } @else {
              {{ 'createCampaign.preview.district' | translate: { district: zone.district } }}
            }
          }
        </dd>
      </div>
    </dl>

    <h3 class="geo-section-title cards-title">{{ 'createCampaign.preview.cards' | translate }}</h3>
    <div class="cards">
      @for (offer of campaign().offers; track $index) {
        <geo-offer-card
          data-testid="campaign-preview-card"
          kind="standard"
          [title]="offer.title"
          [merchant]="businessName() ?? ''"
          [category]="offer.category"
          [imageUrl]="offer.imageUrl"
          [price]="offer.price"
          [regularPrice]="offer.regularPrice"
          [validity]="validity(offer)" />
      }
    </div>
  `,
  styles: [
    `
      :host { display: flex; flex-direction: column; gap: var(--space-md); }
      .summary { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-md) var(--space-lg); margin: 0; }
      .summary dd { margin: 2px 0 0; }
      .cards-title { margin: var(--space-sm) 0 0; }
      .cards { display: grid; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); gap: var(--space-lg); }
      @media (max-width: 640px) {
        .summary { grid-template-columns: 1fr; }
      }
    `,
  ],
})
export class CampaignPreview {
  protected readonly dateFormat = 'dd/MM/yyyy';

  readonly campaign = input.required<CampaignPreviewData>();
  readonly businessName = input<string | null>(null);

  protected validity(offer: PreviewOffer): string {
    return validityLabel(offer.validTo);
  }
}
