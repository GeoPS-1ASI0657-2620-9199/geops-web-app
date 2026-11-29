import { SavedBusinessRepository } from '../../../../engagement/domain/ports/saved-business.repository';
import { ReviewRepository } from '../../../../engagement/domain/ports/review.repository';
import { FollowRepository } from '../../../../engagement/domain/ports/follow.repository';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, convertToParamMap, provideRouter } from '@angular/router';
import { provideTranslateService } from '@ngx-translate/core';
import { Session } from '../../../../iam/domain/model/session';
import { SessionStorage } from '../../../../iam/domain/ports/session.storage';
import { ReservationRepository } from '../../../../reservation/domain/ports/reservation.repository';
import { ApiError, NETWORK_ERROR } from '../../../../shared/domain/api-error';
import { OfferDetail } from '../../../domain/model/offer-detail';
import { OfferRepository } from '../../../domain/ports/offer.repository';
import { OfferDetailPage } from './offer-detail.page';
import { of } from 'rxjs';
import { SavedOfferRepository } from '../../../../engagement/domain/ports/saved-offer.repository';
import { LocationProvider } from '../../../domain/ports/location.provider';
import { radiusPreferenceTestingProviders } from '../../../testing/radius-preference.testing';
import { LocationReading } from '../../../domain/model/location-reading';
import { LimaDistrict } from '../../../domain/model/lima-district';
import { nearbyOffer, pageOf } from '../../../testing/nearby-offer.testing';

const OFFER: OfferDetail = {
  offerId: 1052,
  title: '2x1 en almuerzos ejecutivos',
  conditions: 'VÃ¡lido de lunes a viernes de 12:00 a 15:00. Un cupÃ³n por mesa.',
  price: 15,
  validTo: '2099-10-15',
  category: 'GastronomÃ­a',
  address: 'Av. Larco 345, Miraflores',
  location: { latitude: -12.1211, longitude: -77.0297 },
  imageUrl: null,
  source: 'AFFILIATED',
  businessId: 84,
  businessName: 'Restaurante Don Pepe',
  verifiedSeal: true,
  available: true,
};

const SESSION_LIFETIME_MS = 60_000;
const sessionOf = (role: Session['role']): Session => ({
  accessToken: 't',
  expiresAt: Date.now() + SESSION_LIFETIME_MS,
  userId: 7,
  role,
  email: 'ana@correo.pe',
  consumerId: 2001,
});
const ACTIVE_RESERVATION = {
  reservationId: 15,
  code: 'K7P3XM9Q',
  consumerId: 4,
  offerId: 1052,
  businessId: 8,
  offerTitle: '2x1 en almuerzos ejecutivos',
  status: 'ACTIVE' as const,
  reservedAt: '2026-10-14T15:00:00Z',
  expiresAt: '2026-10-15T04:59:59Z',
  redeemedAt: null,
};
const PLACED = { reservationId: 15, code: 'K7P3XM9Q', expiresAt: '2026-10-15T04:59:59Z', isNew: true };

class MemorySessionStorage extends SessionStorage {
  constructor(private readonly stored: Session | null) {
    super();
  }
  override read(): Session | null {
    return this.stored;
  }
  override write(): void {}
  override clear(): void {}
}

