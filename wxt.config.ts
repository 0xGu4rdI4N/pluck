import { defineConfig } from 'wxt';

// Manifest settings live here; WXT generates manifest.json for Chrome (MV3).
export default defineConfig({
  manifest: {
    name: 'Pluck',
    description: 'Pluck the lines that matter from anything you read into notes that organise themselves.',
    permissions: ['storage', 'unlimitedStorage', 'contextMenus', 'sidePanel', 'scripting', 'activeTab'],
    // No site access at install: the first Capture click asks for it once (Chrome prompt).
    // activeTab lets the right-click menu and shortcuts work before that.
    optional_host_permissions: ['<all_urls>'],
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
