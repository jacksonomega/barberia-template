import {
  Component,
  EventEmitter,
  Input,
  OnDestroy,
  Output,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BarberServicesService } from '../../../services/barber-services.service';
import { EmployeeService } from '../../../services/employee.service';
import { CompanyService } from '../../../services/company.service';
import { PhoneVerificationService } from '../../../services/phone-verification.service';
import { AvailableSlotItem, BookingService } from '../../../services/booking.service';
import { AppointmentBooking, BookingPerson } from '../../models/appointment.model';
import { BookingSummaryComponent, PersonSummaryItem } from '../booking-summary/booking-summary.component';

export interface QuickDateOption {
  iso: string;
  shortLabel: string;
  dayNum: string;
  weekdayLabel: string;
}

@Component({
  selector: 'app-booking-form',
  standalone: true,
  imports: [CommonModule, FormsModule, BookingSummaryComponent],
  templateUrl: './booking-form.component.html',
  styleUrl: './booking-form.component.css',
})
export class BookingFormComponent implements OnDestroy {
  readonly servicesService = inject(BarberServicesService);
  readonly employeeService = inject(EmployeeService);
  readonly companyService = inject(CompanyService);
  readonly phoneVerification = inject(PhoneVerificationService);
  readonly bookingService = inject(BookingService);
  private readonly platformId = inject(PLATFORM_ID);

  private readonly _preselectedServiceName = signal<string | null>(null);
  private readonly _submitting = signal<boolean>(false);
  private readonly _submitError = signal<string>('');

  @Input() set preselectedServiceName(val: string | null) {
    this._preselectedServiceName.set(val);
    if (val) {
      this.currentStep.set(1);
    }
  }
  get preselectedServiceName(): string | null {
    return this._preselectedServiceName();
  }

  @Input() set submitting(val: boolean) {
    this._submitting.set(Boolean(val));
  }
  get submitting(): boolean {
    return this._submitting();
  }

  @Input() set submitError(val: string) {
    this._submitError.set(val || '');
  }
  get submitError(): string {
    return this._submitError();
  }

  @Output() submitBooking = new EventEmitter<AppointmentBooking>();
  @Output() cancel = new EventEmitter<void>();

  // Stepper guiado en 3 pasos: 1 = Servicios y Barbero, 2 = Fecha y Hora, 3 = Tus Datos y Confirmar
  currentStep = signal<1 | 2 | 3>(1);

  // Señales de formulario principal
  name = signal('');
  phone = signal('');
  peopleCount = signal(1);
  date = signal('');
  time = signal('');
  notes = signal('');

  // Señales de disponibilidad real en tiempo real (desde /api/barbers/available-slots)
  slotsLoading = signal(false);
  liveSlots = signal<AvailableSlotItem[] | null>(null);
  readonly usingLiveAvailability = computed(() => this.liveSlots() !== null);

  // Señales de verificación móvil por WhatsApp (OTP)
  otpSentForPhone = signal<string | null>(null);
  otpCode = signal('');
  otpSending = signal(false);
  otpVerifying = signal(false);
  otpCooldown = signal(0);
  otpError = signal('');
  otpInfo = signal('');
  private otpCooldownTimer: ReturnType<typeof setInterval> | null = null;

  readonly normalizedPhone = computed(() =>
    this.phoneVerification.normalizeMobilePhone(this.phone())
  );

  readonly phoneFormatError = computed(() => {
    const raw = this.phone().trim();
    if (raw.length < 4) return '';
    return this.normalizedPhone()
      ? ''
      : 'Introduce un número móvil real válido (ej. +34 612 345 678).';
  });

  readonly isPhoneVerified = computed(() => {
    const norm = this.normalizedPhone();
    return !!norm && this.phoneVerification.isPhoneVerified(norm);
  });

  readonly isOtpBoxVisible = computed(
    () => !!this.normalizedPhone() && !this.isPhoneVerified()
  );