describe('OfferDetailPage', () => {
  let fixture: ComponentFixture<OfferDetailPage>;
  let offers: jasmine.SpyObj<OfferRepository>;
  let reservations: jasmine.SpyObj<ReservationRepository>;
  let savedOffers: jasmine.SpyObj<SavedOfferRepository>;
  let session: Session | null;
  let reading: LocationReading;
  let district: LimaDistrict | null;

  const render = async (id = '1052') => {
    await TestBed.configureTestingModule({
      imports: [OfferDetailPage],
      providers: [
        ...radiusPreferenceTestingProviders(null, district),
        provideRouter([]),
        { provide: SavedBusinessRepository, useValue: { findMine: () => Promise.resolve([]), save: () => Promise.resolve(), remove: () => Promise.resolve() } },
        { provide: ReviewRepository, useValue: { findByBusiness: () => Promise.resolve([]), create: () => Promise.resolve({}), reply: () => Promise.resolve() } },
        { provide: FollowRepository, useValue: { findMine: () => Promise.resolve([]), follow: () => Promise.resolve({}), unfollow: () => Promise.resolve() } },
        provideTranslateService(),
        { provide: OfferRepository, useValue: offers },
        { provide: ReservationRepository, useValue: reservations },
        { provide: SessionStorage, useValue: new MemorySessionStorage(session) },
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: convertToParamMap({ id }) }, paramMap: of(convertToParamMap({ id })) } },
        { provide: SavedOfferRepository, useValue: savedOffers },
        { provide: LocationProvider, useValue: { locate: () => Promise.resolve(reading) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(OfferDetailPage);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  };
  const distanceText = () =>
    (fixture.nativeElement as HTMLElement).querySelector('[data-testid="distance"]')?.textContent?.trim() ?? null;
  const directionsHref = () =>
    [...(fixture.nativeElement as HTMLElement).querySelectorAll<HTMLAnchorElement>('a[target="_blank"]')]
      .map((a) => a.getAttribute('href'))
      .find((href) => href?.includes('google.com/maps')) ?? '';

  const reserveButton = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('button.reserve');
  const clickReserve = async () => {
    reserveButton()!.click();
    await fixture.whenStable();
    fixture.detectChanges();
    return (fixture.nativeElement as HTMLElement).textContent ?? '';
  };

  beforeEach(() => {
    offers = jasmine.createSpyObj<OfferRepository>('OfferRepository', ['findNearby', 'findById', 'findPublicSourcesNearby', 'categories']);
    offers.findPublicSourcesNearby.and.resolveTo([]);
    offers.categories.and.resolveTo([]);
    reading = { status: 'DENIED' };
    district = null;
    savedOffers = jasmine.createSpyObj<SavedOfferRepository>('SavedOfferRepository', ['findMine', 'save', 'remove']);
    reservations = jasmine.createSpyObj<ReservationRepository>('ReservationRepository', [
      'reserve',
      'findById',
      'findMine',
    ]);
    reservations.findMine.and.resolveTo([]);
    session = sessionOf('CONSUMER');
  });

  it('shows price, validity, conditions and the business with its seal (CA-04.1)', async () => {
    offers.findById.and.resolveTo(OFFER);

    const text = await render();

    expect(offers.findById).toHaveBeenCalledWith(1052, { trackClick: true });
    expect(text).toContain('2x1 en almuerzos ejecutivos');
    expect(text).toContain('15.00');
    expect(text).toContain('Un cupÃ³n por mesa.');
    expect(text).toContain('Restaurante Don Pepe');
    expect(text).toContain('Verificado');
  });

  it('shows the regular price struck through next to the price', async () => {
    offers.findById.and.resolveTo({ ...OFFER, regularPrice: 30 });

    await render();

    const regular = (fixture.nativeElement as HTMLElement).querySelector('s[data-testid="regular-price"]');
    expect(regular?.textContent).toContain('30.00');
  });

  it('shows no struck-through price when the offer has no regular price', async () => {
    offers.findById.and.resolveTo(OFFER);

    await render();

    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="regular-price"]')).toBeNull();
  });

  it('marks an expired offer as not available (CA-04.2)', async () => {
    offers.findById.and.resolveTo({ ...OFFER, validTo: '2026-10-01', available: false });

    const text = await render();

    expect(text).toContain('offerDetailPage.unavailable.title');
    expect(text).toContain('Vencida');
  });

  it('measures the distance on a direct visit from the place the search starts and routes from there', async () => {
    reading = { status: 'GRANTED', point: { latitude: -12.12, longitude: -77.0297 }, accuracyMeters: 12 };
    offers.findNearby.and.resolveTo(pageOf([]));
    offers.findById.and.resolveTo(OFFER);

    await render();

    // 0.0011 degrees of latitude, about 122 m: 2 minutes at 80 m per minute.
    expect(distanceText()).toBe('offerDetailPage.distanceValue');
    expect((fixture.componentInstance as unknown as { distance(): { meters: number; minutes: number } }).distance()).toEqual(
      jasmine.objectContaining({ meters: 122, minutes: 2 }),
    );
    expect(directionsHref()).toContain('origin=-12.12%2C-77.0297&destination=-12.1211%2C-77.0297');
  });

  it('uses the distance of the search results when the offer is among them', async () => {
    reading = { status: 'GRANTED', point: { latitude: -12.12, longitude: -77.03 }, accuracyMeters: 12 };
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer({ offerId: 1052, distanceMeters: 350, walkMinutes: 5 })]));
    offers.findById.and.resolveTo(OFFER);

    await render();

    expect((fixture.componentInstance as unknown as { distance(): { meters: number; minutes: number } }).distance()).toEqual(
      jasmine.objectContaining({ meters: 350, minutes: 5 }),
    );
  });

  it('measures from the district picked earlier in the tab and says "Aquí mismo" below 20 m', async () => {
    district = { name: 'Miraflores', center: { latitude: -12.1211, longitude: -77.0297 } };
    offers.findNearby.and.resolveTo(pageOf([]));
    offers.findById.and.resolveTo(OFFER);

    await render();

    expect(distanceText()).toBe('offerDetailPage.distanceHere');
  });

  it('shows no distance and routes without origin when there is no place to measure from', async () => {
    offers.findById.and.resolveTo(OFFER);

    await render();

    expect(distanceText()).toBeNull();
    expect(directionsHref()).not.toContain('origin=');
    expect(directionsHref()).toContain('destination=-12.1211%2C-77.0297');
  });

  it('says the offer does not exist on OFFER_NOT_FOUND', async () => {
    offers.findById.and.rejectWith(new ApiError('OFFER_NOT_FOUND', 'La oferta 9999 no existe.'));

    expect(await render('9999')).toContain('offerDetailPage.notFound.title');
    expect((fixture.nativeElement as HTMLElement).querySelector('h1')?.textContent).toContain('offerDetailPage.notFound.title');
  });

  it('offers a retry when Catalog cannot be reached', async () => {
    offers.findById.and.rejectWith(new ApiError(NETWORK_ERROR, 'No se pudo conectar con el servidor.'));

    expect(await render()).toContain('offerDetailPage.error.retry');
  });

  it('does not call Catalog with an invalid id', async () => {
    expect(await render('abc')).toContain('offerDetailPage.notFound.title');
    expect(offers.findById).not.toHaveBeenCalled();
  });

  describe('reserve (US40)', () => {
    let navigate: jasmine.Spy;

    const renderAvailable = async () => {
      offers.findById.and.resolveTo(OFFER);
      const text = await render();
      navigate = spyOn(TestBed.inject(Router), 'navigate').and.resolveTo(true);
      return text;
    };

    it('lets a consumer reserve and opens the new reservation', async () => {
      reservations.reserve.and.resolveTo(PLACED);
      await renderAvailable();

      expect(reserveButton()!.disabled).toBeFalse();
      await clickReserve();

      expect(reservations.reserve).toHaveBeenCalledWith(1052);
      expect(navigate).toHaveBeenCalledWith(['/reservations', 15], { queryParams: { placed: 'new' } });
    });

    it('opens the reservation the consumer already had when the service answers 200', async () => {
      reservations.reserve.and.resolveTo({ ...PLACED, isNew: false });
      await renderAvailable();

      await clickReserve();

      expect(navigate).toHaveBeenCalledWith(['/reservations', 15], { queryParams: { placed: 'existing' } });
    });

    it('disables the button and links to the reservation when the consumer already has it active', async () => {
      offers.findById.and.resolveTo(OFFER);
      reservations.findMine.and.resolveTo([{ ...ACTIVE_RESERVATION, offerId: 1052, reservationId: 77 }]);

      const text = await render();

      expect(reserveButton()!.disabled).toBeTrue();
      expect(text).toContain('offerDetailPage.alreadyReserved');
      const link = (fixture.nativeElement as HTMLElement).querySelector<HTMLAnchorElement>('a.full');
      expect(link!.getAttribute('href')).toBe('/reservations/77');
    });

    it('keeps the button enabled when the active reservations are of other offers', async () => {
      offers.findById.and.resolveTo(OFFER);
      reservations.findMine.and.resolveTo([{ ...ACTIVE_RESERVATION, offerId: 9999 }]);

      await render();

      expect(reserveButton()!.disabled).toBeFalse();
    });

    it('explains that the offer can no longer be reserved on OFFER_NOT_AVAILABLE', async () => {
      reservations.reserve.and.rejectWith(new ApiError('OFFER_NOT_AVAILABLE', 'Offer 1052 is no longer valid'));
      await renderAvailable();

      const text = await clickReserve();

      expect(text).toContain('offerDetailPage.reserveError.OFFER_NOT_AVAILABLE.title');
      expect(navigate).not.toHaveBeenCalled();
      expect(reserveButton()!.disabled).toBeFalse();
    });

    it('tells the consumer they already redeemed the offer on OFFER_ALREADY_REDEEMED', async () => {
      reservations.reserve.and.rejectWith(new ApiError('OFFER_ALREADY_REDEEMED', 'Consumer 2001 already redeemed offer 1052'));
      await renderAvailable();

      const text = await clickReserve();

      expect(text).toContain('offerDetailPage.reserveError.OFFER_ALREADY_REDEEMED.title');
      expect(navigate).not.toHaveBeenCalled();
    });

    it('tells the consumer they already reported the offer on OFFER_ALREADY_REPORTED', async () => {
      reservations.reserve.and.rejectWith(new ApiError('OFFER_ALREADY_REPORTED', 'Consumer 2001 already reported offer 1052'));
      await renderAvailable();

      const text = await clickReserve();

      expect(text).toContain('offerDetailPage.reserveError.OFFER_ALREADY_REPORTED.title');
    });

    it('shows the message of the service for an answer it has no text for', async () => {
      reservations.reserve.and.rejectWith(new ApiError('INTERNAL_ERROR', 'The operation could not be completed'));
      await renderAvailable();

      const text = await clickReserve();

      expect(text).toContain('offerDetailPage.reserveError.DEFAULT.title');
      expect(text).toContain('The operation could not be completed');
    });

    it('sends a visitor to log in and come back to the offer', async () => {
      session = null;
      await renderAvailable();

      await clickReserve();

      expect(reservations.reserve).not.toHaveBeenCalled();
      expect(navigate).toHaveBeenCalledWith(['/login'], { queryParams: { returnUrl: '/offers/1052' } });
    });

    it('does not offer the reservation to a business owner', async () => {
      session = sessionOf('BUSINESS_OWNER');
      await renderAvailable();

      expect(reserveButton()).toBeNull();
    });

    it('offers no reservation nor favorite for an offer of a public source, and says why', async () => {
      const publicOffer: OfferDetail = { ...OFFER, source: 'PUBLIC_SOURCE', businessId: null, businessName: 'Municipalidad de Miraflores', verifiedSeal: false, price: 0 };
      offers.findById.and.resolveTo(publicOffer);
      const element = await render();
      const host = fixture.nativeElement as HTMLElement;

      expect(reserveButton()).toBeNull();
      expect(host.querySelector('[data-testid="public-source-notice"]')).not.toBeNull();
      expect(host.textContent).not.toContain('offerDetailPage.save');
      expect(host.querySelector('[data-testid="free"]')?.textContent?.trim()).toBe('offerDetailPage.free');
      void element;
    });

    it('keeps the button disabled for an offer that is not available', async () => {
      offers.findById.and.resolveTo({ ...OFFER, available: false });
      await render();

      expect(reserveButton()!.disabled).toBeTrue();
    });
  });
});
