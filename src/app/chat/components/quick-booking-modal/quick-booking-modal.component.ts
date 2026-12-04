import { Component, EventEmitter, HostListener, Input, OnDestroy, Output, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { BookingFormComponent } from '../booking-form/booking-form.component';
import { AppointmentBooking } from '../../models/appointment.model';
import { BusinessDataService } from '../../../services/business-data.service';
import { EmployeeService } from '../../../services/employee.service';
import { BookingService } from '../../../services/booking.service';

export interface DirectBookingSuccessState {
  booking: AppointmentBooking;
  reservationId?: number;
  groupId?: string;
  assignedBarberName: string;
  status: string;
}

@Component({
  selector: 'app-quick-booking-modal',
  standalone: true,
  imports: [CommonModule, BookingFormComponent],
  templateUrl: './quick-booking-modal.component.html',
  styleUrl: './quick-booking-modal.component.css',
})
export class QuickBookingModalComponent implements OnDestroy {
  readonly businessService = inject(BusinessDataService);
  readonly employeeService = inject(EmployeeService);
  readonly bookingService = inject(BookingService);
  private readonly platformId = inject(PLATFORM_ID);
  readonly business = this.businessService.business;

  private readonly _isOpen = signal(false);
  private previousBodyOverflow: string | null = null;

  @Input()
  set isOpen(value: boolean) {
    const open = Boolean(value);
    this._isOpen.set(open);
    this.syncBodyScrollLock(open);
  }
  get isOpen(): boolean {
    return this._isOpen();
  }

  @Input() directBooking = false;
  @Input() preselectedServiceName: string | null = null;
  @Output() closeModal = new EventEmitter<void>();
  @Output() bookingConfirmed = new EventEmitter<AppointmentBooking>();

  confirmedBooking = signal<AppointmentBooking | null>(null);
  submitting = signal(false);
  submitError = signal('');
  directSuccess = signal<DirectBookingSuccessState | null>(null);

  readonly formattedSuccessDate = computed(() => {
    const success = this.directSuccess();
    const iso = success?.booking.date;
    if (!iso) return '';
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso);
    if (!match) return iso;
    const d = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
    const label = d.toLocaleDateString('es-ES', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return label.charAt(0).toUpperCase() + label.slice(1);
  });

  readonly googleCalendarUrl = computed(() => {
    const success = this.directSuccess();
    if (!success) return '';
    const { booking, assignedBarberName } = success;
    const dateCompact = (booking.date || '').replace(/-/g, '');
    const [hh, mm] = (booking.time || '10:00').split(':').map(Number);
    const startMin = (hh || 0) * 60 + (mm || 0);
    const endMin = startMin + 30;
    const toCompact = (mins: number) =>
      `${String(Math.floor(mins / 60)).padStart(2, '0')}${String(mins % 60).padStart(2, '0')}00`;

    const datesParam = `${dateCompact}T${toCompact(startMin)}/${dateCompact}T${toCompact(endMin)}`;
    const biz = this.business();
    const title = `Cita en ${biz.fullName} — ${booking.serviceName}`;
    const details = `Servicios: ${booking.serviceName}\nBarbero: ${assignedBarberName}\nTeléfono: ${biz.contactPhone}`;
    const location = biz.chatSidebarLocation || '';

    const params = new URLSearchParams({
      action: 'TEMPLATE',
      text: title,
      dates: datesParam,
      details,
      location,
    });
    return `https://calendar.google.com/calendar/render?${params.toString()}`;
  });

  @HostListener('document:keydown.escape')
  onEscapePress() {
    if (this.isOpen && !this.submitting()) {
      this.handleClose();
    }
  }

  handleBackdropClick(event: MouseEvent) {
    if ((event.target as HTMLElement).classList.contains('modal-backdrop') && !this.submitting()) {
      this.handleClose();
    }
  }

  handleBookingSubmit(booking: AppointmentBooking) {
    if (!this.directBooking) {
      this.bookingConfirmed.emit(booking);
      this.handleClose();
      return;
    }

    if (this.submitting()) return;
    this.submitting.set(true);
    this.submitError.set('');

    this.bookingService
      .createDirectBooking(
        booking,
        booking.availableBarberIdsForSlot || [],
        this.employeeService.employees()
      )
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.confirmedBooking.set(booking);
          this.directSuccess.set({
            booking,
            reservationId: res.reservationId,
            groupId: res.groupId,
            assignedBarberName: res.assignedBarberName,
            status: res.status,
          });
          this.bookingConfirmed.emit(booking);
        },
        error: (err) => {
          this.submitting.set(false);
          const detail = err?.error?.detail;
          if (typeof detail === 'string' && detail.trim()) {
            this.submitError.set(detail);
          } else if (err?.status === 409) {
            this.submitError.set('Ese hueco acaba de ocuparse. Elige otro horario disponible.');
          } else {
            this.submitError.set(
              'No pudimos registrar la cita en este momento. Inténtalo de nuevo o escríbenos por WhatsApp.'
            );
          }
        },
      });
  }

  handleClose() {
    this.confirmedBooking.set(null);
    this.directSuccess.set(null);
    this.submitError.set('');
    this.submitting.set(false);
    this.syncBodyScrollLock(false);
    this.closeModal.emit();
  }

  ngOnDestroy() {
    this.syncBodyScrollLock(false);
  }

  private syncBodyScrollLock(open: boolean) {
    if (!isPlatformBrowser(this.platformId) || typeof document === 'undefined') return;
    if (open) {
      if (this.previousBodyOverflow === null) {
        this.previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    } else if (this.previousBodyOverflow !== null) {
      document.body.style.overflow = this.previousBodyOverflow;
      this.previousBodyOverflow = null;
    }
  }
}