  readonly isOtpCodeStepVisible = computed(() => {
    const norm = this.normalizedPhone();
    return !!norm && !this.isPhoneVerified() && this.otpSentForPhone() === norm;
  });

  // Array de personas para configuración individual
  persons = signal<BookingPerson[]>([
    { guestName: '', serviceIds: [], barberId: null }
  ]);
  activePersonIndex = signal<number>(0);

  // Available time slots fallback matching schedule (M-V 09:30-14:00 y 16:30-20:30, S 09:00-14:00)
  readonly timeSlots: string[] = [
    '09:00', '09:30', '10:00', '10:30', '11:00', '11:30',
    '12:00', '12:30', '13:00', '13:30',
    '16:30', '17:00', '17:30', '18:00', '18:30', '19:00', '19:30', '20:00'
  ];

  // Min date is today
  readonly minDate: string = this.formatLocalIsoDate(new Date());

  // 7 próximos días rápidos para selección con 1 toque
  readonly quickDates = computed<QuickDateOption[]>(() => {
    const result: QuickDateOption[] = [];
    const weekdayFmt = new Intl.DateTimeFormat('es-ES', { weekday: 'short' });
    const base = new Date();
    base.setHours(0, 0, 0, 0);

    for (let i = 0; i < 7; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const iso = this.formatLocalIsoDate(d);
      const wdRaw = weekdayFmt.format(d).replace('.', '');
      const wdCap = wdRaw.charAt(0).toUpperCase() + wdRaw.slice(1);
      result.push({
        iso,
        shortLabel: i === 0 ? 'Hoy' : i === 1 ? 'Mañana' : wdCap,
        dayNum: String(d.getDate()),
        weekdayLabel: d.toLocaleDateString('es-ES', { month: 'short' }).replace('.', ''),
      });
    }
    return result;
  });

  // Computed data
  readonly services = this.servicesService.services;
  readonly employees = this.employeeService.employees;
  readonly isServicesLoading = this.servicesService.loading;
  readonly isEmployeesLoading = this.employeeService.loading;

  readonly businessHoursHint = computed(() => {
    const raw = (this.companyService.company()?.business_hours || '').trim();
    return raw ? raw.replace(/\n+/g, ' · ') : 'Consulta la disponibilidad real en el horario del barbero.';
  });

  // Horas disponibles: prioriza respuesta real en vivo de la API y cae a horario local si la API no responde
  readonly availableTimeSlots = computed<string[]>(() => {
    const live = this.liveSlots();
    if (live !== null) {
      return live.map(s => s.time);
    }

    const selectedDate = this.date();
    const barber = this.selectedBarber();
    const targetBarbers = barber
      ? [barber]
      : this.employees().filter(e => e.active !== false);

    const anyHasSchedules = targetBarbers.some(b => Array.isArray(b.schedules) && b.schedules.length > 0);

    let candidateSlots: string[] = [];
    if (anyHasSchedules && selectedDate) {
      const parsed = this.parseIsoDate(selectedDate);
      if (parsed) {
        const jsDay = parsed.getDay(); // 0=Sun..6=Sat
        const isoWeekday = jsDay === 0 ? 7 : jsDay; // 1=Mon..7=Sun
        const slotSet = new Set<string>();

        for (const b of targetBarbers) {
          const sched = (b.schedules || []).find(s => Number(s.weekday) === isoWeekday);
          if (!sched || !sched.start_time || !sched.end_time) continue;

          const startMin = this.toMinutes(sched.start_time);
          const endMin = this.toMinutes(sched.end_time);
          const breakStart = sched.break_start ? this.toMinutes(sched.break_start) : null;
          const breakEnd = sched.break_end ? this.toMinutes(sched.break_end) : null;

          for (let m = startMin; m + 30 <= endMin; m += 30) {
            if (breakStart !== null && breakEnd !== null && m >= breakStart && m < breakEnd) {
              continue;
            }
            slotSet.add(this.fromMinutes(m));
          }
        }
        candidateSlots = Array.from(slotSet).sort();
      } else {
        candidateSlots = [...this.timeSlots];
      }
    } else {
      candidateSlots = [...this.timeSlots];
    }

    // Ocultar horas ya pasadas si la fecha seleccionada es hoy
    if (selectedDate === this.minDate) {
      const now = new Date();
      const nowMinutes = now.getHours() * 60 + now.getMinutes();
      candidateSlots = candidateSlots.filter(slot => this.toMinutes(slot) > nowMinutes);
    }

    return candidateSlots;
  });

