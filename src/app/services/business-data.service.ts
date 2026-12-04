import { Injectable, computed, inject, effect, PLATFORM_ID, signal } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Meta, Title } from '@angular/platform-browser';
import { CompanyService } from './company.service';
import { BarberServicesService } from './barber-services.service';
import { EmployeeService } from './employee.service';
import { BarberBusinessData } from '../mock/business-data.interface';
import { CompanyWebConfig, DEFAULT_WEB_CONFIG, WebThemePreset } from '../shared/models/company.model';

const THEME_PALETTES: Record<
  WebThemePreset,
  { accent: string; dark: string; light: string; ink: string; subtle: string; shadow: string }
> = {
  crimson: {
    accent: '#E8262B',
    dark: '#B81C20',
    light: '#FF4A4F',
    ink: '#FFFFFF',
    subtle: 'rgba(232, 38, 43, 0.35)',
    shadow: '0 8px 28px rgba(232, 38, 43, 0.35)',
  },
  gold: {
    accent: '#D4A853',
    dark: '#B08532',
    light: '#E8C57B',
    ink: '#0B0B0D',
    subtle: 'rgba(212, 168, 83, 0.35)',
    shadow: '0 8px 28px rgba(212, 168, 83, 0.30)',
  },
  copper: {
    accent: '#C87A4B',
    dark: '#9E5A31',
    light: '#DF9B72',
    ink: '#FFFFFF',
    subtle: 'rgba(200, 122, 75, 0.35)',
    shadow: '0 8px 28px rgba(200, 122, 75, 0.30)',
  },
  emerald: {
    accent: '#10B981',
    dark: '#059669',
    light: '#34D399',
    ink: '#0B0B0D',
    subtle: 'rgba(16, 185, 129, 0.35)',
    shadow: '0 8px 28px rgba(16, 185, 129, 0.30)',
  },
  minimal: {
    accent: '#E4E4E7',
    dark: '#A1A1AA',
    light: '#FFFFFF',
    ink: '#0B0B0D',
    subtle: 'rgba(228, 228, 231, 0.28)',
    shadow: '0 8px 28px rgba(255, 255, 255, 0.16)',
  },
};

@Injectable({
  providedIn: 'root',
})
export class BusinessDataService {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly titleService = inject(Title);
  private readonly metaService = inject(Meta);
  private readonly companyService = inject(CompanyService);
  private readonly barberServicesService = inject(BarberServicesService);
  private readonly employeeService = inject(EmployeeService);

  readonly isBrowser = isPlatformBrowser(this.platformId);

  // Señales reactivas directamente de la API
  readonly company = this.companyService.company;
  readonly apiServices = this.barberServicesService.services;
  readonly apiEmployees = this.employeeService.employees;

  readonly isMock = signal<boolean>(false).asReadonly();

  readonly webConfig = computed<CompanyWebConfig>(() => {
    const raw = this.company()?.web_config;
    return {
      ...DEFAULT_WEB_CONFIG,
      ...(raw || {}),
    };
  });

