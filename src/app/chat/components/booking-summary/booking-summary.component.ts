import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';

export interface PersonSummaryItem {
  label: string;
  services: { id: number; name: string; price: number }[];
  barberName: string;
}

@Component({
  selector: 'app-booking-summary',
  standalone: true,
  imports: [CommonModule],
  template: `
    <div class="summary-card">
      <div class="summary-header">
        <span class="summary-badge">Resumen de Cita</span>
        <div class="summary-total" *ngIf="effectivePrice > 0">
          <span class="total-label">Total estimado:</span>
          <span class="total-price">{{ totalPrice | currency:'EUR':'symbol':'1.2-2' }}</span>
        </div>
      </div>

      <div class="summary-grid">
        <!-- MULTI-PERSON BREAKDOWN (peopleCount >= 2) -->
        <ng-container *ngIf="peopleCount >= 2 && personsSummary && personsSummary.length > 1; else singlePersonSummary">
          <!-- FECHA Y HORA -->
          <div class="summary-item" *ngIf="date || time">
            <span class="item-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
            </span>
            <div>
              <p class="item-label">Fecha y Hora</p>
              <p class="item-value">
                {{ date ? (date | date:'dd/MM/yyyy') : 'Fecha pendiente' }}
                {{ time ? '· ' + time + 'h' : '' }}
              </p>
            </div>
          </div>

          <!-- DETALLE POR PERSONA (LISTA COMPACTA DE UNA LÍNEA POR PERSONA) -->
          <div class="summary-item summary-services-item">
            <span class="item-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path>
                <circle cx="9" cy="7" r="4"></circle>
                <path d="M23 21v-2a4 4 0 0 0-3-3.87"></path>
                <path d="M16 3.13a4 4 0 0 1 0 7.75"></path>
              </svg>
            </span>
            <div class="services-content">
              <p class="item-label">Detalle por Persona ({{ personsSummary.length }} personas)</p>
              <div class="compact-persons-list">
                <div class="compact-person-line" *ngFor="let ps of personsSummary">
                  <strong class="compact-person-label">{{ ps.label }}:</strong>
                  <span class="compact-services-text" *ngIf="ps.services.length > 0">
                    {{ formatServicesText(ps.services) }}
                  </span>
                  <span class="compact-missing-badge" *ngIf="ps.services.length === 0">
                    Falta elegir servicio
                  </span>
                  <span class="compact-sep">·</span>
                  <span class="compact-barber-text">{{ ps.barberName }}</span>
                </div>
              </div>
            </div>
          </div>
        </ng-container>

        <!-- SINGLE PERSON SUMMARY (peopleCount === 1) -->
        <ng-template #singlePersonSummary>
          <div class="summary-item summary-services-item" *ngIf="services.length > 0 || serviceName">
            <span class="item-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <circle cx="6" cy="6" r="3"></circle>
                <circle cx="6" cy="18" r="3"></circle>
                <line x1="20" y1="4" x2="8.12" y2="15.88"></line>
                <line x1="14.47" y1="14.48" x2="20" y2="20"></line>
                <line x1="8.12" y1="8.12" x2="12" y2="12"></line>
              </svg>
            </span>
            <div class="services-content">
              <p class="item-label">{{ services.length > 1 ? 'Servicios (' + services.length + ')' : 'Servicio' }}</p>
              <ng-container *ngIf="services.length > 1; else singleService">
                <div class="services-chips-wrap">
                  <span class="service-chip" *ngFor="let s of services">
                    {{ s.name }} <strong class="chip-price">({{ s.price }}€)</strong>
                  </span>
                </div>
              </ng-container>
              <ng-template #singleService>
                <p class="item-value">{{ serviceName || (services[0]?.name) }}</p>
              </ng-template>
            </div>
          </div>

          <div class="summary-item" *ngIf="barberName">
            <span class="item-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M6 3h12l-2 18H8L6 3z"></path>
                <line x1="6" y1="8" x2="18" y2="8"></line>
                <line x1="6" y1="14" x2="18" y2="14"></line>
              </svg>
            </span>
            <div>
              <p class="item-label">Barbero</p>
              <p class="item-value">{{ barberName }}</p>
            </div>
          </div>

          <div class="summary-item" *ngIf="date || time">
            <span class="item-icon">
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect>
                <line x1="16" y1="2" x2="16" y2="6"></line>
                <line x1="8" y1="2" x2="8" y2="6"></line>
                <line x1="3" y1="10" x2="21" y2="10"></line>
              </svg>
            </span>
            <div>
              <p class="item-label">Fecha y Hora</p>
              <p class="item-value">
                {{ date ? (date | date:'dd/MM/yyyy') : 'Fecha pendiente' }}
                {{ time ? '· ' + time + 'h' : '' }}
              </p>
            </div>
          </div>
        </ng-template>
      </div>

      <div class="confirmation-notice">
        <span class="notice-icon" aria-hidden="true">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
            <circle cx="12" cy="12" r="10"></circle>
            <polyline points="12 6 12 12 16 14"></polyline>
          </svg>
        </span>
        <span>
          <strong>Confirmación previa:</strong> recibirás un enlace por WhatsApp 1h 30m antes de tu cita con 30 minutos para confirmar asistencia.
        </span>
      </div>
    </div>
  `,
  styles: [`
    .summary-card {
      background: var(--bg-card, #121216);
      border: 1px solid var(--line-default, rgba(255, 255, 255, 0.14));
      border-radius: 8px;
      padding: 14px 16px;
      margin-top: 4px;
      box-shadow: none;
    }
    .summary-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 12px;
      padding-bottom: 8px;
      border-bottom: 1px solid var(--line-subtle, rgba(255, 255, 255, 0.08));
      gap: 8px;
      flex-wrap: wrap;
    }
    .summary-badge {
      font-size: 0.7rem;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      font-weight: 700;
      color: var(--text-secondary, #D4D4D8);
    }
    .summary-total {
      display: flex;
      align-items: baseline;
      gap: 6px;
    }
    .total-label {
      font-size: 0.75rem;
      color: var(--text-muted, #9A9AA2);
    }
    .total-price {
      font-size: 1.1rem;
      font-weight: 700;
      color: #FFFFFF;
      font-family: var(--font-display, serif);
      font-variant-numeric: tabular-nums;
    }
    .summary-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px 16px;
    }
    @media (max-width: 480px) {
      .summary-grid {
        grid-template-columns: 1fr;
      }
    }
    .confirmation-notice {
      margin-top: 12px;
      padding: 10px 12px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid var(--line-subtle, rgba(255, 255, 255, 0.08));
      border-left: 2px solid var(--accent, #E8262B);
      display: flex;
      align-items: flex-start;
      gap: 8px;
      font-size: 0.75rem;
      line-height: 1.45;
      color: var(--text-secondary, #D4D4D8);
    }
    .confirmation-notice strong {
      color: #FFFFFF;
      font-weight: 600;
    }
    .notice-icon {
      color: var(--accent, #E8262B);
      display: inline-flex;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .summary-item {
      display: flex;
      align-items: flex-start;
      gap: 8px;
    }
    .summary-services-item {
      grid-column: 1 / -1;
    }
    .item-icon {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      color: #FFFFFF;
      flex-shrink: 0;
      margin-top: 2px;
    }
    .services-content {
      display: flex;
      flex-direction: column;
      gap: 4px;
      width: 100%;
    }
    .item-label {
      font-size: 0.68rem;
      text-transform: uppercase;
      color: var(--text-muted, #5A5550);
      margin: 0;
      line-height: 1.1;
    }
    .item-value {
      font-size: 0.82rem;
      font-weight: 600;
      color: var(--text-primary, #F5F0E8);
      margin: 0;
      line-height: 1.2;
    }
    .services-chips-wrap {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      margin-top: 2px;
    }
    .service-chip {
      display: inline-flex;
      align-items: center;
      gap: 4px;
      padding: 3px 8px;
      background: rgba(255, 255, 255, 0.08);
      border: 1px solid rgba(255, 255, 255, 0.18);
      border-radius: 6px;
      font-size: 0.76rem;
      color: var(--text-primary, #F5F0E8);
    }
    .chip-price {
      color: #FFFFFF;
      font-weight: 700;
    }
    .compact-persons-list {
      display: flex;
      flex-direction: column;
      gap: 6px;
      margin-top: 4px;
      width: 100%;
    }
    .compact-person-line {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 6px;
      padding: 6px 10px;
      background: rgba(255, 255, 255, 0.03);
      border-radius: 6px;
      border-left: 2px solid var(--red, #E8262B);
      font-size: 0.8rem;
      line-height: 1.35;
    }
    .compact-person-label {
      color: #FFFFFF;
      font-weight: 700;
    }
    .compact-services-text {
      color: var(--text-primary, #F5F0E8);
    }
    .compact-missing-badge {
      font-size: 0.74rem;
      color: #EF4444;
      background: rgba(239, 68, 68, 0.15);
      padding: 1px 6px;
      border-radius: 4px;
      font-weight: 600;
    }
    .compact-sep {
      color: var(--text-muted, #71717A);
      font-size: 0.75rem;
    }
    .compact-barber-text {
      color: var(--text-secondary, #A09880);
      font-size: 0.76rem;
    }
  `]
})
export class BookingSummaryComponent {
  @Input() serviceName = '';
  @Input() servicePrice = 0;
  @Input() services: { id: number; name: string; price: number }[] = [];
  @Input() barberName = '';
  @Input() date = '';
  @Input() time = '';
  @Input() peopleCount = 1;
  @Input() personsSummary: PersonSummaryItem[] = [];
  @Input() totalPriceOverride?: number;

  formatServicesText(services: { id: number; name: string; price: number }[]): string {
    if (!services || services.length === 0) return '';
    return services.map(s => `${s.name} (${s.price}€)`).join(', ');
  }

  get effectivePrice(): number {
    if (typeof this.totalPriceOverride === 'number') {
      return this.totalPriceOverride;
    }
    if (this.services && this.services.length > 0) {
      return this.services.reduce((sum, s) => sum + (s.price || 0), 0);
    }
    return this.servicePrice || 0;
  }

  get totalPrice(): number {
    if (typeof this.totalPriceOverride === 'number') {
      return this.totalPriceOverride;
    }
    return this.effectivePrice * (this.peopleCount || 1);
  }
}