  readonly morningSlots = computed(() =>
    this.availableTimeSlots().filter(slot => slot < '14:30')
  );

  readonly afternoonSlots = computed(() =>
    this.availableTimeSlots().filter(slot => slot >= '14:30')
  );

  // Persona activa actual
  readonly activePerson = computed<BookingPerson>(() => {
    const list = this.persons();
    const idx = this.activePersonIndex();
    return list[idx] || list[0] || { guestName: '', serviceIds: [], barberId: null };
  });

  // Objeto con interfaz de señal para retrocompatibilidad directa
  readonly selectedServiceIds = Object.assign(
    computed(() => this.activePerson()?.serviceIds || []),
    {
      set: (ids: number[]) => {
        const idx = this.activePersonIndex();
        this.persons.update(list =>
          list.map((p, i) => (i === idx ? { ...p, serviceIds: ids } : p))
        );
      },
      update: (fn: (ids: number[]) => number[]) => {
        const idx = this.activePersonIndex();
        this.persons.update(list =>
          list.map((p, i) => (i === idx ? { ...p, serviceIds: fn(p.serviceIds) } : p))
        );
      }
    }
  );

  // Objeto con interfaz de señal para barberId
  readonly selectedBarberId = Object.assign(
    computed(() => this.activePerson()?.barberId || 'any'),
    {
      set: (id: string | null) => {
        this.selectBarber(id);
      }
    }
  );

  readonly selectedBarber = computed(() => {
    const id = this.activePerson()?.barberId;
    if (!id || id === 'any') return null;
    return this.employees().find(e => e.id === id) || null;
  });

  // Servicios disponibles filtrados por el barbero elegido (o todos si "Cualquier barbero")
  readonly availableServices = computed(() => {
    const all = this.services();
    const barber = this.selectedBarber();
    if (!barber || !Array.isArray(barber.services)) {
      return all;
    }
    const offeredIds = new Set(barber.services.map(s => Number(s.id)));
    return all.filter(s => offeredIds.has(Number(s.id)));
  });

  // Servicios de la persona activa
  readonly selectedServices = computed(() => {
    const ids = this.activePerson()?.serviceIds || [];
    return this.services().filter(s => ids.includes(s.id));
  });

  readonly selectedServiceNames = computed(() =>
    this.selectedServices().map(s => s.name).join(', ')
  );

  readonly selectedService = computed(() =>
    this.selectedServices()[0] || null
  );

  readonly barberDisplayName = computed(() => {
    const barber = this.selectedBarber();
    return barber ? this.employeeService.getFullName(barber) : 'Cualquier barbero disponible';
  });

  // Precio total sumando servicios de TODAS las personas
  readonly totalServicesPrice = computed(() => {
    const allServices = this.services();
    return this.persons().reduce((sum, person) => {
      const personSum = person.serviceIds.reduce((pSum, sId) => {
        const found = allServices.find(s => s.id === sId);
        return pSum + (found?.price || 0);
      }, 0);
      return sum + personSum;
    }, 0);
  });

