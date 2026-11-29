import { ComponentFixture, TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideTranslateService } from '@ngx-translate/core';
import { GeoLocationPicker } from '../../../../shared/ui/geo-location-picker/geo-location-picker';
import { GeoPoint } from '../../../../shared/domain/geo-point';
import { GrantedReading } from '../../../domain/model/location-reading';
import { ConfirmPoint } from './confirm-point';

const READING: GrantedReading = {
  status: 'GRANTED',
  point: { latitude: -12.1211, longitude: -77.0297 },
  accuracyMeters: 350,
};
const MOVED: GeoPoint = { latitude: -12.1189, longitude: -77.0311 };

describe('ConfirmPoint', () => {
  let fixture: ComponentFixture<ConfirmPoint>;
  let confirmed: GeoPoint[];

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ConfirmPoint],
      providers: [provideTranslateService()],
    }).compileComponents();
    fixture = TestBed.createComponent(ConfirmPoint);
    fixture.componentRef.setInput('reading', READING);
    confirmed = [];
    fixture.componentInstance.confirmed.subscribe((point) => confirmed.push(point));
    fixture.detectChanges();
  });

  const map = () => fixture.debugElement.query(By.directive(GeoLocationPicker)).componentInstance as GeoLocationPicker;
  const confirm = () =>
    (fixture.nativeElement as HTMLElement).querySelector<HTMLButtonElement>('[data-testid="confirm-point"]')!.click();

  it('starts on the point read by the browser with its margin drawn around it', () => {
    expect(map().point()).toEqual(READING.point);
    expect(map().radiusMeters()).toBe(350);

    confirm();

    expect(confirmed).toEqual([READING.point]);
  });

  it('emits the point moved on the map', () => {
    map().pointSelected.emit(MOVED);
    fixture.detectChanges();

    confirm();

    expect(map().point()).toEqual(MOVED);
    expect(confirmed).toEqual([MOVED]);
  });
});
