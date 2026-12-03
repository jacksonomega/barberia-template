import { Component, signal, computed, ViewChild, ElementRef, AfterViewChecked, OnDestroy, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { QuickBookingModalComponent } from './components/quick-booking-modal/quick-booking-modal.component';
import { AppointmentBooking } from './models/appointment.model';
import { BusinessDataService } from '../services/business-data.service';
import { PhoneVerificationService } from '../services/phone-verification.service';

interface Message {
  role: 'user' | 'assistant';
  text: string;
  time: string;
  isTyping?: boolean;
  requiresConfirmation?: boolean;
  confirmationHandled?: boolean;
}

@Component({
  selector: 'app-chat',
  standalone: true,
  imports: [RouterLink, CommonModule, FormsModule, QuickBookingModalComponent],
  templateUrl: './chat.component.html',
  styleUrl: './chat.component.css',
})
export class ChatComponent implements AfterViewChecked, OnDestroy {
  @ViewChild('messagesEnd') messagesEnd!: ElementRef;

  readonly businessService = inject(BusinessDataService);
  readonly phoneVerification = inject(PhoneVerificationService);
  readonly b = this.businessService.business;

  readonly maxMessageLength = 800;
  readonly minCooldownSeconds = 2;

  isBookingModalOpen = signal(false);
  private lastPhoneVerificationToken = signal<string | null>(null);

  messages = signal<Message[]>([]);

  inputText = '';
  /** Campo trampa invisible (honeypot) que solo rellenan bots automatizados */
  honeypot = '';
  isTyping = signal(false);
  cooldownSeconds = signal(0);
  rateLimitMessage = signal<string | null>(null);
  conversationLimitReached = signal(false);

  private cooldownTimer: ReturnType<typeof setInterval> | null = null;
  private lastSentText = '';
  private lastSentAt = 0;

  constructor() {
    this.messages.set([
      {
        role: 'assistant',
        text: this.b().chatInitialMessage,
        time: this.getTime(),
      },
    ]);
  }

  ngOnDestroy() {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
  }

  // Detecta si el último mensaje del asistente requiere confirmación y aún no fue respondido
  readonly pendingConfirmationMessage = computed(() => {
    const msgs = this.messages();
    if (msgs.length === 0) return null;
    const lastMsg = msgs[msgs.length - 1];
    if (lastMsg.role === 'assistant' && lastMsg.requiresConfirmation && !lastMsg.confirmationHandled) {
      return lastMsg;
    }
    return null;
  });

  private shouldScroll = false;


  ngAfterViewChecked() {
    if (this.shouldScroll) {
      this.scrollToBottom();
      this.shouldScroll = false;
    }
  }

  private readonly chatApiUrl = 'https://barber-api.omega-studio.tech/api/chat/stream';
  private readonly visitorId = this.getOrCreateVisitorId();
  sessionId = this.generateId('conv');

  private generateId(prefix: string): string {
    const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
      : Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
    return `${prefix}_${rand}`;
  }

  private getOrCreateVisitorId(): string {
    const storageKey = 'barberia_visitor_id';
    try {
      if (typeof localStorage !== 'undefined') {
        const existing = localStorage.getItem(storageKey);
        if (existing && existing.trim().length >= 8) {
          return existing.trim();
        }
        const created = this.generateId('vis');
        localStorage.setItem(storageKey, created);
        return created;
      }
    } catch {
      // ignore storage errors in restricted contexts
    }
    return this.generateId('vis');
  }

  private startCooldown(seconds: number) {
    const secs = Math.max(1, Math.min(300, Math.ceil(seconds)));
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
    }
    this.cooldownSeconds.set(secs);
    this.cooldownTimer = setInterval(() => {
      const next = this.cooldownSeconds() - 1;
      if (next <= 0) {
        this.cooldownSeconds.set(0);
        this.rateLimitMessage.set(null);
        if (this.cooldownTimer) {
          clearInterval(this.cooldownTimer);
          this.cooldownTimer = null;
        }
      } else {
        this.cooldownSeconds.set(next);
      }
    }, 1000);
  }

  startNewConversation() {
    this.sessionId = this.generateId('conv');
    this.conversationLimitReached.set(false);
    this.rateLimitMessage.set(null);
    this.messages.set([
      {
        role: 'assistant',
        text: this.b().chatInitialMessage,
        time: this.getTime(),
      },
    ]);
  }

  async sendMessage(customText?: string) {
    // Bloquear si un bot rellenó el honeypot
    if (this.honeypot.trim()) return;

    const rawText = (customText !== undefined ? customText : this.inputText).trim();
    if (!rawText || this.isTyping() || this.cooldownSeconds() > 0) return;

    if (rawText.length > this.maxMessageLength) {
      this.rateLimitMessage.set(`El mensaje no puede superar los ${this.maxMessageLength} caracteres.`);
      return;
    }

    // Bloqueo rápido en cliente de duplicado idéntico en < 10 segundos
    const normalized = rawText.toLowerCase().replace(/\s+/g, ' ');
    const nowMs = Date.now();
    if (normalized === this.lastSentText && (nowMs - this.lastSentAt) < 10_000) {
      this.rateLimitMessage.set('Ya acabas de enviar ese mismo mensaje. Espera unos segundos.');
      this.startCooldown(5);
      return;
    }

    const text = rawText;
    this.lastSentText = normalized;
    this.lastSentAt = nowMs;
    this.rateLimitMessage.set(null);

    // Marcar cualquier confirmación previa pendiente como gestionada
    this.messages.update(msgs =>
      msgs.map(m => (m.requiresConfirmation && !m.confirmationHandled ? { ...m, confirmationHandled: true } : m))
    );

    this.messages.update(msgs => [...msgs, { role: 'user', text, time: this.getTime() }]);
    if (customText === undefined) {
      this.inputText = '';
    }
    this.shouldScroll = true;
    this.isTyping.set(true);

    try {
      if (this.businessService.isMock()) {
        // En modo mock simulamos respuesta local contextual para no depender del backend
        await new Promise(resolve => setTimeout(resolve, 600));
        const mockResult = this.getMockBotReply(text);

        this.messages.update(msgs => [
          ...msgs,
          {
            role: 'assistant',
            text: mockResult.text,
            time: this.getTime(),
            requiresConfirmation: mockResult.requiresConfirmation,
            confirmationHandled: false,
          }
        ]);
        return;
      }

      const verificationToken =
        this.lastPhoneVerificationToken() || this.phoneVerification.getVerificationToken() || undefined;

      const response = await fetch(this.chatApiUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          visitor_id: this.visitorId,
          conversation_id: this.sessionId,
          sessionId: this.sessionId,
          chatInput: text,
          message: text,
          website: this.honeypot,
          ...(verificationToken ? { phone_verification_token: verificationToken } : {})
        })
      });

      if (!response.ok) {
        let serverDetail = '';
        try {
          const errJson = await response.json();
          serverDetail = typeof errJson?.detail === 'string' ? errJson.detail : '';
        } catch {
          // ignore parse errors
        }

        if (response.status === 429) {
          const retryHeader = Number(response.headers.get('Retry-After'));
          const retrySec = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 15;
          const msg = serverDetail || `Has enviado demasiados mensajes. Espera ${retrySec} segundos para continuar.`;
          this.rateLimitMessage.set(msg);
          if (msg.toLowerCase().includes('conversación') || msg.toLowerCase().includes('conversation')) {
            this.conversationLimitReached.set(true);
          } else {
            this.startCooldown(retrySec);
          }
          this.messages.update(msgs => [...msgs, {
            role: 'assistant',
            text: msg,
            time: this.getTime()
          }]);
          return;
        }

        if (response.status === 400 && serverDetail) {
          this.rateLimitMessage.set(serverDetail);
          this.messages.update(msgs => [...msgs, {
            role: 'assistant',
            text: serverDetail,
            time: this.getTime()
          }]);
          return;
        }

        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const textData = await response.text();
      let botReply = '';
      let requiresConfirmation = false;

      try {
        const parsed = JSON.parse(textData);
        // Soporta array [ { "output": { "mensaje": "...", "requiere_confirmacion": boolean } } ]
        // u objeto directo { "output": { "mensaje": "...", "requiere_confirmacion": boolean } }
        const item = Array.isArray(parsed) ? parsed[0] : parsed;

        if (item && typeof item === 'object') {
          const output = (typeof item.output === 'object' && item.output !== null) ? item.output : item;
          botReply = typeof item.output === 'string'
            ? item.output
            : (output.mensaje || output.message || output.text || output.output || '');
          requiresConfirmation = !!(output.requiere_confirmacion ?? output.requiereConfirmacion ?? item.requiere_confirmacion);
        } else if (typeof item === 'string') {
          botReply = item;
        }
      } catch (e) {
        botReply = textData;
      }

      if (!botReply) {
        botReply = 'Lo siento, no pude procesar la respuesta. Por favor intenta de nuevo.';
      }

      this.messages.update(msgs => [
        ...msgs,
        {
          role: 'assistant',
          text: botReply,
          time: this.getTime(),
          requiresConfirmation,
          confirmationHandled: false,
        }
      ]);

      this.startCooldown(this.minCooldownSeconds);
      console.log('[Asistente]:', botReply, '| Requiere confirmación:', requiresConfirmation);
    } catch (error) {
      console.error('Error al contactar con el agente AI:', error);
      this.messages.update(msgs => [...msgs, {
        role: 'assistant',
        text: 'Lo siento, hay problemas de conexión con el servidor. Inténtalo de nuevo más tarde.',
        time: this.getTime()
      }]);
    } finally {
      this.isTyping.set(false);
      this.shouldScroll = true;
    }
  }

  private getMockBotReply(input: string): { text: string; requiresConfirmation?: boolean } {
    const lower = input.toLowerCase();
    const biz = this.b();

    if (
      lower.includes('reserva grupal') ||
      lower.includes('con los siguientes datos') ||
      lower.includes('registrar mi cita') ||
      (lower.includes('fecha y hora') && lower.includes('teléfono'))
    ) {
      return {
        text: `¡Perfecto! Hemos recibido y registrado los datos de tu reserva en **${biz.fullName}**:\n\n` +
              `• **Cita registrada y confirmada** en nuestro calendario.\n` +
              `• Tu estilista y puesto estarán preparados a la hora indicada.\n\n` +
              `Te esperamos puntualmente. Si necesitas hacer cualquier modificación, puedes avisarnos por aquí o llamarnos al **${biz.contactPhone}**. ¡Muchas gracias!`
      };
    }

    if (lower.includes('hola') || lower.includes('buenas') || lower.includes('hey')) {
      return {
        text: `¡Hola! Bienvenido a **${biz.fullName}**. Ofrecemos atención especializada para varones de cualquier edad. ¿En qué podemos ayudarte hoy? Puedes consultar nuestros servicios (duración 20–30 min), tarifas o reservar tu cita.`
      };
    }

    if (lower.includes('cita') || lower.includes('reservar') || lower.includes('turno') || lower.includes('agendar')) {
      return {
        text: `¡Estupendo! Puedes pulsar en el botón **"Reservar Cita"** para abrir el formulario y elegir tu servicio. También puedes escribirnos o llamarnos directamente al **${biz.contactPhone}**.`
      };
    }

    if (lower.includes('precio') || lower.includes('cuanto') || lower.includes('cuánto') || lower.includes('tarifa') || lower.includes('costo') || lower.includes('servicio')) {
      return {
        text: `En **${biz.fullName}** disponemos de servicios especializados con una duración aproximada de 20 a 30 minutos (atención para varones de cualquier edad):\n` +
              `• **Corte degradado a Navaja**: 10€\n` +
              `• **Corte degradado a cero**: 9€\n` +
              `• **Corte de pelo con forma**: 9€\n` +
              `• **Corte de pelo a tijera**: 9€\n` +
              `• **Corte rapado a maquina**: 6€\n` +
              `• **Niños menores de 10 años**: 8€\n` +
              `• **Afeitar la barba**: 6€ / **Formar la barba**: 7€\n` +
              `• **Corte degradado y barba**: 15€\n` +
              `• **Alisado de pelo**: 12€ | **Lavar cabeza**: 2€ | **Solo peinar**: 3€\n\n` +
              `¿Deseas que te reservemos turno para alguno de ellos?`
      };
    }

    if (lower.includes('edad') || lower.includes('sexo') || lower.includes('niño') || lower.includes('niños') || lower.includes('chico') || lower.includes('hombre')) {
      return {
        text: `En **${biz.fullName}** atendemos a **varones de cualquier edad** (niños menores de 10 años a 8€, jóvenes y adultos).`
      };
    }

    if (lower.includes('dónde') || lower.includes('donde') || lower.includes('ubicacion') || lower.includes('ubicación') || lower.includes('direccion') || lower.includes('dirección')) {
      const cleanAddress = biz.contactAddressHtml.replace(/<br>/g, ', ');
      return {
        text: `Nos encontramos en **${cleanAddress}**. También puedes llamarnos o escribirnos al **${biz.contactPhone}**.`
      };
    }

    if (lower.includes('horario') || lower.includes('hora') || lower.includes('abierto')) {
      const cleanSchedule = biz.contactScheduleHtml.replace(/<br>/g, '. ');
      return {
        text: `Nuestro horario en **${biz.fullName}** es: **${cleanSchedule}**.`
      };
    }

    if (lower.includes('higiene') || lower.includes('seguridad') || lower.includes('desinfe')) {
      return {
        text: `En **${biz.fullName}** la higiene es absoluta: lamas monouso esterilizadas para cada cliente, desinfección por ultrasonido y toallas higienizadas al vapor.`
      };
    }

    if (lower.includes('gracias') || lower.includes('perfecto') || lower.includes('genial')) {
      return {
        text: `¡Un placer ayudarte! Te esperamos pronto en **${biz.fullName}**.`
      };
    }

    return {
      text: `Entendido. En **${biz.fullName}** estamos a tu disposición. Puedes consultarnos por nuestros servicios, horarios o agendar tu cita pulsando en **"Reservar Cita"**.`
    };
  }

  handleConfirmation(msg: Message, action: 'Aceptar' | 'Rechazar') {
    if (this.isTyping()) return;
    msg.confirmationHandled = true;
    this.messages.update(msgs => [...msgs]);
    this.sendMessage(action);
  }

  onKeyDown(event: KeyboardEvent) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      this.sendMessage();
    }
  }

  private scrollToBottom() {
    try {
      this.messagesEnd.nativeElement.scrollIntoView({ behavior: 'smooth' });
    } catch { }
  }

  private getTime(): string {
    return new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  formatText(text: string): string {
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  get quickReplies() {
    return this.b().chatQuickReplies;
  }

  sendQuick(text: string) {
    if (text.includes('Reservar')) {
      this.openBookingModal();
      return;
    }
    this.inputText = text;
    this.sendMessage();
  }

  openBookingModal() {
    this.isBookingModalOpen.set(true);
  }

  closeBookingModal() {
    this.isBookingModalOpen.set(false);
  }

  onBookingConfirmed(booking: AppointmentBooking) {
    if (booking.phoneVerificationToken) {
      this.lastPhoneVerificationToken.set(booking.phoneVerificationToken);
    } else {
      const storedToken = this.phoneVerification.getVerificationToken(booking.phone);
      if (storedToken) {
        this.lastPhoneVerificationToken.set(storedToken);
      }
    }

    // Si son 2 o más personas, enviar formato de reserva grupal estructurado para el agente/n8n
    if (booking.peopleCount >= 2 && booking.persons && booking.persons.length >= 2) {
      let dateStr = booking.date;
      if (booking.date && booking.date.includes('-')) {
        const [y, m, d] = booking.date.split('-');
        if (y && m && d) {
          dateStr = `${d}/${m}/${y}`;
        }
      }

      const personsDetails = booking.persons.map((p, idx) => {
        const personName = p.guestName?.trim() || (idx === 0 ? booking.name : `Persona ${idx + 1}`);
        const servicesList = p.services && p.services.length > 0
          ? p.services.map(s => s.name).join(', ')
          : (p.serviceIds && p.serviceIds.length > 0 ? `Servicios IDs: ${p.serviceIds.join(', ')}` : 'Sin servicio');
        const barberName = p.barberName || 'Cualquier barbero disponible';

        return `  ${idx + 1}. ${personName}: Servicios: ${servicesList} | Barbero: ${barberName}`;
      }).join('\n');

      const userPrompt =
`Hola, quiero hacer una reserva grupal para ${booking.peopleCount} personas:
- Cliente titular: ${booking.name}
- Teléfono: ${booking.phone}
- Fecha y hora deseada: ${dateStr} a las ${booking.time}${booking.notes ? `\n- Notas: ${booking.notes}` : ''}
- Detalle por persona:
${personsDetails}`;

      this.sendMessage(userPrompt);
      return;
    }

    // Formato estándar para 1 persona (mantenido idéntico al actual)
    let formattedDate = booking.date;
    if (booking.date) {
      const [year, month, day] = booking.date.split('-').map(Number);
      const dateObj = new Date(year, month - 1, day);
      const localized = dateObj.toLocaleDateString('es-ES', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
      formattedDate = localized.charAt(0).toUpperCase() + localized.slice(1);
    }

    const peopleText = booking.peopleCount === 1 ? '1 persona' : `${booking.peopleCount} personas`;
    const hasMultipleServices = !!(booking.services && booking.services.length > 1);
    const servicesLabel = hasMultipleServices ? 'Servicios' : 'Servicio';
    const serviceInfo = hasMultipleServices
      ? booking.services!.map(s => `${s.name} (${s.price}€)`).join(' + ') + ` (Total: ${booking.servicePrice}€)`
      : (booking.servicePrice ? `${booking.serviceName} (${booking.servicePrice}€)` : booking.serviceName);

    const barberInfo = booking.barberName && booking.barberName !== 'Cualquier barbero disponible'
      ? booking.barberName
      : 'Cualquier barbero disponible';

    const userPrompt =
`Hola, me gustaría reservar una cita en la barbería con los siguientes datos:

• Nombre: ${booking.name}
• Teléfono de contacto: ${booking.phone}
• Cantidad de personas: ${peopleText}
• ${servicesLabel}: ${serviceInfo}
• Barbero preferido: ${barberInfo}
• Fecha y hora: ${formattedDate} a las ${booking.time}h${booking.notes ? `\n• Comentarios adicionales: ${booking.notes}` : ''}

¿Podrías registrar mi cita y confirmarme la disponibilidad, por favor? ¡Muchas gracias!`;

    // Envía el mensaje con la IA como si lo hubiera escrito el usuario
    this.sendMessage(userPrompt);
  }
}