  // Resumen detallado por persona para el resumen inferior
  readonly personsSummary = computed<PersonSummaryItem[]>(() => {
    const allServices = this.services();
    const allEmployees = this.employees();
    return this.persons().map((p, idx) => {
      const pServices = allServices.filter(s => p.serviceIds.includes(s.id));
      const barber = p.barberId && p.barberId !== 'any'
        ? allEmployees.find(e => e.id === p.barberId)
        : null;
      return {
        label: this.getPersonTabLabel(p, idx),
        services: pServices,
        barberName: barber ? this.employeeService.getFullName(barber) : 'Cualquier barbero disponible',
      };
    });
  });

  // Identificación de personas que aún no tienen servicio seleccionado
  readonly firstPersonMissingServiceIndex = computed(() => {
    return this.persons().findIndex(p => p.serviceIds.length === 0);
  });

  readonly missingServiceMessage = computed(() => {
    const idx = this.firstPersonMissingServiceIndex();
    if (idx === -1) return '';
    const p = this.persons()[idx];
    const label = this.getPersonTabLabel(p, idx);
    return `Falta elegir servicio para ${label}`;
  });

  // Validaciones por paso
  readonly canProceedStep1 = computed(() =>
    this.persons().every(p => p.serviceIds.length > 0)
  );

  readonly canProceedStep2 = computed(() =>
    this.date().trim().length > 0 && this.time().trim().length > 0
  );

  readonly isFormValid = computed(() => {
    const hasBasicInfo =
      this.name().trim().length >= 2 &&
      Boolean(this.normalizedPhone()) &&
      this.isPhoneVerified() &&
      this.date().trim().length > 0 &&
      this.time().trim().length > 0;

    if (!hasBasicInfo) return false;

    // Todas las personas deben tener al menos 1 servicio
    return this.persons().every(p => p.serviceIds.length > 0);
  });

  readonly isMissingOnlyPhoneVerification = computed(() => {
    return (
      this.name().trim().length >= 2 &&
      Boolean(this.normalizedPhone()) &&
      !this.isPhoneVerified() &&
      this.date().trim().length > 0 &&
      this.time().trim().length > 0 &&
      this.persons().every(p => p.serviceIds.length > 0)
    );
  });

  readonly submitBlockInfo = computed<{ title: string; subtitle: string; targetId?: string } | null>(() => {
    if (this.isFormValid()) return null;

    if (this.name().trim().length < 2) {
      return {
        title: 'Falta tu nombre completo',
        subtitle: 'Introduce al menos 2 caracteres en "Tus Datos".',
        targetId: 'book-name',
      };
    }

    const rawPhone = this.phone().trim();
    if (!rawPhone) {
      return {
        title: 'Falta tu teléfono móvil',
        subtitle: 'Introduce tu número de WhatsApp en "Tus Datos".',
        targetId: 'book-phone',
      };
    }

    if (!this.normalizedPhone()) {
      return {
        title: 'El número de teléfono no es válido',
        subtitle:
          'Usa un móvil real válido (en España debe empezar por 6 o 7, sin dígitos repetidos ni secuencias de prueba como 123456789).',
        targetId: 'book-phone',
      };
    }

    if (!this.isPhoneVerified()) {
      return {
        title: 'Falta verificar tu número móvil por WhatsApp',
        subtitle:
          'Pulsa «Enviar código WhatsApp» arriba e introduce los 6 dígitos para habilitar la reserva.',
        targetId: 'otp-verification-card',
      };
    }

    if (!this.date().trim()) {
      return {
        title: 'Falta elegir la fecha',
        subtitle: 'Selecciona un día disponible en el calendario.',
        targetId: 'book-date',
      };
    }

    if (!this.time().trim()) {
      return {
        title: 'Falta elegir una hora',
        subtitle: 'Selecciona uno de los tramos horarios disponibles.',
        targetId: 'book-date',
      };
    }

    return null;
  });

