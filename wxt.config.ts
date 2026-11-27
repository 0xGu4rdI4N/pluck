import { defineConfig } from 'wxt';

// Manifest settings live here; WXT generates manifest.json for Chrome (MV3).
export default defineConfig({
  manifest: {
    name: 'Pluck',
    description: 'Pluck the lines that matter from anything you read into notes that organise themselves.',
    permissions: ['storage', 'unlimitedStorage', 'contextMenus', 'sidePanel', 'activeTab', 'scripting'],
    // <all_urls> adds no new install warning (the content script already runs on all sites);
    // it lets Pluck read tab addresses and start itself in tabs that were open before install.
    host_permissions: ['<all_urls>'],
    action: { default_title: 'Open Pluck notes' },
    commands: {
      'toggle-capture': {
        suggested_key: { default: 'Alt+Shift+N' },
        description: 'Turn capture mode on/off (every selection gets added)',
      },
      'add-selection': {
        suggested_key: { default: 'Alt+Shift+M' },
        description: 'Add the current selection once',
      },
    },
  },
});
