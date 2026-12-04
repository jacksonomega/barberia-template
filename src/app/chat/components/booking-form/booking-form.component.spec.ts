import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { BookingFormComponent } from './booking-form.component';
import { PhoneVerificationService } from '../../../services/phone-verification.service';

describe('BookingFormComponent', () => {
  let component: BookingFormComponent;
  let phoneVerification: PhoneVerificationService;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [BookingFormComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    phoneVerification = TestBed.inject(PhoneVerificationService);
    phoneVerification.clearStoredVerifications();
    httpMock = TestBed.inject(HttpTestingController);

    const fixture = TestBed.createComponent(BookingFormComponent);
    component = fixture.componentInstance;
  });

  afterEach(() => {
    httpMock.match(() => true);
    phoneVerification.clearStoredVerifications();
  });

  it('should create and initialize default values', () => {
    expect(component).toBeTruthy();
    expect(component.peopleCount()).toBe(1);
    expect(component.isFormValid()).toBe(false);
  });

  it('should increment and decrement people count within bounds (1 to 4)', () => {
    component.incrementPeople(); // 2
    expect(component.peopleCount()).toBe(2);
    component.incrementPeople(); // 3
    component.incrementPeople(); // 4
    expect(component.peopleCount()).toBe(4);
    component.incrementPeople(); // should not exceed 4
    expect(component.peopleCount()).toBe(4);

    component.decrementPeople(); // 3
    component.decrementPeople(); // 2
    component.decrementPeople(); // 1
    expect(component.peopleCount()).toBe(1);
    component.decrementPeople(); // should not go below 1
    expect(component.peopleCount()).toBe(1);
  });

  it('should validate form correctly when fields and phone verification are completed', () => {
    component.name.set('Jackson');
    component.phone.set('+34600112233');
    component.selectedServiceIds.set([1]);
    component.date.set('2026-10-15');
    component.time.set('10:00');

    expect(component.isPhoneVerified()).toBe(false);
    expect(component.isOtpBoxVisible()).toBe(true);
    expect(component.isMissingOnlyPhoneVerification()).toBe(true);
    expect(component.isFormValid()).toBe(false);

    phoneVerification.storeVerifiedPhone('+34600112233', 'pv1.token');
    expect(component.isPhoneVerified()).toBe(true);
    expect(component.isFormValid()).toBe(true);
  });

  it('should toggle multiple services correctly', () => {
    component.selectedServiceIds.set([]);
    expect(component.isServiceSelected(1)).toBe(false);

    component.toggleService(1);
    expect(component.isServiceSelected(1)).toBe(true);
    expect(component.selectedServiceIds()).toEqual([1]);

    component.toggleService(2);
    expect(component.isServiceSelected(2)).toBe(true);
    expect(component.selectedServiceIds()).toEqual([1, 2]);

    component.toggleService(1);
    expect(component.isServiceSelected(1)).toBe(false);
    expect(component.selectedServiceIds()).toEqual([2]);
  });

  describe('Phone WhatsApp OTP Verification', () => {
    it('should reject fake, repeated or landline numbers', () => {
      for (const badPhone of ['666666666', '123456789', '912345678']) {
        component.onPhoneInput(badPhone);
        expect(component.normalizedPhone()).toBeNull();
        expect(component.phoneFormatError().length).toBeGreaterThan(0);
      }
    });

    it('should verify phone through sendVerificationCode and confirmVerificationCode', () => {
      component.name.set('Carlos Mendoza');
      component.onPhoneInput('612345678');
      component.selectedServiceIds.set([1]);
      component.date.set('2026-11-28');
      component.time.set('14:30');

      expect(component.normalizedPhone()).toBe('+34612345678');
      expect(component.isFormValid()).toBe(false);

      component.sendVerificationCode();
      const sendReq = httpMock.expectOne(`${phoneVerification.baseUrl}/send`);
      expect(sendReq.request.method).toBe('POST');
      expect(sendReq.request.body).toEqual({ phone: '+34612345678' });
      sendReq.flush({
        sent: true,
        normalized_phone: '+34612345678',
        expires_in_seconds: 600,
        cooldown_seconds: 60,
      });

      expect(component.isOtpCodeStepVisible()).toBe(true);

      component.onOtpCodeInput('123456');
      component.confirmVerificationCode();
      const verifyReq = httpMock.expectOne(`${phoneVerification.baseUrl}/verify`);
      expect(verifyReq.request.method).toBe('POST');
      expect(verifyReq.request.body).toEqual({ phone: '+34612345678', code: '123456' });
      verifyReq.flush({
        verified: true,
        normalized_phone: '+34612345678',
        verification_token: 'pv1.signed.token',
        expires_in_seconds: 2592000,
      });

      expect(component.isPhoneVerified()).toBe(true);
      expect(component.isFormValid()).toBe(true);

      // Changing the phone number after verification invalidates verification state for the new number
      component.onPhoneInput('699112233');
      expect(component.isPhoneVerified()).toBe(false);
      expect(component.isFormValid()).toBe(false);
    });

    it('should explain exact submitBlockInfo reason when name, phone format or OTP is missing', () => {
      component.selectedServiceIds.set([1]);
      component.date.set('2026-11-28');
      component.time.set('14:30');

      // 1. Missing name
      component.name.set('');
      component.onPhoneInput('612345678');
      expect(component.submitBlockInfo()?.targetId).toBe('book-name');
      expect(component.submitBlockInfo()?.title).toContain('nombre');

      // 2. Invalid dummy phone
      component.name.set('Carlos Mendoza');
      component.onPhoneInput('123456789');
      expect(component.submitBlockInfo()?.targetId).toBe('book-phone');
      expect(component.submitBlockInfo()?.title).toContain('no es válido');

      // 3. Valid phone pending OTP verification
      component.onPhoneInput('612345678');
      expect(component.submitBlockInfo()?.targetId).toBe('otp-verification-card');
      expect(component.submitBlockInfo()?.title).toContain('verificar');

      // 4. Verified phone -> no submit block
      phoneVerification.storeVerifiedPhone('+34612345678', 'pv1.token');
      expect(component.submitBlockInfo()).toBeNull();
      expect(component.isFormValid()).toBe(true);
    });
  });

  describe('Multi-person Booking & Tabs', () => {
    it('should add a person and automatically select their tab', () => {
      expect(component.persons().length).toBe(1);
      expect(component.activePersonIndex()).toBe(0);

      component.incrementPeople();

      expect(component.peopleCount()).toBe(2);
      expect(component.persons().length).toBe(2);
      expect(component.activePersonIndex()).toBe(1);
      expect(component.persons()[1].serviceIds).toEqual([]);
      expect(component.persons()[1].barberId).toBeNull();
    });

    it('should decrement people and clamp active tab if needed', () => {
      component.incrementPeople(); // count 2, active index 1
      component.incrementPeople(); // count 3, active index 2

      expect(component.activePersonIndex()).toBe(2);

      component.decrementPeople(); // count 2
      expect(component.peopleCount()).toBe(2);
      expect(component.activePersonIndex()).toBe(1);

      component.setActivePerson(0);
      component.decrementPeople(); // count 1
      expect(component.activePersonIndex()).toBe(0);
    });

    it('should allow independent services and barber for each person', () => {
      // Persona 1 (index 0)
      component.setActivePerson(0);
      component.updateGuestName('Carlos');
      component.selectedServiceIds.set([1]);
      component.selectBarber('emp-1');

      // Add Persona 2 (index 1)
      component.incrementPeople();
      component.updateGuestName('Hijo');
      component.selectedServiceIds.set([2, 3]);
      component.selectBarber('emp-2');

      // Verify Persona 2
      expect(component.getPersonTabLabel(component.persons()[1], 1)).toBe('Hijo');
      expect(component.persons()[1].serviceIds).toEqual([2, 3]);
      expect(component.persons()[1].barberId).toBe('emp-2');

      // Verify Persona 1 remains untouched
      component.setActivePerson(0);
      expect(component.getPersonTabLabel(component.persons()[0], 0)).toBe('Carlos');
      expect(component.persons()[0].serviceIds).toEqual([1]);
      expect(component.persons()[0].barberId).toBe('emp-1');
    });

    it('should invalidate form and show warning if any person is missing services', () => {
      component.name.set('Carlos Mendoza');
      component.phone.set('+34612345678');
      phoneVerification.storeVerifiedPhone('+34612345678', 'pv1.verified');
      component.date.set('2026-11-28');
      component.time.set('14:30');

      // Persona 1 has service 1
      component.setActivePerson(0);
      component.selectedServiceIds.set([1]);

      expect(component.isFormValid()).toBe(true);
      expect(component.missingServiceMessage()).toBe('');

      // Add Persona 2 with 0 services
      component.incrementPeople();
      expect(component.isFormValid()).toBe(false);
      expect(component.missingServiceMessage()).toBe('Falta elegir servicio para Persona 2');

      // Set guest name for Persona 2
      component.updateGuestName('Hijo');
      expect(component.missingServiceMessage()).toBe('Falta elegir servicio para Hijo');

      // Select service for Persona 2
      component.selectedServiceIds.set([2]);
      expect(component.isFormValid()).toBe(true);
      expect(component.missingServiceMessage()).toBe('');
    });

    it('should emit AppointmentBooking with complete persons array and verification token on submit', () => {
      component.name.set('Carlos Mendoza');
      component.phone.set('+34612345678');
      phoneVerification.storeVerifiedPhone('+34612345678', 'pv1.verified.tok');
      component.date.set('2026-11-28');
      component.time.set('14:30');

      component.setActivePerson(0);
      component.updateGuestName('Carlos');
      component.selectedServiceIds.set([1]);

      component.incrementPeople();
      component.updateGuestName('Hijo');
      component.selectedServiceIds.set([2]);

      let emittedBooking: any = null;
      component.submitBooking.subscribe(b => (emittedBooking = b));

      component.onSubmit();

      expect(emittedBooking).not.toBeNull();
      expect(emittedBooking.name).toBe('Carlos Mendoza');
      expect(emittedBooking.phone).toBe('+34612345678');
      expect(emittedBooking.phoneVerificationToken).toBe('pv1.verified.tok');
      expect(emittedBooking.peopleCount).toBe(2);
      expect(emittedBooking.persons).toHaveLength(2);
      expect(emittedBooking.persons[0].guestName).toBe('Carlos');
      expect(emittedBooking.persons[0].serviceIds).toEqual([1]);
      expect(emittedBooking.persons[1].guestName).toBe('Hijo');
      expect(emittedBooking.persons[1].serviceIds).toEqual([2]);
    });
  });

  describe('3-Step Guided Wizard & Live Slots', () => {
    it('should navigate across the 3 steps honoring step validations', () => {
      expect(component.currentStep()).toBe(1);

      component.selectedServiceIds.set([]);
      expect(component.canProceedStep1()).toBe(false);
      component.nextStep();
      expect(component.currentStep()).toBe(1);

      component.selectedServiceIds.set([1]);
      expect(component.canProceedStep1()).toBe(true);
      component.nextStep();
      expect(component.currentStep()).toBe(2);

      component.time.set('');
      expect(component.canProceedStep2()).toBe(false);
      component.nextStep();
      expect(component.currentStep()).toBe(2);

      component.onDateSelected('2026-11-28');
      component.selectTime('10:00');
      expect(component.canProceedStep2()).toBe(true);
      component.nextStep();
      expect(component.currentStep()).toBe(3);

      component.prevStep();
      expect(component.currentStep()).toBe(2);
      component.goToStep(1);
      expect(component.currentStep()).toBe(1);
    });

    it('should expose morning and afternoon slots from live availability and graceful fallback', () => {
      component.liveSlots.set([
        { time: '10:00', barber_ids: ['barber-1'] },
        { time: '17:30', barber_ids: ['barber-1', 'barber-2'] },
      ]);
      expect(component.usingLiveAvailability()).toBe(true);
      expect(component.morningSlots()).toEqual(['10:00']);
      expect(component.afternoonSlots()).toEqual(['17:30']);
      expect(component.getAvailableBarberIdsForTime('17:30')).toEqual(['barber-1', 'barber-2']);

      component.liveSlots.set(null);
      expect(component.usingLiveAvailability()).toBe(false);
      expect(component.availableTimeSlots().length).toBeGreaterThan(0);
    });

    it('should preselect service by preselectedServiceName input', async () => {
      const fixture2 = TestBed.createComponent(BookingFormComponent);
      const comp2 = fixture2.componentInstance;
      const targetName = comp2.services()[1]?.name || comp2.services()[0]?.name;
      comp2.preselectedServiceName = targetName;
      fixture2.detectChanges();
      await fixture2.whenStable();

      const matched = comp2.services().find(s => s.name === targetName);
      expect(matched).toBeTruthy();
      expect(comp2.persons()[0].serviceIds).toEqual([matched!.id]);
    });
  });
});