  constructor() {
    // Inicializar con el primer servicio si ya están disponibles
    const currentServices = this.services();
    if (currentServices.length > 0 && this.persons()[0]?.serviceIds.length === 0) {
      this.persons.set([{ guestName: '', serviceIds: [currentServices[0].id], barberId: null }]);
    }

    // Efecto reactivo para preseleccionar el servicio pedido desde la Home o el primero por defecto
    effect(() => {
      const list = this.services();
      const targetName = this._preselectedServiceName()?.trim().toLowerCase();
      if (list.length === 0) return;

      if (targetName) {
        const matched = list.find(
          (s) => s.name.trim().toLowerCase() === targetName || s.service.trim().toLowerCase() === targetName
        );
        if (matched) {
          this.persons.update((current) => {
            if (current.length === 0) return [{ guestName: '', serviceIds: [matched.id], barberId: null }];
            const updated = [...current];
            updated[0] = { ...updated[0], serviceIds: [matched.id] };
            return updated;
          });
          return;
        }
      }

      if (untracked(this.persons)[0]?.serviceIds.length === 0) {
        this.persons.update(current => {
          if (current.length > 0 && current[0].serviceIds.length === 0) {
            const updated = [...current];
            updated[0] = { ...updated[0], serviceIds: [list[0].id] };
            return updated;
          }
          return current;
        });
      }
    });

    // Consultar huecos reales libres cuando cambia la fecha, barbero o servicios en navegador
    effect((onCleanup) => {
      const selectedDate = this.date();
      const barberId = this.activePerson()?.barberId || null;
      const serviceIds = this.activePerson()?.serviceIds || [];
      if (!isPlatformBrowser(this.platformId) || !selectedDate) return;

      this.slotsLoading.set(true);
      const sub = this.bookingService
        .getAvailableSlots(selectedDate, serviceIds, barberId)
        .subscribe({
          next: (res) => {
            this.slotsLoading.set(false);
            const slots = Array.isArray(res?.slots) ? res.slots : [];
            this.liveSlots.set(slots);
            const curTime = untracked(this.time);
            if (curTime && !slots.some((s) => s.time === curTime)) {
              this.time.set('');
            }
          },
          error: () => {
            this.slotsLoading.set(false);
            this.liveSlots.set(null);
          },
        });

      onCleanup(() => sub.unsubscribe());
    });

    // Default date to tomorrow if after 19:00, or today
    const now = new Date();
    if (now.getHours() >= 19) {
      now.setDate(now.getDate() + 1);
    }
    this.date.set(this.formatLocalIsoDate(now));
  }

  goToStep(step: 1 | 2 | 3) {
    if (step === 1) {
      this.currentStep.set(1);
      return;
    }
    if (step === 2 && this.canProceedStep1()) {
      this.currentStep.set(2);
      return;
    }
    if (step === 3 && this.canProceedStep1() && this.canProceedStep2()) {
      this.currentStep.set(3);
    }
  }

  nextStep() {
    const step = this.currentStep();
    if (step === 1 && this.canProceedStep1()) {
      this.currentStep.set(2);
    } else if (step === 2 && this.canProceedStep2()) {
      this.currentStep.set(3);
    }
  }

  prevStep() {
    const step = this.currentStep();
    if (step === 2) this.currentStep.set(1);
    else if (step === 3) this.currentStep.set(2);
  }

  onDateSelected(isoDate: string) {
    if (!isoDate) return;
    this.date.set(isoDate);
    this.time.set('');
  }

  selectTomorrow() {
    const tomorrow = this.quickDates()[1]?.iso;
    if (tomorrow) {
      this.onDateSelected(tomorrow);
    }
  }

  incrementPeople() {
    if (this.peopleCount() < 4) {
      const newCount = this.peopleCount() + 1;
      this.peopleCount.set(newCount);
      this.persons.update(list => [
        ...list,
        { guestName: '', serviceIds: [], barberId: null }
      ]);
      // Activar automáticamente la nueva pestaña para configurarla
      this.activePersonIndex.set(newCount - 1);
    }
  }

