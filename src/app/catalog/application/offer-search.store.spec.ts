import { TestBed } from '@angular/core/testing';
import { ApiError, NETWORK_ERROR } from '../../shared/domain/api-error';
import { LocationReading } from '../domain/model/location-reading';
import { LocationProvider } from '../domain/ports/location.provider';
import { OfferRepository } from '../domain/ports/offer.repository';
import { RadiusPreferenceGateway } from '../domain/ports/radius-preference.gateway';
import { RadiusPreferenceStore } from '../domain/ports/radius-preference.store';
import { Session } from '../../iam/domain/model/session';
import { SessionStorage } from '../../iam/domain/ports/session.storage';
import { MemoryDistrictPreferenceStore, MemoryRadiusPreferenceStore } from '../testing/radius-preference.testing';
import { DistrictPreferenceStore } from '../domain/ports/district-preference.store';
import { LimaDistrict } from '../domain/model/lima-district';
import { publicSourceOffer } from '../testing/public-source-offer.testing';
import { OfferSearchStore } from './offer-search.store';
import { nearbyOffer, pageOf } from '../testing/nearby-offer.testing';

const JESUS_MARIA = { name: 'Jesús María', center: { latitude: -12.0782, longitude: -77.0464 } };
const POINT = { latitude: -12.12, longitude: -77.03 };

