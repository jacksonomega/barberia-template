import { Injectable, inject } from '@angular/core';
import { HttpClient, HttpParams } from '@angular/common/http';
import { Observable, map } from 'rxjs';
import { AppointmentBooking } from '../chat/models/appointment.model';
import { Employee } from '../shared/models/employee.model';

export interface AvailableSlotItem {
  time: string;
  barber_ids: string[];
}

export interface AvailableSlotsResponse {
  date: string;
  duration_minutes: number;
  slots: AvailableSlotItem[];
}

export interface ReservationResponse {
  id: number;
  date: string;
  start_time: string;
  end_time: string;
  status: string;
  barber_id: string;
  client_name: string;
}

export interface GroupReservationResponse {
  group_id: string;
  reservations: ReservationResponse[];
}

export interface DirectBookingResult {
  reservationId?: number;
  groupId?: string;
  status: string;
  assignedBarberName: string;
}

@Injectable({
  providedIn: 'root',
})
export class BookingService {
  private readonly http = inject(HttpClient);
  readonly apiBaseUrl = 'https://barber-api.omega-studio.tech/api';

  getAvailableSlots(
    date: string,
    serviceIds: number[],
    barberId?: string | null
  ): Observable<AvailableSlotsResponse> {
    let params = new HttpParams().set('date', date);
    if (barberId && barberId !== 'any') {
      params = params.set('barber_id', barberId);
    }
    for (const sid of serviceIds) {
      params = params.append('service_ids', String(sid));
    }
    return this.http.get<AvailableSlotsResponse>(`${this.apiBaseUrl}/barbers/available-slots`, {
      params,
    });
  }

  createDirectBooking(
    booking: AppointmentBooking,
    availableBarbersForSlot: string[] = [],
    allEmployees: Employee[] = []
  ): Observable<DirectBookingResult> {
    const activeEmployees = allEmployees.filter((e) => e.active !== false);
    const sourceEmployees = activeEmployees.length > 0 ? activeEmployees : allEmployees;

    const offersAll = (emp: Employee, reqIds: number[]): boolean => {
      if (!reqIds.length) return true;
      if (!Array.isArray(emp.services) || emp.services.length === 0) return true;
      const set = new Set(emp.services.map((s) => Number(s.id)));
      return reqIds.every((id) => set.has(Number(id)));
    };

    const estimateDuration = (emp: Employee | undefined, reqIds: number[]): number => {
      if (!reqIds.length) return 30;
      if (!emp || !Array.isArray(emp.services)) return reqIds.length * 30;
      return reqIds.reduce((sum, sid) => {
        const match = emp.services.find((s) => Number(s.id) === Number(sid));
        return sum + (match?.duration || 30);
      }, 0);
    };

    const isGroup = Boolean(
      booking.peopleCount >= 2 && booking.persons && booking.persons.length >= 2
    );

    if (isGroup && booking.persons) {
      const baseMinutes = this.toMinutes(booking.time);
      const barberNextMin = new Map<string, number>();

      const items = booking.persons.map((person) => {
        const reqIds = person.serviceIds || [];
        let chosenBarberId =
          person.barberId && person.barberId !== 'any' ? person.barberId : '';

        if (!chosenBarberId) {
          const slotCandidates = availableBarbersForSlot
            .map((id) => sourceEmployees.find((e) => e.id === id))
            .filter((e): e is Employee => Boolean(e && offersAll(e, reqIds)));

          const allCandidates = sourceEmployees.filter((e) => offersAll(e, reqIds));
          const pool = slotCandidates.length > 0 ? slotCandidates : allCandidates;

          const freeAtBase = pool.find((e) => !barberNextMin.has(e.id));
          chosenBarberId =
            freeAtBase?.id ||
            pool[0]?.id ||
            availableBarbersForSlot[0] ||
            sourceEmployees[0]?.id ||
            '';
        }

        const emp = sourceEmployees.find((e) => e.id === chosenBarberId);
        const startMin = barberNextMin.get(chosenBarberId) ?? baseMinutes;
        const duration = estimateDuration(emp, reqIds);
        barberNextMin.set(chosenBarberId, startMin + duration);

        return {
          guest_name: person.guestName?.trim() || null,
          barber_id: chosenBarberId,
          start_time: `${this.fromMinutes(startMin)}:00`,
          service_ids: reqIds,
        };
      });

      const payload = {
        client_name: booking.name.trim(),
        client_phone: booking.phone.trim(),
        date: booking.date,
        source: 'website',
        notes: booking.notes?.trim() || null,
        phone_verification_token: booking.phoneVerificationToken || null,
        items,
      };

      return this.http
        .post<GroupReservationResponse>(`${this.apiBaseUrl}/reservations/group`, payload)
        .pipe(
          map((res) => {
            const firstRes = res.reservations?.[0];
            const barberNames = Array.from(
              new Set(
                (res.reservations || [])
                  .map((r) => {
                    const emp = sourceEmployees.find((e) => e.id === r.barber_id);
                    return emp ? `${emp.first_name} ${emp.last_name}`.trim() : '';
                  })
                  .filter(Boolean)
              )
            );
            return {
              reservationId: firstRes?.id,
              groupId: res.group_id,
              status: firstRes?.status || 'pending',
              assignedBarberName:
                barberNames.join(' · ') || booking.barberName || 'Equipo asignado',
            };
          })
        );
    }

    // Reserva individual
    const serviceIds =
      booking.persons?.[0]?.serviceIds && booking.persons[0].serviceIds.length > 0
        ? booking.persons[0].serviceIds
        : booking.services?.map((s) => s.id) || (booking.serviceId ? [booking.serviceId] : []);

    let barberId = booking.barberId && booking.barberId !== 'any' ? booking.barberId : '';
    if (!barberId) {
      const slotEmp = availableBarbersForSlot
        .map((id) => sourceEmployees.find((e) => e.id === id))
        .find((e) => e && offersAll(e, serviceIds));
      const fallbackEmp = sourceEmployees.find((e) => offersAll(e, serviceIds));
      barberId =
        slotEmp?.id ||
        availableBarbersForSlot[0] ||
        fallbackEmp?.id ||
        sourceEmployees[0]?.id ||
        '';
    }

    const assignedEmp = sourceEmployees.find((e) => e.id === barberId);
    const assignedBarberName = assignedEmp
      ? `${assignedEmp.first_name} ${assignedEmp.last_name}`.trim()
      : booking.barberName || 'Barbero asignado';

    const normalizedStart =
      booking.time.length === 5 ? `${booking.time}:00` : booking.time;

    const payload = {
      client_name: booking.name.trim(),
      client_phone: booking.phone.trim(),
      barber_id: barberId,
      date: booking.date,
      start_time: normalizedStart,
      service_ids: serviceIds,
      source: 'website',
      notes: booking.notes?.trim() || null,
      phone_verification_token: booking.phoneVerificationToken || null,
    };

    return this.http
      .post<ReservationResponse>(`${this.apiBaseUrl}/reservations`, payload)
      .pipe(
        map((res) => ({
          reservationId: res.id,
          status: res.status || 'pending',
          assignedBarberName,
        }))
      );
  }

  private toMinutes(hhmm: string): number {
    const [h, m] = String(hhmm || '').split(':').map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  private fromMinutes(total: number): string {
    const h = Math.floor(total / 60);
    const m = total % 60;
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
}
