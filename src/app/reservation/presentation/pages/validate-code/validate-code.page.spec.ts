import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideTranslateService } from '@ngx-translate/core';
import { OfferDetail } from '../../../../catalog/domain/model/offer-detail';
import { OfferRepository } from '../../../../catalog/domain/ports/offer.repository';
import { ApiError, NETWORK_ERROR } from '../../../../shared/domain/api-error';
import { Reservation } from '../../../domain/model/reservation';
import { ReservationRepository } from '../../../domain/ports/reservation.repository';
import { ValidateCodePage, rejectionOf } from './validate-code.page';

const RESERVATION: Reservation = {
  reservationId: 15,
  code: 'K7P3XM9Q',
  consumerId: 2001,
  offerId: 1052,
  businessId: 301,
  offerTitle: 'Ceviche clásico',
  status: 'ACTIVE',
  reservedAt: '2026-10-08T13:05:00Z',
  expiresAt: '2099-10-15T04:59:59Z',
  redeemedAt: null,
};

describe('ValidateCodePage', () => {
  let fixture: ComponentFixture<ValidateCodePage>;
  let page: ValidateCodePage;
  let reservations: jasmine.SpyObj<ReservationRepository>;
  let offers: jasmine.SpyObj<OfferRepository>;
  type Internals = { code: { set(v: string): void }; rejection(): string | null };

  beforeEach(async () => {
    reservations = jasmine.createSpyObj<ReservationRepository>('ReservationRepository', ['reserve', 'findById', 'findByCode', 'redeem', 'findMine']);
    offers = jasmine.createSpyObj<OfferRepository>('OfferRepository', ['findById']);
    offers.findById.and.resolveTo({ offerId: 1052, price: 20 } as OfferDetail);
    await TestBed.configureTestingModule({
      imports: [ValidateCodePage],
      providers: [
        provideTranslateService(),
        { provide: ReservationRepository, useValue: reservations },
        { provide: OfferRepository, useValue: offers },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(ValidateCodePage);
    page = fixture.componentInstance;
    fixture.detectChanges();
  });

  const validate = async (typed: string) => {
    (page as unknown as Internals).code.set(typed);
    await page.validate();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const text = () => (fixture.nativeElement as HTMLElement).textContent ?? '';
  const rejection = () => (page as unknown as Internals).rejection();

  it('normalizes what the owner types and shows a valid code to charge (US41, Figma 34)', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);

    await validate(' k7p3-xm9q ');

    expect(reservations.findByCode).toHaveBeenCalledWith('K7P3XM9Q');
    expect(text()).toContain('validatePage.valid');
    expect(text()).toContain('Ceviche clásico');
  });

  it('shows the price of the offer as the amount to charge', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);

    await validate('K7P3XM9Q');

    expect(offers.findById).toHaveBeenCalledWith(1052);
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="charge-amount"]')?.textContent).toContain('S/ 20.00');
  });

  it('still shows a valid code when the price cannot be read', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);
    offers.findById.and.rejectWith(new ApiError('OFFER_NOT_FOUND', 'no'));

    await validate('K7P3XM9Q');

    expect(text()).toContain('validatePage.valid');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="charge-amount"]')).toBeNull();
  });

  it('rejects a malformed code without calling the service', async () => {
    await validate('0OIL');

    expect(reservations.findByCode).not.toHaveBeenCalled();
    expect(rejection()).toBe('MALFORMED');
  });

  it('explains each reason a code cannot be charged (Figma 35)', async () => {
    reservations.findByCode.and.resolveTo({ ...RESERVATION, status: 'REDEEMED', redeemedAt: '2026-10-09T17:48:00Z' });
    await validate('K7P3XM9Q');
    expect(rejection()).toBe('REDEEMED');

    reservations.findByCode.and.rejectWith(new ApiError('RESERVATION_NOT_FOUND', 'no'));
    await validate('K7P3XM9Q');
    expect(rejection()).toBe('NOT_FOUND');

    reservations.findByCode.and.rejectWith(new ApiError('FORBIDDEN', 'no'));
    await validate('K7P3XM9Q');
    expect(rejection()).toBe('OTHER_BUSINESS');

    reservations.findByCode.and.rejectWith(new ApiError(NETWORK_ERROR, 'no'));
    await validate('K7P3XM9Q');
    expect(rejection()).toBe('NETWORK');
  });

  it('clears the result to validate another code', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);
    await validate('K7P3XM9Q');

    page.clear();
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).querySelector('.result')).toBeNull();
  });

  const confirmButton = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="confirm-delivery"]');
  const confirm = async () => {
    confirmButton()!.click();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  it('confirms the delivery of a valid code and shows its date (US41, CA-41.2)', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);
    reservations.redeem.and.resolveTo({
      reservationId: 15,
      code: 'K7P3XM9Q',
      offerId: 1052,
      offerTitle: 'Ceviche clásico',
      redeemedAt: '2026-10-20T17:42:10Z',
    });
    await validate('K7P3XM9Q');

    await confirm();

    expect(reservations.redeem).toHaveBeenCalledWith('K7P3XM9Q');
    expect(text()).toContain('validatePage.delivered');
    expect(text()).toContain('reservation.status.REDEEMED');
    const title = (fixture.nativeElement as HTMLElement).querySelector('[data-testid="result-title"]')?.textContent ?? '';
    expect(title).toContain('validatePage.deliveredTitle');
    expect(title).not.toContain('validatePage.valid');
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="charge-amount"]')).toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('.result.ok')).not.toBeNull();
    expect((fixture.nativeElement as HTMLElement).querySelector('[data-testid="already-delivered"]')).toBeNull();
    expect(confirmButton()).toBeNull();
  });

  it('warns that a code answered with 409 was already delivered, without the tone of a new delivery', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);
    reservations.redeem.and.rejectWith(new ApiError('RESERVATION_ALREADY_REDEEMED', 'ya', '2026-10-20T17:42:10Z'));
    await validate('K7P3XM9Q');

    await confirm();

    const host = fixture.nativeElement as HTMLElement;
    expect(rejection()).toBeNull();
    expect(host.querySelector('[data-testid="already-delivered"]')?.textContent).toContain('validatePage.alreadyDelivered');
    expect(host.querySelector('[data-testid="delivery-recorded"]')).toBeNull();
    expect(host.querySelector('.result.warn')).not.toBeNull();
    expect(host.querySelector('.result.ok')).toBeNull();
    expect(confirmButton()).toBeNull();
  });

  it('explains a code that expired or was reported before the delivery (410, 409)', async () => {
    reservations.findByCode.and.resolveTo(RESERVATION);
    reservations.redeem.and.rejectWith(new ApiError('RESERVATION_EXPIRED', 'vencida'));
    await validate('K7P3XM9Q');
    await confirm();
    expect(rejection()).toBe('EXPIRED');

    reservations.redeem.and.rejectWith(new ApiError('RESERVATION_REPORTED', 'reportada'));
    await validate('K7P3XM9Q');
    await confirm();
    expect(rejection()).toBe('REPORTED');

    reservations.redeem.and.rejectWith(new ApiError('OFFER_WITHDRAWN', 'retirada'));
    await validate('K7P3XM9Q');
    await confirm();
    expect(rejection()).toBe('WITHDRAWN');

    reservations.redeem.and.rejectWith(new ApiError('INTERNAL_ERROR', 'falla'));
    await validate('K7P3XM9Q');
    await confirm();
    expect(rejection()).toBe('UNEXPECTED');
  });

  it('offers no delivery for a code of another business or past its deadline', async () => {
    reservations.findByCode.and.rejectWith(new ApiError('FORBIDDEN', 'no'));
    await validate('K7P3XM9Q');
    expect(confirmButton()).toBeNull();

    reservations.findByCode.and.resolveTo({ ...RESERVATION, expiresAt: '2020-01-01T00:00:00Z' });
    await validate('K7P3XM9Q');
    expect(rejection()).toBe('EXPIRED');
    expect(confirmButton()).toBeNull();
  });

  it('rejectionOf maps every status', () => {
    expect(rejectionOf(RESERVATION)).toBeNull();
    expect(rejectionOf({ ...RESERVATION, status: 'EXPIRED' })).toBe('EXPIRED');
    expect(rejectionOf({ ...RESERVATION, status: 'REPORTED' })).toBe('REPORTED');
  });
});