describe('OfferSearchStore', () => {
  let offers: jasmine.SpyObj<OfferRepository>;
  let store: OfferSearchStore;
  let saved: MemoryRadiusPreferenceStore;
  let profile: jasmine.SpyObj<RadiusPreferenceGateway>;
  let district: MemoryDistrictPreferenceStore;
  let locate: jasmine.Spy;

  const create = (
    reading: LocationReading,
    options: { saved?: number | null; session?: Session | null; district?: LimaDistrict | null } = {},
  ) => {
    offers = jasmine.createSpyObj<OfferRepository>('OfferRepository', ['findNearby', 'findById', 'categories', 'findPublicSourcesNearby']);
    offers.categories.and.resolveTo(['Gastronomía', 'Mascotas']);
    offers.findPublicSourcesNearby.and.resolveTo([]);
    saved = new MemoryRadiusPreferenceStore(options.saved ?? null);
    profile = jasmine.createSpyObj<RadiusPreferenceGateway>('RadiusPreferenceGateway', ['fetch', 'save']);
    profile.fetch.and.resolveTo(10);
    profile.save.and.resolveTo();
    const session = options.session ?? null;
    district = new MemoryDistrictPreferenceStore(options.district ?? null);
    locate = jasmine.createSpy('locate').and.callFake(() => Promise.resolve(reading));
    TestBed.configureTestingModule({
      providers: [
        { provide: OfferRepository, useValue: offers },
        { provide: LocationProvider, useValue: { locate } },
        { provide: RadiusPreferenceStore, useValue: saved },
        { provide: DistrictPreferenceStore, useValue: district },
        { provide: RadiusPreferenceGateway, useValue: profile },
        { provide: SessionStorage, useValue: { read: () => session, write: () => undefined, clear: () => undefined } },
      ],
    });
    store = TestBed.inject(OfferSearchStore);
  };

  it('searches around a precise reading at 10 minutes and keeps the accuracy (CA-03.1)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();

    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 10, 0, null, null);
    expect(store.state()).toBe('ready');
    expect(store.origin()?.accuracyMeters).toBe(12);
    expect(store.categories()).toEqual(['Gastronomía', 'Mascotas']);
  });

  it('sends the text of the top bar to Catalog, pages with it and counts what Catalog counts', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()], 0, 2, 25));

    await store.ensureStarted('  Café  pasado ');

    expect(offers.findNearby).toHaveBeenCalledOnceWith(POINT, 10, 0, null, 'Café pasado');
    expect(store.term()).toBe('Café pasado');
    expect(store.total()).toBe(25);
    await store.loadMore();
    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 10, 1, null, 'Café pasado');
  });

  it('searches again without text when the term is cleared, and not again for the same term', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.ensureStarted('cafe');
    offers.findNearby.calls.reset();

    await store.selectTerm(' cafe ');
    expect(offers.findNearby).not.toHaveBeenCalled();

    await store.selectTerm(null);
    expect(offers.findNearby).toHaveBeenCalledOnceWith(POINT, 10, 0, null, null);
    expect(store.term()).toBeNull();
  });

  it('ignores a single character, which Catalog would reject', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted('a');

    expect(offers.findNearby).toHaveBeenCalledOnceWith(POINT, 10, 0, null, null);
  });

  it('a tab without text shows the whole radius again after a search with text', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.ensureStarted('cafe');
    offers.findNearby.calls.reset();

    await store.ensureStarted();

    expect(offers.findNearby).toHaveBeenCalledOnceWith(POINT, 10, 0, null, null);
  });

  it('asks Catalog again from page 0 with the chosen category and pages with it (US08)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()], 0, 2, 2));
    await store.ensureStarted();

    await store.selectCategory('Mascotas');
    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 10, 0, 'Mascotas', null);

    await store.loadMore();
    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 10, 1, 'Mascotas', null);

    offers.findNearby.calls.reset();
    await store.selectCategory('Mascotas');
    expect(offers.findNearby).not.toHaveBeenCalled();
  });

  it('loads the public sources with the same origin and radius and keeps them apart (US39)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    offers.findPublicSourcesNearby.and.resolveTo([publicSourceOffer()]);

    await store.ensureStarted();

    expect(offers.findPublicSourcesNearby).toHaveBeenCalledWith(POINT, 10, null);
    expect(store.offers().map((o) => o.offerId)).toEqual([1052]);
    expect(store.publicOffers().map((o) => o.offerId)).toEqual([9001]);
  });

  it('goes on with the affiliated offers when the public sources fail', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    offers.findPublicSourcesNearby.and.rejectWith(new ApiError(NETWORK_ERROR, 'no'));

    await store.ensureStarted();

    expect(store.state()).toBe('ready');
    expect(store.publicOffers()).toEqual([]);
  });

  it('builds the chips from the results when the list of Catalog cannot be read', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.categories.and.rejectWith(new ApiError(NETWORK_ERROR, 'no'));
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();

    expect(store.categories()).toEqual(['Gastronomía']);
  });

  it('starts only once, so a change of tab keeps the search', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    await store.ensureStarted();

    expect(offers.findNearby).toHaveBeenCalledTimes(1);
  });

  it('asks for a district when the permission is denied and searches from its center (CA-03.2)', async () => {
    create({ status: 'DENIED' });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    expect(store.state()).toBe('pick-district');
    expect(store.pickReason()).toBe('DENIED');
    expect(offers.findNearby).not.toHaveBeenCalled();

    await store.chooseDistrict(JESUS_MARIA);

    expect(offers.findNearby).toHaveBeenCalledWith(JESUS_MARIA.center, 10, 0, null, null);
    expect(store.origin()?.districtName).toBe('Jesús María');
  });

  it('remembers the district picked by hand for the rest of the tab', async () => {
    create({ status: 'DENIED' });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.ensureStarted();

    await store.chooseDistrict(JESUS_MARIA);

    expect(district.saved).toEqual(JESUS_MARIA);
  });

  it('starts from the remembered district after a reload, without asking the device again', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 }, { district: JESUS_MARIA });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();

    expect(locate).not.toHaveBeenCalled();
    expect(offers.findNearby).toHaveBeenCalledOnceWith(JESUS_MARIA.center, 10, 0, null, null);
    expect(store.origin()?.districtName).toBe('Jesús María');
  });

  it('forgets the district once the device gives a good reading again', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 }, { district: JESUS_MARIA });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.ensureStarted();

    await store.useDeviceLocation();

    expect(district.saved).toBeNull();
    expect(store.origin()?.point).toEqual(POINT);
  });

  it('opens with the text and the category of the address in a single search', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted('helado', 'Postres');

    expect(offers.findNearby).toHaveBeenCalledOnceWith(POINT, 10, 0, 'Postres', 'helado');
    expect(store.category()).toBe('Postres');
  });

  it('searches once more when a started search gets another category, and keeps it when none is passed', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.ensureStarted();
    offers.findNearby.calls.reset();

    await store.ensureStarted('helado', 'Postres');
    await store.ensureStarted('helado');

    expect(offers.findNearby).toHaveBeenCalledOnceWith(POINT, 10, 0, 'Postres', 'helado');
    expect(store.category()).toBe('Postres');
  });

  it('gives the origin to a screen that needs only the place, starting the search just once', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    expect((await store.ensureOrigin())?.point).toEqual(POINT);
    expect((await store.ensureOrigin())?.point).toEqual(POINT);
    expect(offers.findNearby).toHaveBeenCalledTimes(1);
  });

  it('warns above 100 m and lets the consumer confirm the point instead of a district (US46, QAS14)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 150 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();

    expect(store.state()).toBe('pick-district');
    expect(store.pickReason()).toBe('IMPRECISE');
    expect(store.imprecision()).toBe(150);
    expect(store.canConfirmReading()).toBeTrue();
    expect(offers.findNearby).not.toHaveBeenCalled();

    await store.confirmImpreciseReading();

    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 10, 0, null, null);
    expect(store.origin()?.accuracyMeters).toBe(150);
    expect(store.canConfirmReading()).toBeFalse();
  });

  it('searches from the point moved on the map after an imprecise reading (QAS14)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 350 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    const moved = { latitude: -12.1189, longitude: -77.0311 };

    await store.ensureStarted();
    expect(store.pendingReading()?.point).toEqual(POINT);

    await store.confirmPoint(moved);

    expect(offers.findNearby).toHaveBeenCalledWith(moved, 10, 0, null, null);
    expect(store.origin()).toEqual({ point: moved, accuracyMeters: 350 });
    expect(store.pendingReading()).toBeNull();
  });

  it('marks the distance as approximate after an imprecise reading', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 150 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    await store.confirmPoint(POINT);

    expect(store.approximateOrigin()).toBeTrue();
  });

  it('marks the distance as approximate from the center of a district', async () => {
    create({ status: 'DENIED' });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    await store.chooseDistrict(JESUS_MARIA);

    expect(store.approximateOrigin()).toBeTrue();
  });

  it('does not mark a precise reading as approximate', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 80 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();

    expect(store.approximateOrigin()).toBeFalse();
  });

  it('searches right away from a reading of 80 m', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 80 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();

    expect(store.state()).toBe('ready');
  });

  it('starts from the radius saved in this browser and saves every new choice (US46, scenario 2)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 }, { saved: 15 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 15, 0, null, null);

    await store.setRadius(20);
    expect(saved.saved).toBe(20);
    expect(profile.save).not.toHaveBeenCalled();
  });

  it('uses the radius of the consumer profile and saves the choices there too (US46, scenario 4)', async () => {
    const consumer: Session = {
      accessToken: 't',
      expiresAt: Date.now() + 60_000,
      userId: 41,
      role: 'CONSUMER',
      email: 'lucia@correo.pe',
      consumerId: 41,
    };
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 }, { saved: 5, session: consumer });
    profile.fetch.and.resolveTo(15);
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 15, 0, null, null);
    expect(saved.saved).toBe(15);

    await store.widenRadius();
    expect(profile.save).toHaveBeenCalledWith(20);
    await store.ensureStarted();
    expect(profile.fetch).toHaveBeenCalledTimes(1);
  });

  it('searches with the local radius when Identity does not answer', async () => {
    const consumer: Session = { accessToken: 't', expiresAt: Date.now() + 60_000, userId: 41, role: 'CONSUMER', email: 'l@c.pe' };
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 }, { saved: 5, session: consumer });
    profile.fetch.and.rejectWith(new ApiError(NETWORK_ERROR, 'no'));
    profile.save.and.rejectWith(new ApiError(NETWORK_ERROR, 'no'));
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));

    await store.ensureStarted();
    await store.setRadius(10);

    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 5, 0, null, null);
    expect(store.state()).toBe('ready');
  });

  it('says there are no offers and widens the radius five minutes up to 20 (CA-03.3)', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([]));
    await store.ensureStarted();
    expect(store.state()).toBe('empty');

    await store.widenRadius();
    expect(offers.findNearby).toHaveBeenCalledWith(POINT, 15, 0, null, null);

    await store.setRadius(20);
    expect(store.nextRadius()).toBeNull();
  });

  it('clamps the radius to the 5 to 20 minutes of the platform', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.ensureStarted();

    await store.setRadius(45);

    expect(store.radius()).toBe(20);
  });

  it('shows a retry when Catalog cannot be reached, without its technical message', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.rejectWith(new ApiError(NETWORK_ERROR, 'No se pudo conectar con el servidor.'));
    await store.ensureStarted();

    expect(store.state()).toBe('error');
    expect(store.errorMessage()).toBeNull();

    offers.findNearby.and.resolveTo(pageOf([nearbyOffer()]));
    await store.retry();

    expect(store.state()).toBe('ready');
  });

  it('appends the next pages, and loadAll brings every page for the counters', async () => {
    create({ status: 'GRANTED', point: POINT, accuracyMeters: 12 });
    offers.findNearby.and.callFake((_origin, _radius, page) =>
      Promise.resolve(pageOf([nearbyOffer({ offerId: 100 + page })], page, 3, 3)),
    );
    await store.ensureStarted();
    expect(store.canLoadMore()).toBeTrue();

    await store.loadAll();

    expect(store.offers().map((o) => o.offerId)).toEqual([100, 101, 102]);
    expect(store.canLoadMore()).toBeFalse();
  });
});