  decrementPeople() {
    if (this.peopleCount() > 1) {
      const newCount = this.peopleCount() - 1;
      this.peopleCount.set(newCount);
      this.persons.update(list => list.slice(0, newCount));
      if (this.activePersonIndex() >= newCount) {
        this.activePersonIndex.set(newCount - 1);
      }
    }
  }

  setActivePerson(index: number) {
    if (index >= 0 && index < this.persons().length) {
      this.activePersonIndex.set(index);
    }
  }

  updateGuestName(guestName: string) {
    const idx = this.activePersonIndex();
    this.persons.update(list =>
      list.map((p, i) => (i === idx ? { ...p, guestName } : p))
    );
  }

  getPersonTabLabel(person: BookingPerson, index: number): string {
    const trimmed = person.guestName?.trim();
    if (trimmed) return trimmed;
    return `Persona ${index + 1}`;
  }

  toggleService(id: number) {
    const idx = this.activePersonIndex();
    this.persons.update(list =>
      list.map((p, i) => {
        if (i !== idx) return p;
        const exists = p.serviceIds.includes(id);
        const ids = exists
          ? p.serviceIds.filter(sId => sId !== id)
          : [...p.serviceIds, id];
        return { ...p, serviceIds: ids };
      })
    );
  }

  isServiceSelected(id: number): boolean {
    return this.activePerson()?.serviceIds.includes(id) ?? false;
  }

  selectService(id: number) {
    this.toggleService(id);
  }

  selectBarber(id: string | null) {
    const idx = this.activePersonIndex();
    const normalizedId = id === 'any' ? null : id;
    const barber = normalizedId
      ? this.employees().find(e => e.id === normalizedId) || null
      : null;
    const offeredIds = barber && Array.isArray(barber.services)
      ? new Set(barber.services.map(s => Number(s.id)))
      : null;

    this.persons.update(list =>
      list.map((p, i) => {
        if (i !== idx) return p;
        const filteredServiceIds = offeredIds
          ? p.serviceIds.filter(sId => offeredIds.has(Number(sId)))
          : p.serviceIds;
        return { ...p, barberId: normalizedId, serviceIds: filteredServiceIds };
      })
    );
  }

  selectTime(slot: string) {
    this.time.set(slot);
  }

  getAvailableBarberIdsForTime(slot: string): string[] {
    const live = this.liveSlots();
    if (!live) return [];
    const found = live.find(s => s.time === slot);
    return found ? [...found.barber_ids] : [];
  }

  scrollToField(elementId?: string) {
    if (!elementId || typeof document === 'undefined') return;
    const el = document.getElementById(elementId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) {
      el.focus({ preventScroll: true });
    }
  }

  ngOnDestroy() {
    if (this.otpCooldownTimer) {
      clearInterval(this.otpCooldownTimer);
      this.otpCooldownTimer = null;
    }
  }

  onPhoneInput(val: string) {
    this.phone.set(val);
    this.otpError.set('');
  }

  onOtpCodeInput(val: string) {
    const digitsOnly = String(val || '').replace(/\D/g, '').slice(0, 6);
    this.otpCode.set(digitsOnly);
    this.otpError.set('');
  }

  private startOtpCooldown(seconds: number) {
    const secs = Math.max(1, Math.min(300, Math.ceil(seconds)));
    if (this.otpCooldownTimer) {
      clearInterval(this.otpCooldownTimer);
    }
    this.otpCooldown.set(secs);
    this.otpCooldownTimer = setInterval(() => {
      const next = this.otpCooldown() - 1;
      if (next <= 0) {
        this.otpCooldown.set(0);
        if (this.otpCooldownTimer) {
          clearInterval(this.otpCooldownTimer);
          this.otpCooldownTimer = null;
        }
      } else {
        this.otpCooldown.set(next);
      }
    }, 1000);
  }

