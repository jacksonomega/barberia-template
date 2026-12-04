import { Component, inject as angularInject, PLATFORM_ID, afterNextRender } from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterOutlet } from '@angular/router';
import { inject as injectAnalytics } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { CompanyService } from './services/company.service';
import { EmployeeService } from './services/employee.service';
import { BarberServicesService } from './services/barber-services.service';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet],
  template: `<router-outlet />`,
  styles: [`
    :host { display: block; }
  `]
})
export class App {
  private readonly platformId = angularInject(PLATFORM_ID);

  constructor() {
    const hasHttp = Boolean(angularInject(HttpClient, { optional: true }));
    const companyService = hasHttp ? angularInject(CompanyService, { optional: true }) : null;
    const employeeService = hasHttp ? angularInject(EmployeeService, { optional: true }) : null;
    const barberServicesService = hasHttp
      ? angularInject(BarberServicesService, { optional: true })
      : null;

    if (isPlatformBrowser(this.platformId)) {
      injectAnalytics();
      injectSpeedInsights();
    }

    afterNextRender(() => {
      if (companyService && employeeService && barberServicesService) {
        companyService.loadCompany(true).subscribe();
        employeeService.loadEmployees(true).subscribe();
        barberServicesService.loadServices(true).subscribe();
      }
    });
  }
}
