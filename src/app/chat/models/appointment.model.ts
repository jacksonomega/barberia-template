export interface SelectedServiceItem {
  id: number;
  name: string;
  price: number;
}

export interface BookingPerson {
  guestName: string;        // opcional, ej. "Persona 1", "Hijo"
  serviceIds: number[];     // servicios seleccionados para esta persona (mínimo 1)
  barberId: string | null;  // null = "Cualquier Barbero"
  services?: SelectedServiceItem[];
  barberName?: string;
}

export interface AppointmentBooking {
  name: string;
  phone: string;
  peopleCount: number;
  serviceId: number;
  serviceName: string;
  servicePrice: number;
  services?: SelectedServiceItem[];
  barberId: string;
  barberName: string;
  date: string;
  time: string;
  notes?: string;
  persons?: BookingPerson[];
  phoneVerificationToken?: string;
  availableBarberIdsForSlot?: string[];
}
