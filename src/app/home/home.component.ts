import { Component, inject, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DomSanitizer } from '@angular/platform-browser';

// Shared models
import { NavLink } from '../shared/models';

// UI Components
import { NavbarComponent } from '../shared/ui/navbar/navbar.component';
import { TeamCardComponent } from '../shared/ui/team-card/team-card.component';
import { TestimonialCarouselComponent } from '../shared/ui/testimonial-carousel/testimonial-carousel.component';
import { FloatingChatWidgetComponent } from '../shared/ui/floating-chat-widget/floating-chat-widget.component';
import { QuickBookingModalComponent } from '../chat/components/quick-booking-modal/quick-booking-modal.component';

// Animation Directives
import { ScrollRevealDirective } from '../shared/animations/scroll-reveal.directive';

// Business Data Service
import { BusinessDataService } from '../services/business-data.service';

export interface AccordionServiceItem {
  name: string;
  priceLabel: string;
  duration: string;
  desc: string;
  popular?: boolean;
}

export interface HomeFaqItem {
  q: string;
  a: string;
}

@Component({
  selector: 'app-home',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    NavbarComponent,
    TeamCardComponent,
    TestimonialCarouselComponent,
    FloatingChatWidgetComponent,
    QuickBookingModalComponent,
    ScrollRevealDirective,
  ],
  templateUrl: './home.component.html',
  styleUrl: './home.component.css',
})
export class HomeComponent {
  readonly businessService = inject(BusinessDataService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly b = this.businessService.business;
  readonly wc = this.businessService.webConfig;

  readonly safeMapUrl = computed(() =>
    this.sanitizer.bypassSecurityTrustResourceUrl(this.b().googleMapsIframeUrl)
  );

  currentYear = new Date().getFullYear();

  /** Índice del servicio desplegado en el acordeón estilo Kings Domain (el primero abierto por defecto) */
  openServiceIndex = signal<number | null>(0);
  openFaqIndex = signal<number | null>(0);

  /** Estado del modal guiado de reserva directa y cajón flotante de dudas */
  isBookingModalOpen = signal(false);
  preselectedServiceName = signal<string | null>(null);
  isChatDrawerOpen = signal(false);

  readonly navLinks = computed<NavLink[]>(() => {
    const cfg = this.wc();
    const links: NavLink[] = [
      { label: 'Tradición', sectionId: 'nosotros' },
      { label: 'Estudio', sectionId: 'estudio' },
    ];
    if (cfg.show_services) links.push({ label: 'Servicios', sectionId: 'servicios' });
    links.push({ label: 'Higiene', sectionId: 'higiene' });
    if (cfg.show_team) links.push({ label: 'Equipo', sectionId: 'equipo' });
    links.push(
      { label: 'Dudas', sectionId: 'dudas' },
      { label: 'Contacto', sectionId: 'contacto' },
      { label: 'Reservar Cita', route: '/chat', isCta: true },
    );
    return links;
  });

  readonly faqItems = computed<HomeFaqItem[]>(() => {
    const biz = this.b();
    const cleanAddress = (biz.chatSidebarLocation || '').trim();
    const hoursClean = (biz.contactScheduleHtml || '').replace(/<br\s*\/?>/gi, ' · ');
    const minPrice = biz.services.length
      ? Math.min(...biz.services.map((s) => Number(s.price) || 0))
      : 6;
    const maxPrice = biz.services.length
      ? Math.max(...biz.services.map((s) => Number(s.price) || 0))
      : 15;

    return [
      {
        q: '¿Cómo funciona la reserva online y cuánto tarda?',
        a: 'En solo 3 pasos desde esta misma web: eliges servicio y barbero, seleccionas un día y una hora libre real en nuestra agenda, y confirmas tu móvil con un código gratuito de 6 dígitos que te llega al instante por WhatsApp.',
      },
      {
        q: '¿Cuál es vuestro horario y dónde está el salón?',
        a: `Nos encontramos en ${cleanAddress}. Nuestro horario habitual es: ${hoursClean} (${biz.annualCalendar || 'todo el año salvo festivos'}).`,
      },
      {
        q: '¿Cuánto duran los servicios y qué precios tenéis?',
        a: `Cada servicio tiene una duración estimada de 20 a 30 minutos (con tarifas transparentes desde ${minPrice}€ hasta ${maxPrice}€). Puedes desplegar cualquier servicio arriba y pulsar "Reservar Ahora" para llevarlo preseleccionado.`,
      },
      {
        q: '¿Atendéis a niños o puedo reservar para varias personas a la vez?',
        a: `Sí, atendemos a varones de cualquier edad (incluyendo tarifa especial infantil) y en el paso 1 de "Reservar Cita" puedes añadir hasta 4 personas eligiendo servicio y barbero para cada una.`,
      },
      {
        q: '¿Qué pasa si al final no puedo acudir o quiero cambiar mi hora?',
        a: `Recibirás un recordatorio automático por WhatsApp antes de tu cita (1h 30m antes) para confirmar asistencia en un toque o liberar el hueco si no puedes venir. También puedes avisarnos por WhatsApp al ${biz.contactPhone}.`,
      },
      {
        q: '¿Qué pasa si tengo otra duda específica?',
        a: `Puedes preguntársela al instante a nuestro Asistente IA haciendo clic en "¿Dudas? Asistente IA" abajo a la derecha sin salir de la página, o escribirnos directo por WhatsApp.`,
      },
    ];
  });

  /** Elementos del Marquee superior derivados directamente de la API */
  readonly topMarqueeItems = computed(() => {
    const biz = this.b();
    const serviceList = biz.services.map((s) => `${s.name} ${s.price}€`);
    const base = [
      biz.fullName,
      'Varones de Cualquier Edad',
      ...serviceList,
      `WhatsApp ${biz.whatsappNumber}`,
      biz.annualCalendar || 'Todo el año salvo festivos',
    ];
    return [...base, ...base];
  });

  /** Lista combinada de servicios y precios para el Acordeón Full-Width de Kings Domain */
  readonly accordionServices = computed<AccordionServiceItem[]>(() => {
    const biz = this.b();
    const svcMap = new Map<string, AccordionServiceItem>();

    for (const s of biz.services) {
      svcMap.set(s.name.toLowerCase(), {
        name: s.name,
        priceLabel: `${s.price}€`,
        duration: s.duration || '20–30 min',
        desc: s.desc,
      });
    }

    for (const p of biz.pricing) {
      const key = p.name.toLowerCase();
      if (!svcMap.has(key)) {
        svcMap.set(key, {
          name: p.name,
          priceLabel: `${p.price}€`,
          duration: '20–30 min',
          desc: `Servicio profesional de ${p.name.toLowerCase()} (20 a 30 min) para varones de cualquier edad en ${biz.fullName}.`,
          popular: p.popular,
        });
      } else if (p.popular) {
        const existing = svcMap.get(key)!;
        existing.popular = true;
      }
    }

    return Array.from(svcMap.values());
  });

  /** Especialidades en cuadrícula escalonada obtenidas de la API */
  get staggeredHighlights() {
    const list = this.b().services.slice(0, 7).map((s) => ({
      label: s.name.toUpperCase(),
      sectionId: 'servicios',
    }));
    return [
      ...list,
      { label: 'VARONES CUALQUIER EDAD', sectionId: 'estudio' },
    ];
  }

  get services() {
    return this.b().services;
  }

  get barbers() {
    return this.b().barbers;
  }

  get testimonials() {
    return this.b().testimonials;
  }

  get pricing() {
    return this.b().pricing;
  }

  openBookingModal(serviceName?: string): void {
    this.isChatDrawerOpen.set(false);
    this.preselectedServiceName.set(serviceName || null);
    this.isBookingModalOpen.set(true);
  }

  closeBookingModal(): void {
    this.isBookingModalOpen.set(false);
    this.preselectedServiceName.set(null);
  }

  openChatDrawer(): void {
    this.isBookingModalOpen.set(false);
    this.isChatDrawerOpen.set(true);
  }

  toggleServiceAccordion(index: number): void {
    this.openServiceIndex.update((curr) => (curr === index ? null : index));
  }

  toggleFaq(index: number): void {
    this.openFaqIndex.update((curr) => (curr === index ? null : index));
  }

  scrollToSection(id: string): void {
    const el = document.getElementById(id);
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }
}
