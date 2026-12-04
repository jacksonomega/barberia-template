import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { QuickBookingModalComponent } from './quick-booking-modal.component';

describe('QuickBookingModalComponent', () => {
  let component: QuickBookingModalComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [QuickBookingModalComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    const fixture = TestBed.createComponent(QuickBookingModalComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.match(() => true);
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should start closed by default and not confirmed', () => {
    expect(component.isOpen).toBe(false);
    expect(component.confirmedBooking()).toBeNull();
  });

  it('should emit closeModal event on handleClose', () => {
    let closed = false;
    component.closeModal.subscribe(() => (closed = true));
    component.handleClose();
    expect(closed).toBe(true);
    expect(component.confirmedBooking()).toBeNull();
  });

  it('should emit bookingConfirmed and close modal immediately on submit when directBooking is false', () => {
    let emittedBooking: any = null;
    let closed = false;
    component.bookingConfirmed.subscribe((b) => (emittedBooking = b));
    component.closeModal.subscribe(() => (closed = true));

    const mockBooking = { name: 'Juan', phone: '123456789' } as any;
    component.handleBookingSubmit(mockBooking);

    expect(emittedBooking).toBe(mockBooking);
    expect(closed).toBe(true);
  });

  it('should create direct reservation via API and show success state when directBooking is true', () => {
    component.directBooking = true;
    let emittedBooking: any = null;
    component.bookingConfirmed.subscribe((b) => (emittedBooking = b));

    const mockBooking = {
      name: 'Carlos',
      phone: '+34612345678',
      peopleCount: 1,
      serviceId: 3,
      serviceName: 'Corte degradado a Navaja 2',
      servicePrice: 10,
      services: [{ id: 3, name: 'Corte degradado a Navaja 2', price: 10 }],
      barberId: 'a897e820-10f3-4c46-b59a-b2a631baae41',
      barberName: 'Jackson Echevarria',
      date: '2026-12-10',
      time: '10:30',
      phoneVerificationToken: 'pv1.token',
      persons: [{ guestName: '', serviceIds: [3], barberId: 'a897e820-10f3-4c46-b59a-b2a631baae41' }],
    };

    component.handleBookingSubmit(mockBooking);
    expect(component.submitting()).toBe(true);

    const req = httpMock.expectOne('https://barber-api.omega-studio.tech/api/reservations');
    expect(req.request.method).toBe('POST');
    expect(req.request.body.source).toBe('website');
    expect(req.request.body.start_time).toBe('10:30:00');
    expect(req.request.body.phone_verification_token).toBe('pv1.token');

    req.flush({
      id: 42,
      date: '2026-12-10',
      start_time: '10:30:00',
      end_time: '11:00:00',
      status: 'confirmed',
      barber_id: 'a897e820-10f3-4c46-b59a-b2a631baae41',
      client_name: 'Carlos',
    });

    expect(component.submitting()).toBe(false);
    expect(component.directSuccess()?.reservationId).toBe(42);
    expect(emittedBooking).toBe(mockBooking);
  });

  it('should expose server error detail when direct booking returns 409 conflict', () => {
    component.directBooking = true;
    const mockBooking = {
      name: 'Carlos',
      phone: '+34612345678',
      peopleCount: 1,
      serviceId: 3,
      serviceName: 'Corte degradado',
      servicePrice: 10,
      barberId: 'a897e820-10f3-4c46-b59a-b2a631baae41',
      barberName: 'Jackson',
      date: '2026-12-10',
      time: '10:30',
      persons: [{ guestName: '', serviceIds: [3], barberId: 'a897e820-10f3-4c46-b59a-b2a631baae41' }],
    };

    component.handleBookingSubmit(mockBooking);
    const req = httpMock.expectOne('https://barber-api.omega-studio.tech/api/reservations');
    req.flush({ detail: 'Ese horario ya está ocupado.' }, { status: 409, statusText: 'Conflict' });

    expect(component.submitting()).toBe(false);
    expect(component.directSuccess()).toBeNull();
    expect(component.submitError()).toBe('Ese horario ya está ocupado.');
  });
});
