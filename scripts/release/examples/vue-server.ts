import { renderToString } from 'vue/server-renderer';
import { app } from './app.js';
console.log(
  'HTML_START<html><head></head><body><div id="orders">' + await renderToString(app) + '</div></body></html>'
);
