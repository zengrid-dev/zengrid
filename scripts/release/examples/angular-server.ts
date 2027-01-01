import 'zone.js/node';
import '@angular/compiler';
import { renderApplication, provideServerRendering } from '@angular/platform-server';
import { bootstrapApplication } from '@angular/platform-browser';
import { Orders, providers } from './app.js';
const html = await renderApplication(
  (context) => bootstrapApplication(Orders, { providers: [...providers, provideServerRendering()] }, context),
  { document: '<html><head></head><body><app-orders></app-orders></body></html>', url: '/' }
);
console.log('HTML_START' + html);
