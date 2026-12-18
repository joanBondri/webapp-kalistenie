// App start-up and navigation between screens.

import { createEmptyDocument } from './schema.js';
import { createStorage } from './storage.js';
import { initUpdates } from './update.js';
import * as dataError from './screens/data-error.js';
import * as home from './screens/home.js';
import * as settings from './screens/settings.js';

const SCREENS = { home, settings };
const root = document.getElementById('app');

const app = {
  storage: createStorage(),
  doc: null,
  loadError: null,
  version: null,

  load() {
    const result = this.storage.load();
    this.doc = result.ok ? result.doc : null;
    this.loadError = result.ok ? null : result;
  },

  // Writes first, then updates memory: what is on screen is always what is on disk.
  commit(doc) {
    const result = this.storage.save(doc);
    if (result.ok) {
      this.doc = doc;
      this.loadError = null;
    }
    return result;
  },

  erase() {
    const result = this.storage.clear();
    if (result.ok) {
      this.doc = createEmptyDocument();
      this.loadError = null;
    }
    return result;
  },

  navigate(name) {
    const screen = this.loadError ? dataError : SCREENS[name] ?? home;
    root.replaceChildren(screen.render(this));
    window.scrollTo(0, 0);
  },

  versionLabel() {
    return this.version ? `Version ${this.version}` : '';
  },
};

app.load();
app.navigate('home');

initUpdates({
  banner: document.getElementById('update-banner'),
  reloadButton: document.getElementById('update-reload'),
  onVersion(version) {
    app.version = version;
    for (const el of document.querySelectorAll('[data-version]')) el.textContent = app.versionLabel();
  },
});
