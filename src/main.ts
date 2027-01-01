import { bootstrapApplication } from '@angular/platform-browser';
import { provideNgtRenderer } from 'angular-three/dom';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent, {
  providers: [provideNgtRenderer()]
}).catch((error) => console.error(error));