  sendVerificationCode() {
    const norm = this.normalizedPhone();
    if (!norm || this.otpSending() || this.otpCooldown() > 0) return;

    this.otpSending.set(true);
    this.otpError.set('');
    this.otpInfo.set('');

    this.phoneVerification.sendCode(norm).subscribe({
      next: (res) => {
        this.otpSending.set(false);
        this.otpSentForPhone.set(res.normalized_phone || norm);
        this.otpCode.set('');
        this.otpInfo.set('Hemos enviado un código de 6 dígitos a tu WhatsApp. Introdúcelo aquí abajo.');
        this.startOtpCooldown(res.cooldown_seconds || 60);
      },
      error: (err) => {
        this.otpSending.set(false);
        const detail = err?.error?.detail;
        this.otpError.set(
          typeof detail === 'string' && detail
            ? detail
            : 'No pudimos enviar el código en este momento. Comprueba el número e inténtalo de nuevo.'
        );
        if (err?.status === 429) {
          this.startOtpCooldown(30);
        }
      },
    });
  }

  confirmVerificationCode() {
    const norm = this.normalizedPhone();
    const code = this.otpCode().trim();
    if (!norm || code.length !== 6 || this.otpVerifying()) return;

    this.otpVerifying.set(true);
    this.otpError.set('');

    this.phoneVerification.verifyCode(norm, code).subscribe({
      next: () => {
        this.otpVerifying.set(false);
        this.otpCode.set('');
        this.otpInfo.set('');
        this.otpError.set('');
      },
      error: (err) => {
        this.otpVerifying.set(false);
        const detail = err?.error?.detail;
        this.otpError.set(
          typeof detail === 'string' && detail
            ? detail
            : 'Código incorrecto o expirado. Revisa tu WhatsApp e inténtalo de nuevo.'
        );
      },
    });
  }

  private formatLocalIsoDate(d: Date): string {
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  }

  private parseIsoDate(iso: string): Date | null {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return null;
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = String(hhmm).split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  private fromMinutes(total: number): string {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  onSubmit() {
    if (!this.isFormValid() || this.submitting) return;

    const allServices = this.services();
    const allEmployees = this.employeeService.employees();
    const totalPrice = this.totalServicesPrice();

    const personsData: BookingPerson[] = this.persons().map((p) => {
      const pServices = allServices.filter(s => p.serviceIds.includes(s.id));
      const barber = p.barberId && p.barberId !== 'any'
        ? allEmployees.find(e => e.id === p.barberId)
        : null;
      return {
        guestName: p.guestName?.trim() || '',
        serviceIds: p.serviceIds,
        barberId: p.barberId,
        services: pServices.map(s => ({ id: s.id, name: s.name, price: s.price })),
        barberName: barber ? this.employeeService.getFullName(barber) : 'Cualquier barbero disponible',
      };
    });

    const primaryPerson = personsData[0];
    const primaryServices = primaryPerson?.services || [];

    const normalizedPhone = this.normalizedPhone() || this.phone().trim();
    const verificationToken = this.phoneVerification.getVerificationToken(normalizedPhone) || undefined;
    const selectedTime = this.time();

    const booking: AppointmentBooking = {
      name: this.name().trim(),
      phone: normalizedPhone,
      peopleCount: this.peopleCount(),
      serviceId: primaryServices[0]?.id || 0,
      serviceName: primaryServices.map(s => s.name).join(', ') || 'Servicio general',
      servicePrice: totalPrice,
      services: primaryServices,
      barberId: primaryPerson?.barberId || 'any',
      barberName: primaryPerson?.barberName || 'Cualquier barbero disponible',
      date: this.date(),
      time: selectedTime,
      notes: this.notes().trim(),
      persons: personsData,
      phoneVerificationToken: verificationToken,
      availableBarberIdsForSlot: this.getAvailableBarberIdsForTime(selectedTime),
    };

    this.submitBooking.emit(booking);
  }
}
