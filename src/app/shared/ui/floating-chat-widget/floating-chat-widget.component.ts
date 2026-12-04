import {
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  OnDestroy,
  Output,
  PLATFORM_ID,
  ViewChild,
  AfterViewChecked,
  computed,
  inject,
  signal,
} from '@angular/core';
import { CommonModule, isPlatformBrowser } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { BusinessDataService } from '../../../services/business-data.service';
import { PhoneVerificationService } from '../../../services/phone-verification.service';

interface WidgetMessage {
  role: 'user' | 'assistant';
  text: string;
  time: string;
  requiresConfirmation?: boolean;
  confirmationHandled?: boolean;
}

@Component({
  selector: 'app-floating-chat-widget',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <!-- Botón flotante para abrir el asistente de dudas -->
    @if (!isOpen) {
      <button
        type="button"
        class="fcw-fab"
        id="floating-chat-btn"
        aria-label="Abrir asistente de dudas"
        (click)="openDrawer()"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
             stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
          <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
        </svg>
        <span class="fcw-fab__label">Asistente IA</span>
      </button>
    }

    <!-- Cajón flotante del asistente IA -->
    @if (isOpen) {
      <div class="fcw-mobile-backdrop" (click)="closeDrawer()" aria-hidden="true"></div>
      <aside
        class="fcw-drawer"
        id="floating-chat-drawer"
        role="dialog"
        aria-modal="false"
        aria-label="Asistente de dudas"
      >
        <header class="fcw-header">
          <div class="fcw-header__info">
            <div class="fcw-avatar">
              <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>
              </svg>
            </div>
            <div class="fcw-header__text">
              <p class="fcw-title" [title]="b().chatAssistantName">{{ b().chatAssistantName }}</p>
              <p class="fcw-status"><span class="fcw-dot"></span> En línea<span class="fcw-status-extra"> · Respuesta inmediata</span></p>
            </div>
          </div>

          <div class="fcw-header__actions">
            <button
              type="button"
              class="kd-ui-btn kd-ui-btn--accent-outline kd-ui-btn--sm"
              (click)="triggerBooking()"
              id="fcw-book-btn"
            >
              Reservar
            </button>
            <a
              [routerLink]="['/chat']"
              class="kd-ui-icon-btn fcw-expand-btn"
              title="Abrir chat en pantalla completa"
              aria-label="Abrir chat en pantalla completa"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <polyline points="15 3 21 3 21 9"/>
                <polyline points="9 21 3 21 3 15"/>
                <line x1="21" y1="3" x2="14" y2="10"/>
                <line x1="3" y1="21" x2="10" y2="14"/>
              </svg>
            </a>
            <button
              type="button"
              class="kd-ui-icon-btn"
              (click)="closeDrawer()"
              aria-label="Cerrar asistente"
              id="fcw-close-btn"
            >
              <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18"/>
                <line x1="6" y1="6" x2="18" y2="18"/>
              </svg>
            </button>
          </div>
        </header>

        <div class="fcw-messages">
          @for (msg of messages(); track $index) {
            <div class="fcw-row" [class.user]="msg.role === 'user'" [class.bot]="msg.role === 'assistant'">
              <div class="fcw-bubble" [class.user]="msg.role === 'user'" [class.bot]="msg.role === 'assistant'">
                <div class="fcw-text" [innerHTML]="formatText(msg.text)"></div>

                @if (msg.requiresConfirmation && !msg.confirmationHandled) {
                  <div class="fcw-confirm-row">
                    <button
                      type="button"
                      class="kd-ui-btn kd-ui-btn--primary kd-ui-btn--sm"
                      (click)="handleConfirmation(msg, 'Aceptar')"
                      [disabled]="isTyping()"
                    >
                      Aceptar
                    </button>
                    <button
                      type="button"
                      class="kd-ui-btn kd-ui-btn--outline kd-ui-btn--sm"
                      (click)="handleConfirmation(msg, 'Rechazar')"
                      [disabled]="isTyping()"
                    >
                      Rechazar
                    </button>
                  </div>
                }

                <span class="fcw-time">{{ msg.time }}</span>
              </div>
            </div>
          }

          @if (isTyping()) {
            <div class="fcw-row bot">
              <div class="fcw-bubble bot fcw-typing">
                <span></span><span></span><span></span>
              </div>
            </div>
          }
          <div #messagesEnd></div>
        </div>

        <div class="fcw-chips">
          @if (pendingConfirmationMessage(); as confMsg) {
            <button type="button" class="fcw-chip confirm" (click)="handleConfirmation(confMsg, 'Aceptar')" [disabled]="isTyping()">
              Aceptar
            </button>
            <button type="button" class="fcw-chip" (click)="handleConfirmation(confMsg, 'Rechazar')" [disabled]="isTyping()">
              Rechazar
            </button>
          } @else {
            @for (chip of quickDoubts; track chip) {
              <button type="button" class="fcw-chip" (click)="sendMessage(chip)" [disabled]="isTyping() || cooldownSeconds() > 0">
                {{ chip }}
              </button>
            }
          }
        </div>

        <div class="fcw-input-wrap">
          @if (rateLimitMessage() || cooldownSeconds() > 0 || conversationLimitReached()) {
            <div class="fcw-rate-banner">
              <span>{{ rateLimitMessage() || ('Espera ' + cooldownSeconds() + 's...') }}</span>
              @if (conversationLimitReached()) {
                <button type="button" class="fcw-reset-btn" (click)="startNewConversation()">Nueva</button>
              }
            </div>
          }

          <!-- Honeypot invisible anti-bots -->
          <input
            type="text"
            name="website"
            [(ngModel)]="honeypot"
            tabindex="-1"
            autocomplete="off"
            aria-hidden="true"
            style="position:absolute;left:-9999px;opacity:0;width:1px;height:1px;pointer-events:none;"
          />

          <div class="fcw-input-row">
            <input
              type="text"
              [(ngModel)]="inputText"
              (keydown.enter)="onEnter($event)"
              [attr.maxlength]="maxMessageLength"
              placeholder="Escribe tu duda..."
              class="fcw-input"
              id="fcw-input"
              [disabled]="isTyping() || cooldownSeconds() > 0 || conversationLimitReached()"
            />
            <button
              type="button"
              class="fcw-send"
              (click)="sendMessage()"
              [disabled]="!inputText.trim() || isTyping() || cooldownSeconds() > 0 || conversationLimitReached()"
              aria-label="Enviar duda"
              id="fcw-send-btn"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"
                   stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="22" y1="2" x2="11" y2="13"/>
                <polygon points="22 2 15 22 11 13 2 9 22 2"/>
              </svg>
            </button>
          </div>
        </div>
      </aside>
    }
  `,
  styles: [`
    :host { display: block; }

    .fcw-fab {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 950;
      display: inline-flex;
      align-items: center;
      gap: 9px;
      padding: 10px 18px;
      border-radius: 8px;
      background: var(--bg-base, #0B0B0D);
      color: #FFFFFF;
      font-family: var(--font-display);
      font-weight: 600;
      font-size: 0.92rem;
      letter-spacing: -0.015em;
      border: 1px solid var(--accent, #E8262B);
      box-shadow: 0 10px 28px rgba(0, 0, 0, 0.55);
      cursor: pointer;
      transition: background-color 0.2s ease, color 0.2s ease, border-color 0.2s ease;
    }

    .fcw-fab:hover {
      background: var(--accent, #E8262B);
      color: var(--accent-ink, #FFFFFF);
    }

    .fcw-drawer {
      position: fixed;
      bottom: 24px;
      right: 24px;
      z-index: 9995;
      width: min(400px, calc(100vw - 24px));
      height: min(560px, calc(100dvh - 108px));
      background: var(--bg-base, #0B0B0D);
      border: 1px solid var(--line-default, rgba(255, 255, 255, 0.14));
      border-top: 2px solid var(--accent, #E8262B);
      border-radius: 8px;
      box-shadow: 0 24px 60px rgba(0, 0, 0, 0.8);
      display: flex;
      flex-direction: column;
      overflow: hidden;
      overscroll-behavior: contain;
      animation: fcwSlideUp 0.2s ease-out;
    }

    .fcw-mobile-backdrop {
      display: none;
    }

    @keyframes fcwSlideUp {
      from { opacity: 0; transform: translateY(10px); }
      to { opacity: 1; transform: translateY(0); }
    }

    .fcw-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding: 12px 14px;
      background: var(--bg-card, #121216);
      border-bottom: 1px solid var(--line-subtle, rgba(255, 255, 255, 0.08));
    }

    .fcw-header__info {
      display: flex;
      align-items: center;
      gap: 10px;
      flex: 1 1 auto;
      min-width: 0;
      overflow: hidden;
    }

    .fcw-header__text {
      min-width: 0;
      flex: 1;
      overflow: hidden;
    }

    .fcw-avatar {
      width: 32px;
      height: 32px;
      border-radius: 6px;
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid var(--line-default, rgba(255, 255, 255, 0.14));
      color: var(--accent, #E8262B);
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
    }

    .fcw-title {
      margin: 0;
      font-family: var(--font-display);
      font-size: 0.92rem;
      font-weight: 700;
      color: #FFFFFF;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .fcw-status {
      margin: 2px 0 0;
      font-size: 0.7rem;
      color: var(--text-muted, #9A9AA2);
      display: flex;
      align-items: center;
      gap: 5px;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
    }

    .fcw-dot {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: #22C55E;
    }

    .fcw-header__actions {
      display: flex;
      align-items: center;
      gap: 6px;
      flex-shrink: 0;
    }

    .fcw-messages {
      flex: 1;
      overflow-y: auto;
      overscroll-behavior: contain;
      -webkit-overflow-scrolling: touch;
      touch-action: pan-y;
      padding: 14px;
      display: flex;
      flex-direction: column;
      gap: 10px;
    }

    .fcw-messages::-webkit-scrollbar {
      width: 4px;
    }

    .fcw-messages::-webkit-scrollbar-thumb {
      background: #2A2A30;
      border-radius: 0;
    }

    .fcw-row { display: flex; }
    .fcw-row.user { justify-content: flex-end; }
    .fcw-row.bot { justify-content: flex-start; }

    .fcw-bubble {
      max-width: 85%;
      padding: 10px 13px;
      border-radius: 8px;
      font-size: 0.84rem;
      line-height: 1.48;
    }

    .fcw-bubble.bot {
      background: var(--bg-card, #121216);
      border: 1px solid var(--line-subtle, rgba(255, 255, 255, 0.08));
      color: var(--text-secondary, #D4D4D8);
    }

    .fcw-bubble.user {
      background: var(--accent-tint, rgba(232, 38, 43, 0.1));
      border: 1px solid var(--accent-border, rgba(232, 38, 43, 0.45));
      color: #FFFFFF;
    }

    .fcw-time {
      display: block;
      margin-top: 4px;
      font-size: 0.64rem;
      color: var(--text-muted, #9A9AA2);
      text-align: right;
      font-variant-numeric: tabular-nums;
    }

    .fcw-confirm-row {
      display: flex;
      gap: 8px;
      margin-top: 8px;
      flex-wrap: wrap;
    }

    .fcw-typing {
      display: inline-flex;
      gap: 4px;
      padding: 12px 14px;
    }

    .fcw-typing span {
      width: 6px;
      height: 6px;
      border-radius: 50%;
      background: var(--text-muted, #9A9AA2);
      animation: fcwDot 1.2s infinite ease-in-out;
    }
    .fcw-typing span:nth-child(2) { animation-delay: 0.2s; }
    .fcw-typing span:nth-child(3) { animation-delay: 0.4s; }

    @keyframes fcwDot {
      0%, 80%, 100% { opacity: 0.3; transform: scale(0.8); }
      40% { opacity: 1; transform: scale(1); }
    }

    .fcw-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      padding: 10px 12px;
      border-top: 1px solid var(--line-subtle, rgba(255, 255, 255, 0.08));
      background: var(--bg-base, #0B0B0D);
    }

    .fcw-chip {
      white-space: nowrap;
      padding: 5px 10px;
      border-radius: 6px;
      border: 1px solid var(--line-default, rgba(255, 255, 255, 0.14));
      background: var(--bg-card, #121216);
      color: var(--text-secondary, #D4D4D8);
      font-size: 0.72rem;
      font-weight: 500;
      cursor: pointer;
      transition: border-color 0.18s ease, color 0.18s ease, background-color 0.18s ease;
    }

    .fcw-chip:hover:not(:disabled) {
      border-color: var(--accent, #E8262B);
      color: #FFFFFF;
    }

    .fcw-chip.confirm {
      background: var(--accent, #E8262B);
      border-color: var(--accent, #E8262B);
      color: var(--accent-ink, #FFFFFF);
      font-weight: 600;
    }

    .fcw-input-wrap {
      padding: 10px 12px 12px;
      background: var(--bg-card, #121216);
      border-top: 1px solid var(--line-subtle, rgba(255, 255, 255, 0.08));
    }

    .fcw-rate-banner {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
      margin-bottom: 8px;
      padding: 6px 10px;
      border-radius: 6px;
      background: rgba(245, 158, 11, 0.1);
      border: 1px solid rgba(245, 158, 11, 0.32);
      color: #FBBF24;
      font-size: 0.72rem;
    }

    .fcw-reset-btn {
      padding: 3px 8px;
      border-radius: 6px;
      border: 1px solid rgba(245, 158, 11, 0.45);
      background: rgba(245, 158, 11, 0.16);
      color: #FDE68A;
      font-size: 0.7rem;
      font-weight: 600;
      cursor: pointer;
    }

    .fcw-input-row {
      display: flex;
      gap: 8px;
      align-items: center;
    }

    .fcw-input {
      flex: 1;
      padding: 9px 12px;
      border-radius: 6px;
      border: 1px solid var(--line-default, rgba(255, 255, 255, 0.14));
      background: var(--bg-base, #0B0B0D);
      color: #FFFFFF;
      font-size: 0.84rem;
      outline: none;
      transition: border-color 0.18s ease;
    }

    .fcw-input:focus {
      border-color: var(--accent, #E8262B);
    }

    .fcw-input::placeholder {
      color: var(--text-muted, #9A9AA2);
    }

    .fcw-send {
      width: 36px;
      height: 36px;
      border-radius: 6px;
      border: 1px solid var(--accent, #E8262B);
      background: var(--accent, #E8262B);
      color: var(--accent-ink, #FFFFFF);
      display: flex;
      align-items: center;
      justify-content: center;
      cursor: pointer;
      flex-shrink: 0;
      transition: background-color 0.18s ease, border-color 0.18s ease;
    }

    .fcw-send:hover:not(:disabled) {
      background: var(--red-dark, #B81C20);
      border-color: var(--red-dark, #B81C20);
    }

    .fcw-send:disabled {
      opacity: 0.38;
      cursor: not-allowed;
    }

    @media (max-width: 640px) {
      .fcw-fab {
        bottom: 18px;
        right: 18px;
        padding: 9px 15px;
      }
      .fcw-mobile-backdrop {
        display: block;
        position: fixed;
        inset: 0;
        z-index: 9990;
        background: rgba(5, 5, 7, 0.85);
        overscroll-behavior: contain;
        touch-action: none;
      }
      .fcw-drawer {
        top: 0;
        left: 0;
        right: 0;
        bottom: 0;
        transform: none;
        width: 100%;
        max-width: none;
        height: 100dvh;
        max-height: 100dvh;
        border-radius: 0;
        border-left: none;
        border-right: none;
        border-bottom: none;
        animation: none;
      }
      .fcw-header {
        padding: max(12px, env(safe-area-inset-top)) 14px 12px;
      }
      .fcw-expand-btn,
      .fcw-status-extra {
        display: none;
      }
      .fcw-input-wrap {
        padding-bottom: max(12px, env(safe-area-inset-bottom));
      }
    }
  `],
})
export class FloatingChatWidgetComponent implements AfterViewChecked, OnDestroy {
  @ViewChild('messagesEnd') messagesEnd?: ElementRef;

  readonly businessService = inject(BusinessDataService);
  readonly phoneVerification = inject(PhoneVerificationService);
  private readonly platformId = inject(PLATFORM_ID);
  readonly b = this.businessService.business;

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

  @Output() openChange = new EventEmitter<boolean>();
  @Output() openBooking = new EventEmitter<void>();

  readonly maxMessageLength = 800;
  readonly minCooldownSeconds = 2;
  readonly quickDoubts: string[] = [
    'Horarios y ubicación',
    'Precios y duración',
    '¿Atendéis niños?',
    'Cambiar o cancelar cita',
  ];

  messages = signal<WidgetMessage[]>([
    {
      role: 'assistant',
      text: '¡Hola! Pregúntame cualquier duda sobre servicios, horarios o tu cita.',
      time: this.getTime(),
    },
  ]);

  inputText = '';
  honeypot = '';
  isTyping = signal(false);
  cooldownSeconds = signal(0);
  rateLimitMessage = signal<string | null>(null);
  conversationLimitReached = signal(false);

  private cooldownTimer: ReturnType<typeof setInterval> | null = null;
  private lastSentText = '';
  private lastSentAt = 0;
  private shouldScroll = false;

  private readonly chatApiUrl = 'https://barber-api.omega-studio.tech/api/chat/stream';
  private readonly visitorId = this.getOrCreateVisitorId();
  private sessionId = this.generateId('conv');

  readonly pendingConfirmationMessage = computed(() => {
    const msgs = this.messages();
    if (!msgs.length) return null;
    const last = msgs[msgs.length - 1];
    return last.role === 'assistant' && last.requiresConfirmation && !last.confirmationHandled
      ? last
      : null;
  });

  @HostListener('document:keydown.escape')
  onEscape() {
    if (this.isOpen) {
      this.closeDrawer();
    }
  }

  ngAfterViewChecked() {
    if (this.shouldScroll && this.messagesEnd) {
      try {
        this.messagesEnd.nativeElement.scrollIntoView({ behavior: 'smooth' });
      } catch {
        // ignore scroll errors
      }
      this.shouldScroll = false;
    }
  }

  ngOnDestroy() {
    if (this.cooldownTimer) {
      clearInterval(this.cooldownTimer);
      this.cooldownTimer = null;
    }
    this.syncBodyScrollLock(false);
  }

  private syncBodyScrollLock(open: boolean) {
    if (!isPlatformBrowser(this.platformId) || typeof document === 'undefined') return;
    if (open && window.innerWidth <= 640) {
      if (this.previousBodyOverflow === null) {
        this.previousBodyOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
      }
    } else if (this.previousBodyOverflow !== null) {
      document.body.style.overflow = this.previousBodyOverflow;
      this.previousBodyOverflow = null;
    }
  }

  openDrawer() {
    this.openChange.emit(true);
    this.shouldScroll = true;
  }

  closeDrawer() {
    this.openChange.emit(false);
  }

  triggerBooking() {
    this.closeDrawer();
    this.openBooking.emit();
  }

  startNewConversation() {
    this.sessionId = this.generateId('conv');
    this.conversationLimitReached.set(false);
    this.rateLimitMessage.set(null);
    this.messages.set([
      {
        role: 'assistant',
        text: 'Conversación reiniciada. ¿En qué más te puedo ayudar?',
        time: this.getTime(),
      },
    ]);
  }

  onEnter(event: Event) {
    event.preventDefault();
    this.sendMessage();
  }

  handleConfirmation(msg: WidgetMessage, action: 'Aceptar' | 'Rechazar') {
    if (this.isTyping()) return;
    msg.confirmationHandled = true;
    this.messages.update((msgs) => [...msgs]);
    this.sendMessage(action);
  }

  async sendMessage(customText?: string) {
    if (this.honeypot.trim()) return;

    const rawText = (customText !== undefined ? customText : this.inputText).trim();
    if (!rawText || this.isTyping() || this.cooldownSeconds() > 0) return;

    if (rawText.length > this.maxMessageLength) {
      this.rateLimitMessage.set(`El mensaje no puede superar ${this.maxMessageLength} caracteres.`);
      return;
    }

    const normalized = rawText.toLowerCase().replace(/\s+/g, ' ');
    const nowMs = Date.now();
    if (normalized === this.lastSentText && nowMs - this.lastSentAt < 10_000) {
      this.rateLimitMessage.set('Ya enviaste ese mismo mensaje. Espera unos segundos.');
      this.startCooldown(5);
      return;
    }

    this.lastSentText = normalized;
    this.lastSentAt = nowMs;
    this.rateLimitMessage.set(null);

    this.messages.update((msgs) =>
      msgs.map((m) =>
        m.requiresConfirmation && !m.confirmationHandled ? { ...m, confirmationHandled: true } : m
      )
    );
    this.messages.update((msgs) => [...msgs, { role: 'user', text: rawText, time: this.getTime() }]);
    if (customText === undefined) {
      this.inputText = '';
    }
    this.shouldScroll = true;
    this.isTyping.set(true);

    try {
      const verificationToken = this.phoneVerification.getVerificationToken() || undefined;
      const response = await fetch(this.chatApiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          visitor_id: this.visitorId,
          conversation_id: this.sessionId,
          sessionId: this.sessionId,
          chatInput: rawText,
          message: rawText,
          website: this.honeypot,
          ...(verificationToken ? { phone_verification_token: verificationToken } : {}),
        }),
      });

      if (!response.ok) {
        let serverDetail = '';
        try {
          const errJson = await response.json();
          serverDetail = typeof errJson?.detail === 'string' ? errJson.detail : '';
        } catch {
          // ignore
        }

        if (response.status === 429) {
          const retryHeader = Number(response.headers.get('Retry-After'));
          const retrySec = Number.isFinite(retryHeader) && retryHeader > 0 ? retryHeader : 15;
          const msg = serverDetail || `Demasiados mensajes. Espera ${retrySec} segundos.`;
          this.rateLimitMessage.set(msg);
          if (msg.toLowerCase().includes('conversación') || msg.toLowerCase().includes('conversation')) {
            this.conversationLimitReached.set(true);
          } else {
            this.startCooldown(retrySec);
          }
          this.messages.update((msgs) => [...msgs, { role: 'assistant', text: msg, time: this.getTime() }]);
          return;
        }

        if (response.status === 400 && serverDetail) {
          this.rateLimitMessage.set(serverDetail);
          this.messages.update((msgs) => [...msgs, { role: 'assistant', text: serverDetail, time: this.getTime() }]);
          return;
        }

        throw new Error(`HTTP ${response.status}`);
      }

      const textData = await response.text();
      let botReply = '';
      let requiresConfirmation = false;

      try {
        const parsed = JSON.parse(textData);
        const item = Array.isArray(parsed) ? parsed[0] : parsed;
        if (item && typeof item === 'object') {
          const output = typeof item.output === 'object' && item.output !== null ? item.output : item;
          botReply =
            typeof item.output === 'string'
              ? item.output
              : output.mensaje || output.message || output.text || output.output || '';
          requiresConfirmation = !!(
            output.requiere_confirmacion ?? output.requiereConfirmacion ?? item.requiere_confirmacion
          );
        } else if (typeof item === 'string') {
          botReply = item;
        }
      } catch {
        botReply = textData;
      }

      this.messages.update((msgs) => [
        ...msgs,
        {
          role: 'assistant',
          text: botReply || 'No pude procesar la respuesta. Inténtalo de nuevo.',
          time: this.getTime(),
          requiresConfirmation,
          confirmationHandled: false,
        },
      ]);
      this.startCooldown(this.minCooldownSeconds);
    } catch {
      this.messages.update((msgs) => [
        ...msgs,
        {
          role: 'assistant',
          text: 'Problemas de conexión en este momento. También puedes consultar nuestras dudas frecuentes o escribirnos por WhatsApp.',
          time: this.getTime(),
        },
      ]);
    } finally {
      this.isTyping.set(false);
      this.shouldScroll = true;
    }
  }

  formatText(text: string): string {
    return text
      .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
      .replace(/\n/g, '<br>');
  }

  private startCooldown(seconds: number) {
    const secs = Math.max(1, Math.min(300, Math.ceil(seconds)));
    if (this.cooldownTimer) clearInterval(this.cooldownTimer);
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

  private getTime(): string {
    return new Date().toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
  }

  private generateId(prefix: string): string {
    const rand =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID().replace(/-/g, '').slice(0, 16)
        : Math.random().toString(36).substring(2, 15) + Date.now().toString(36);
    return `${prefix}_${rand}`;
  }

  private getOrCreateVisitorId(): string {
    if (!isPlatformBrowser(this.platformId)) return this.generateId('vis');
    const storageKey = 'barberia_visitor_id';
    try {
      const existing = localStorage.getItem(storageKey);
      if (existing && existing.trim().length >= 8) return existing.trim();
      const created = this.generateId('vis');
      localStorage.setItem(storageKey, created);
      return created;
    } catch {
      return this.generateId('vis');
    }
  }
}