  // Datos actuales del negocio calculados reactivamente desde la API
  readonly business = computed<BarberBusinessData>(() => {
    const c = this.company();
    const wc = this.webConfig();
    const rawName = (c.name || 'Barbería Shop').trim();
    const fullName = rawName;
    const nameParts = rawName.split(/\s+/).filter(Boolean);
    const brandName = nameParts.length > 1 ? nameParts.slice(0, -1).join(' ') : rawName;
    const brandAccent = nameParts.length > 1 ? nameParts[nameParts.length - 1] : '';

    const address = (c.address || 'Av. de Marcial Llorente, 114 LC 6, 28696 Pelayos de la Presa, Madrid').trim();
    const contactAddressHtml = address.includes(',')
      ? address.replace(/, /g, '<br>')
      : address;

    // Horario obtenido de la API
    const rawHours = c.business_hours || 'Martes a Domingo de 09:30 a 14:00 y de 16:30 a 20:30\nLunes Descanso';
    const contactScheduleHtml = rawHours.replace(/\n/g, '<br>');

    const annualCalendar = c.annual_calendar || 'Todo el año salvo festivos';

    let igUrl = (c.instagram || 'www.instagram.com/goldbarbery/').trim();
    if (igUrl && !igUrl.startsWith('http://') && !igUrl.startsWith('https://')) {
      igUrl = 'https://' + igUrl;
    }

    let igHandle = (c.instagram || '').trim();
    igHandle = igHandle
      .replace(/^https?:\/\//, '')
      .replace(/^www\./, '')
      .replace(/^instagram\.com\//, '')
      .replace(/\/$/, '');
    if (igHandle && !igHandle.startsWith('@')) {
      igHandle = '@' + igHandle;
    }
    if (!igHandle) igHandle = '@goldbarbery';

    // Teléfono de la API
    const rawPhone = (c.phone || '632779183').replace(/\D/g, '');
    const cleanPhone = rawPhone.length === 9 ? `+34 ${rawPhone.substring(0, 3)} ${rawPhone.substring(3, 5)} ${rawPhone.substring(5, 7)} ${rawPhone.substring(7, 9)}` : `+34 ${rawPhone}`;
    const cleanPhoneNumeric = rawPhone.startsWith('34') ? rawPhone : `34${rawPhone}`;
    const whatsappUrl = `https://wa.me/${cleanPhoneNumeric}?text=${encodeURIComponent('Hola ' + fullName + ', quiero reservar una cita')}`;
    const googleMapsUrl = c.google_maps_url || 'https://maps.app.goo.gl/f4jM1hR9sZawkeFe8';
    const googleMapsIframeUrl = this.buildGoogleMapsEmbedUrl(fullName, address, googleMapsUrl);

    const cityOrArea = this.extractCityFromAddress(address);

    // Servicios mapeados en tiempo real desde la API
    const mappedServices = this.apiServices().map((s) => {
      let icon = 'scissors';
      const n = s.name.toLowerCase();
      if (n.includes('navaja') || n.includes('afeitar')) icon = 'razor';
      else if (n.includes('barba')) icon = 'barber';
      else if (n.includes('lavar')) icon = 'bolt';
      else if (n.includes('alisado')) icon = 'palette';
      else if (n.includes('niño') || n.includes('peinar')) icon = 'crown';

      return {
        icon,
        name: s.name,
        desc: s.service || `${s.name} con acabados profesionales y máxima precisión.`,
        duration: '20–30 min',
        price: s.price,
      };
    });

    // Tarifas mapeadas desde la API
    const mappedPricing = this.apiServices().map((s) => ({
      name: s.name,
      price: s.price,
      popular: s.name.toLowerCase().includes('combo') || s.name.toLowerCase().includes('corte degradado y'),
    }));

    // Barberos mapeados en tiempo real desde la API
    const mappedBarbers = this.apiEmployees().map((emp, idx) => ({
      name: `${emp.first_name || ''} ${emp.last_name || ''}`.trim() || 'Barbero Especialista',
      role: 'Barbero Especialista',
      img: emp.avatar || (idx === 0 ? '/barber-carlos.webp' : '/barber-miguel.webp'),
      specialties: emp.services?.length ? emp.services.map((sv) => sv.name) : ['Degradado a Navaja', 'Fade a Cero', 'Formar Barba'],
      instagram: igHandle,
    }));

    return {
      id: 'real-quarter',
      isMock: false,
      brandName,
      brandAccent,
      fullName,
      heroLabel: `Barbería · Varones de cualquier edad · ${cityOrArea}`,
      tagline: wc.hero_subtitle?.trim() || `Tu estilo, nuestra pasión · ${cityOrArea}`,
      heroDescription: wc.about_text?.trim() || `Especialistas en cortes masculinos, degradados a navaja y a cero, diseño de barba y cuidado personal. Te esperamos en ${address}.`,
      heroStats: [
        { num: 'Pelayos', label: 'de la Presa' },
        { num: `${mappedServices.length}`, label: 'Servicios Disponibles' },
        { num: 'M–D', label: 'Martes a Domingo' },
      ],
      whatsappNumber: cleanPhone,
      whatsappUrl,
      aboutLabel: 'Nuestra Filosofía',
      aboutTitle: `Conoce ${fullName}`,
      aboutHighlight: fullName,
      aboutSubtitle: `Ubicados en ${address}. Atención exclusiva y personalizada para varones de cualquier edad en un ambiente profesional y cercano.`,
      aboutCards: [
        {
          title: 'Varones de Cualquier Edad',
          desc: 'Desde los más pequeños (cortes niños menores de 10 años) hasta jóvenes y adultos. Nos adaptamos a cada estilo con paciencia y máxima técnica.',
          icon: 'image',
        },
        {
          title: 'Degradados a Navaja & Cero',
          desc: 'Maestría en degradados rasurados a navaja clásica o al cero, con difuminados limpios, contornos milimétricos y acabados duraderos.',
          icon: 'cut',
        },
        {
          title: 'Arreglo & Formación de Barba',
          desc: 'Afeitado tradicional con toalla caliente, rasurado a máquina o diseño y formación de barba con perfilado simétrico de mejillas y cuello.',
          icon: 'badge',
        },
        {
          title: 'Tarifas Transparentes & Justas',
          desc: `Catálogo de servicios completo y claro desde 2€ (lavar cabeza) hasta combinados de 15€, siempre con la máxima calidad y dedicación.`,
          icon: 'paint',
        },
      ],
      servicesSectionSubtitle:
        'Servicios ejecutados con instrumental esterilizado, dedicación y atención al detalle en Pelayos de la Presa.',
      services: mappedServices,
      videoTitle: `Vive la Experiencia en ${fullName}`,
      videoSubtitle: `Descubre el ambiente, la técnica y la pasión por el detalle en ${address}.`,
      videoEmbedUrl: 'https://www.youtube-nocookie.com/embed/2ouwxkl53T0?rel=0',
      videoWatchUrl: c.youtube || 'https://youtube.com/@goldbarbery',
      videoIframeTitle: `${fullName} - Vídeo Demostrativo`,
      videoFooterPrompt: '¿Preparado para un corte con identidad propia y asesoría profesional?',
      videoFooterPhone: cleanPhone,
      videoFooterInstagram: igHandle,
      hygieneSubtitle: `En ${fullName} aplicamos protocolos rigurosos de higiene y desinfección para tu total seguridad y confort.`,
      pricingSubtitle: 'Tarifas oficiales sincronizadas en tiempo real con nuestra plataforma.',
      pricing: mappedPricing,
      teamSubtitle: 'Profesionales apasionados por la barbería clásica y las últimas tendencias.',
      barbers: mappedBarbers.length > 0 ? mappedBarbers : [
        {
          name: 'Jackson Almeida Echevarría',
          role: 'Barbero Especialista',
          img: '/barber-carlos.webp',
          specialties: ['Degradado a Navaja', 'Fade a Cero', 'Formar Barba'],
          instagram: igHandle,
        },
      ],
      testimonials: [
        {
          name: 'Manuel Godoy Elvira',
          rating: 5,
          text: 'Muy buena barbería, yo solo voy a esta, nunca me han cortado el pelo mal, muy expertos y rápidos. 5 ⭐',
          date: 'Google Maps · Hace un año',
          avatar: 'MG',
        },
        {
          name: 'Edgar Pitarch V.',
          rating: 5,
          text: 'Trato genial, buen corte y buen precio 👌',
          date: 'Google Maps · Hace 5 meses',
          avatar: 'EP',
        },
        {
          name: 'Fernando Sánchez Camacho',
          rating: 5,
          text: 'Peluquería espectacular, buen trato, buenos cortes y buenos precios, estoy encantado con el servicio, el corte y el trato',
          date: 'Google Maps · Hace 2 años',
          avatar: 'FS',
        },
        {
          name: 'JR DC',
          rating: 4,
          text: 'Peluquería de pueblo , bien , limpio y ameno el personal,  precio buenos , hay que ayudar a los nuevos emprendedores',
          date: 'Google Maps · Hace 4 meses',
          avatar: 'JR',
        },
      ],
      socialInstagramText: `Síguenos en ${igHandle} y Reserva por WhatsApp`,
      socialPhone: cleanPhone,
      contactAddressHtml,
      contactPhone: cleanPhone,
      contactPhoneClean: cleanPhoneNumeric,
      contactInstagramHandle: igHandle,
      contactInstagramUrl: igUrl,
      contactScheduleHtml,
      annualCalendar,
      facebookUrl: c.facebook || 'https://facebook.com/goldbarbery',
      youtubeUrl: c.youtube || 'https://youtube.com/@goldbarbery',
      googleMapsUrl,
      googleMapsIframeUrl,
      googleMapsTitle: `Ubicación de ${fullName} en ${address}`,
      footerTagline: `${address} · Horario: ${rawHours.replace(/\n/g, ' · ')} · Tel: ${cleanPhone}`,
      footerCopyText: `${fullName} · ${cityOrArea} · Todos los derechos reservados`,
      floatingButtonAriaLabel: `Abrir asistente IA de ${fullName}`,
      chatInitialMessage: `¡Hola! Soy el asistente virtual de **${fullName}** en ${address}.\n\n` +
        `• **Horario:** ${rawHours.replace(/\n/g, ' | ')}.\n` +
        `• **WhatsApp / Teléfono:** ${cleanPhone}.\n` +
        `• **Servicios:** ${mappedServices.length} opciones disponibles.\n\n¿En qué te puedo asesorar o qué servicio deseas reservar?`,
      chatAssistantName: `Asistente ${fullName}`,
      chatSidebarLocation: address,
      chatQuickReplies: [
        'Reservar Cita',
        'Servicios y Precios',
        'Horarios',
        `WhatsApp (${cleanPhone})`,
      ],
      mockPublicServices: [],
      mockEmployees: [],
    };
  });

  constructor() {
    if (this.isBrowser) {
      effect(() => {
        const c = this.company();
        const b = this.business();
        const wc = this.webConfig();
        if (c && c.name) {
          const pageTitle = `${c.name} · ${c.address || 'Reserva tu cita online'}`;
          this.titleService.setTitle(pageTitle);
          this.metaService.updateTag({ name: 'description', content: b.heroDescription });
          this.metaService.updateTag({ property: 'og:title', content: pageTitle });
          this.metaService.updateTag({ property: 'og:description', content: b.heroDescription });
          if (wc.hero_image_url) {
            this.metaService.updateTag({ property: 'og:image', content: wc.hero_image_url });
          }
          this.upsertBarberShopJsonLd(c.name, c.address, b.contactPhone, c.business_hours, [
            b.contactInstagramUrl,
            b.facebookUrl,
            b.youtubeUrl,
          ].filter((u): u is string => Boolean(u)));
        }
      });

      effect(() => {
        const wc = this.webConfig();
        const preset = THEME_PALETTES[wc.theme_preset] ?? THEME_PALETTES.crimson;
        const root = document.documentElement.style;
        root.setProperty('--red', preset.accent);
        root.setProperty('--red-dark', preset.dark);
        root.setProperty('--gold', preset.accent);
        root.setProperty('--gold-light', preset.light);
        root.setProperty('--gold-dark', preset.dark);
        root.setProperty('--accent', preset.accent);
        root.setProperty('--accent-ink', preset.ink);
        root.setProperty('--border', preset.accent);
        root.setProperty('--border-subtle', preset.subtle);
        root.setProperty('--gradient-gold', `linear-gradient(90deg, ${preset.accent} 0%, ${preset.dark} 100%)`);
        root.setProperty('--shadow-gold', preset.shadow);
        root.setProperty('--card-border', preset.accent);
      });
    }
  }

  private buildGoogleMapsEmbedUrl(
    businessName: string,
    address: string,
    googleMapsUrl?: string,
  ): string {
    const cleanAddress = (address || '')
      .replace(/\b(?:LC|LOC|LOCAL|PISO|PTA|PUERTA|ESC|ESCALERA)\s*\.?\s*[A-Z0-9-]+\b/gi, '')
      .replace(/\s*,\s*,+/g, ', ')
      .replace(/\s{2,}/g, ' ')
      .replace(/\s+,/g, ',')
      .replace(/^,\s*|,\s*$/g, '')
      .trim();

    let placeTitle = (businessName || '').trim();
    const rawMapsUrl = (googleMapsUrl || '').trim();

    if (rawMapsUrl) {
      const placeMatch = /\/maps\/place\/([^/?#]+)/i.exec(rawMapsUrl);
      if (placeMatch?.[1]) {
        try {
          const decoded = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
          if (decoded) {
            placeTitle = decoded;
          }
        } catch {
          // conservar el nombre del negocio si la URL no decodifica cleanly
        }
      }
    }

    let query = '';
    if (placeTitle && cleanAddress) {
      query = cleanAddress.toLowerCase().startsWith(placeTitle.toLowerCase())
        ? cleanAddress
        : `${placeTitle}, ${cleanAddress}`;
    } else if (rawMapsUrl) {
      const coordMatch =
        /!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/.exec(rawMapsUrl) ||
        /@(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(rawMapsUrl) ||
        /[?&]q=(-?\d+(?:\.\d+)?),(-?\d+(?:\.\d+)?)/.exec(rawMapsUrl);
      if (coordMatch) {
        query = `${coordMatch[1]},${coordMatch[2]}`;
      }
    }

    if (!query) {
      query = cleanAddress || address || placeTitle;
    }

    return `https://maps.google.com/maps?q=${encodeURIComponent(query)}&hl=es&z=17&output=embed`;
  }

  private extractCityFromAddress(address: string): string {
    const parts = address
      .split(',')
      .map((p) => p.replace(/^\d{4,5}\s+/, '').trim())
      .filter(Boolean);
    if (parts.length >= 2) {
      return parts[parts.length - 2];
    }
    return parts[0] || 'Barbería';
  }

  private upsertBarberShopJsonLd(
    name: string,
    address: string,
    telephone: string,
    openingHours: string,
    sameAs: string[],
  ): void {
    if (typeof document === 'undefined') return;
    const scriptId = 'barbershop-jsonld';
    let script = document.getElementById(scriptId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.type = 'application/ld+json';
      script.id = scriptId;
      document.head.appendChild(script);
    }
    const schema = {
      '@context': 'https://schema.org',
      '@type': 'BarberShop',
      name,
      telephone,
      address: {
        '@type': 'PostalAddress',
        streetAddress: address,
      },
      openingHours: openingHours ? openingHours.replace(/\n/g, '; ') : undefined,
      sameAs: sameAs.length > 0 ? sameAs : undefined,
    };
    script.textContent = JSON.stringify(schema);
  }
}
